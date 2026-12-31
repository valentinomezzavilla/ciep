import {
  PORTALES,
  RECURSOS,
  type AccesoInput,
  type ActualizarUsuarioInput,
  type CrearUsuarioInput,
  type EstadoUsuario,
  type Pagina,
  type UsuarioListado,
} from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import { revocarSesionesDeUsuario } from '../../core/auth/sesiones';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import type { Deps } from '../../core/http/deps';
import { cargarPortalesDelUsuario, tienePermiso } from '../../core/permissions/permisos';
import { enlaceDeToken } from './auth.service';
import { requisitoSegundoFactor } from './segundo-factor.service';
import { emitirToken } from './tokens';

const esViolacionUnica = (err: unknown) => (err as { code?: string })?.code === '23505';

const correoDuplicado = () =>
  new ErrorApp(409, 'CORREO_DUPLICADO', 'Ya existe un usuario con ese correo', {
    correo: 'Ya existe un usuario con ese correo',
  });

const accesoInvalido = () =>
  new ErrorApp(400, 'ACCESO_INVALIDO', 'Alguno de los portales o roles elegidos no existe');

async function aListado(db: Db, usuarioIds: string[]) {
  if (usuarioIds.length === 0) return new Map<string, UsuarioListado['accesos']>();
  const accesos = await db
    .selectFrom('acceso_usuario as au')
    .innerJoin('portal as p', 'p.id', 'au.portal_id')
    .innerJoin('rol as r', 'r.id', 'au.rol_id')
    .select([
      'au.usuario_id as usuarioId',
      'p.codigo as portal',
      'p.orden',
      'r.id as rolId',
      'r.nombre as rol',
    ])
    .where('au.usuario_id', 'in', usuarioIds)
    .orderBy('p.orden')
    .execute();
  const porUsuario = new Map<string, UsuarioListado['accesos']>();
  for (const a of accesos) {
    const lista = porUsuario.get(a.usuarioId) ?? [];
    lista.push({ portal: a.portal, rolId: a.rolId, rol: a.rol });
    porUsuario.set(a.usuarioId, lista);
  }
  return porUsuario;
}

async function conSegundoFactor(db: Db, usuarioIds: string[]): Promise<Set<string>> {
  if (usuarioIds.length === 0) return new Set();
  const filas = await db
    .selectFrom('usuario_totp')
    .select('usuario_id')
    .where('usuario_id', 'in', usuarioIds)
    .where('confirmado_en', 'is not', null)
    .execute();
  return new Set(filas.map((f) => f.usuario_id));
}

type FilaUsuario = {
  id: string;
  correo: string;
  nombre: string;
  apellido: string;
  estado: string;
  ultimo_ingreso_en: Date | null;
};

function mapear(
  fila: FilaUsuario,
  accesos: UsuarioListado['accesos'],
  segundoFactorActivo: boolean,
): UsuarioListado {
  return {
    id: fila.id,
    correo: fila.correo,
    nombre: fila.nombre,
    apellido: fila.apellido,
    estado: fila.estado as EstadoUsuario,
    ultimoIngreso: fila.ultimo_ingreso_en ? fila.ultimo_ingreso_en.toISOString() : null,
    segundoFactorActivo,
    accesos,
  };
}

const COLUMNAS = ['id', 'correo', 'nombre', 'apellido', 'estado', 'ultimo_ingreso_en'] as const;

export async function listarUsuarios(
  db: Db,
  filtros: { q?: string; estado?: EstadoUsuario; pagina: number; porPagina: number },
): Promise<Pagina<UsuarioListado>> {
  let consulta = db.selectFrom('usuario');
  if (filtros.estado) consulta = consulta.where('estado', '=', filtros.estado);
  if (filtros.q) {
    const patron = `%${filtros.q.replace(/[\\%_]/g, '\\$&')}%`;
    consulta = consulta.where((eb) =>
      eb.or([
        eb('correo', 'ilike', patron),
        eb('nombre', 'ilike', patron),
        eb('apellido', 'ilike', patron),
      ]),
    );
  }
  const { total } = await consulta
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = await consulta
    .select([...COLUMNAS])
    .orderBy('apellido')
    .orderBy('nombre')
    .limit(filtros.porPagina)
    .offset((filtros.pagina - 1) * filtros.porPagina)
    .execute();
  const ids = filas.map((f) => f.id);
  const [accesos, con2fa] = await Promise.all([aListado(db, ids), conSegundoFactor(db, ids)]);
  return {
    items: filas.map((f) => mapear(f, accesos.get(f.id) ?? [], con2fa.has(f.id))),
    total: Number(total),
    pagina: filtros.pagina,
    porPagina: filtros.porPagina,
  };
}

export async function obtenerUsuario(db: Db, id: string): Promise<UsuarioListado> {
  const fila = await db
    .selectFrom('usuario')
    .select([...COLUMNAS])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró el usuario');
  const [accesos, con2fa] = await Promise.all([aListado(db, [id]), conSegundoFactor(db, [id])]);
  return mapear(fila, accesos.get(id) ?? [], con2fa.has(id));
}

/** Resuelve portal (código) y rol (id) a ids; falla si alguno no existe. */
async function resolverAccesos(db: Db, accesos: AccesoInput[]) {
  if (accesos.length === 0) return [];
  const portales = await db
    .selectFrom('portal')
    .select(['id', 'codigo'])
    .where(
      'codigo',
      'in',
      accesos.map((a) => a.portal),
    )
    .execute();
  const roles = await db
    .selectFrom('rol')
    .select('id')
    .where('activo', '=', true)
    .where(
      'id',
      'in',
      accesos.map((a) => a.rolId),
    )
    .execute();
  const rolesValidos = new Set(roles.map((r) => r.id));
  return accesos.map((a) => {
    const portal = portales.find((p) => p.codigo === a.portal);
    if (!portal || !rolesValidos.has(a.rolId)) throw accesoInvalido();
    return { portal_id: portal.id, rol_id: a.rolId };
  });
}

async function enviarInvitacion(
  deps: Deps,
  usuario: { id: string; correo: string; nombre: string },
) {
  const token = await emitirToken(deps.db, usuario.id, 'INVITACION');
  try {
    await deps.mailer.enviar({
      para: usuario.correo,
      asunto: 'CIEP · Te dieron acceso al sistema',
      texto: [
        `Hola ${usuario.nombre},`,
        '',
        'Un administrador te dio acceso al sistema de CIEP. Definí tu contraseña ingresando a este enlace:',
        enlaceDeToken(deps, token),
        '',
        'El enlace vence en 72 horas y se puede usar una sola vez.',
      ].join('\n'),
    });
    return true;
  } catch (err) {
    deps.logger.error(
      { err: { message: (err as Error).message } },
      'no se pudo enviar la invitación',
    );
    return false;
  }
}

/** RF-05: alta con acceso y rol por portal. El usuario define su contraseña desde la invitación. */
export async function crearUsuario(deps: Deps, datos: CrearUsuarioInput, actor: Actor) {
  const accesos = await resolverAccesos(deps.db, datos.accesos);
  let usuarioId: string;
  try {
    usuarioId = await deps.db.transaction().execute(async (trx) => {
      const nuevo = await trx
        .insertInto('usuario')
        .values({ correo: datos.correo, nombre: datos.nombre, apellido: datos.apellido })
        .returning('id')
        .executeTakeFirstOrThrow();
      if (accesos.length > 0) {
        await trx
          .insertInto('acceso_usuario')
          .values(accesos.map((a) => ({ ...a, usuario_id: nuevo.id })))
          .execute();
      }
      await auditar(trx, {
        accion: 'USUARIO_CREADO',
        actor,
        recurso: 'usuarios',
        recursoId: nuevo.id,
        detalle: { accesos: datos.accesos.map((a) => ({ portal: a.portal, rolId: a.rolId })) },
      });
      return nuevo.id;
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw correoDuplicado();
    throw err;
  }
  const invitacionEnviada = await enviarInvitacion(deps, {
    id: usuarioId,
    correo: datos.correo,
    nombre: datos.nombre,
  });
  return { usuario: await obtenerUsuario(deps.db, usuarioId), invitacionEnviada };
}

export async function actualizarUsuario(
  db: Db,
  id: string,
  cambios: ActualizarUsuarioInput,
  actor: Actor,
) {
  try {
    await db.transaction().execute(async (trx) => {
      const resultado = await trx
        .updateTable('usuario')
        .set({ ...cambios, actualizado_en: sql<Date>`now()` })
        .where('id', '=', id)
        .executeTakeFirst();
      if (Number(resultado.numUpdatedRows) === 0) throw noEncontrado('No se encontró el usuario');
      // Solo los nombres de los campos: el valor (correo, nombre) es un dato personal.
      await auditar(trx, {
        accion: 'USUARIO_EDITADO',
        actor,
        recurso: 'usuarios',
        recursoId: id,
        detalle: { campos: Object.keys(cambios) },
      });
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw correoDuplicado();
    throw err;
  }
  return obtenerUsuario(db, id);
}

const noAutoModificar = (mensaje: string) => new ErrorApp(400, 'NO_AUTOCAMBIO', mensaje);

/** Baja lógica (nada se borra): corta las sesiones y los enlaces pendientes. */
export async function desactivarUsuario(db: Db, id: string, actor: Actor) {
  if (id === actor.usuarioId) throw noAutoModificar('No podés desactivar tu propia cuenta');
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .updateTable('usuario')
      .set({ estado: 'INACTIVO', actualizado_en: sql<Date>`now()` })
      .where('id', '=', id)
      .executeTakeFirst();
    if (Number(r.numUpdatedRows) === 0) throw noEncontrado('No se encontró el usuario');
    await revocarSesionesDeUsuario(trx, id);
    await trx
      .updateTable('codigo_recuperacion')
      .set({ usado_en: sql<Date>`now()` })
      .where('usuario_id', '=', id)
      .where('usado_en', 'is', null)
      .execute();
    await auditar(trx, {
      accion: 'USUARIO_DESACTIVADO',
      actor,
      recurso: 'usuarios',
      recursoId: id,
    });
  });
  return obtenerUsuario(db, id);
}

export async function activarUsuario(db: Db, id: string, actor: Actor) {
  const r = await db
    .updateTable('usuario')
    .set({
      estado: sql<string>`case when password_hash is null then 'PENDIENTE' else 'ACTIVO' end`,
      intentos_fallidos: 0,
      bloqueado_hasta: null,
      actualizado_en: sql<Date>`now()`,
    })
    .where('id', '=', id)
    .where('estado', '=', 'INACTIVO')
    .executeTakeFirst();
  if (Number(r.numUpdatedRows) === 0) {
    await obtenerUsuario(db, id); // 404 si no existe
    throw new ErrorApp(400, 'ESTADO_INVALIDO', 'El usuario no está desactivado');
  }
  await auditar(db, { accion: 'USUARIO_ACTIVADO', actor, recurso: 'usuarios', recursoId: id });
  return obtenerUsuario(db, id);
}

export async function reemplazarAccesos(db: Db, id: string, accesos: AccesoInput[], actor: Actor) {
  const filas = await resolverAccesos(db, accesos);
  await db.transaction().execute(async (trx) => {
    const existe = await trx
      .selectFrom('usuario')
      .select('id')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!existe) throw noEncontrado('No se encontró el usuario');
    const antes = await trx
      .selectFrom('acceso_usuario as au')
      .innerJoin('portal as p', 'p.id', 'au.portal_id')
      .select(['p.codigo as portal', 'au.rol_id as rolId'])
      .where('au.usuario_id', '=', id)
      .execute();
    await trx.deleteFrom('acceso_usuario').where('usuario_id', '=', id).execute();
    if (filas.length > 0) {
      await trx
        .insertInto('acceso_usuario')
        .values(filas.map((f) => ({ ...f, usuario_id: id })))
        .execute();
    }
    // D-064: cada uno puede cambiar sus accesos, pero no quedarse sin la gestión de usuarios (como en D-029).
    if (id === actor.usuarioId) {
      const centro = (await cargarPortalesDelUsuario(trx, id)).find(
        (p) => p.codigo === PORTALES.CENTRO,
      );
      if (
        !centro ||
        !['ver', 'editar'].every((accion) => tienePermiso(centro, RECURSOS.USUARIOS, accion))
      )
        throw noAutoModificar(
          'Con ese cambio perderías la gestión de usuarios. Pedile a otro administrador que lo haga.',
        );
    }
    // A10: si ahora tiene un rol que exige el segundo factor y todavía no lo activó, vuelve a ingresar para activarlo.
    const { requerido, enrolado } = await requisitoSegundoFactor(trx, id);
    if (requerido && !enrolado) await revocarSesionesDeUsuario(trx, id);
    await auditar(trx, {
      accion: 'USUARIO_ACCESOS_CAMBIADOS',
      actor,
      recurso: 'usuarios',
      recursoId: id,
      detalle: {
        antes,
        despues: accesos.map((a) => ({ portal: a.portal, rolId: a.rolId })),
      },
    });
  });
  return obtenerUsuario(db, id);
}

export async function reenviarInvitacion(deps: Deps, id: string, actor: Actor) {
  const usuario = await deps.db
    .selectFrom('usuario')
    .select(['id', 'correo', 'nombre', 'estado'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!usuario) throw noEncontrado('No se encontró el usuario');
  if (usuario.estado !== 'PENDIENTE') {
    throw new ErrorApp(
      400,
      'ESTADO_INVALIDO',
      'Solo se puede reenviar la invitación a usuarios pendientes',
    );
  }
  const invitacionEnviada = await enviarInvitacion(deps, usuario);
  await auditar(deps.db, {
    accion: 'USUARIO_INVITACION_REENVIADA',
    actor,
    recurso: 'usuarios',
    recursoId: id,
  });
  return { invitacionEnviada };
}

/** Cierre remoto de todas las sesiones de un usuario (RNF-02). */
export async function cerrarSesionesDeUsuario(db: Db, id: string, actor: Actor): Promise<number> {
  await obtenerUsuario(db, id);
  const cerradas = await revocarSesionesDeUsuario(db, id);
  await auditar(db, {
    accion: 'USUARIO_SESIONES_CERRADAS',
    actor,
    recurso: 'usuarios',
    recursoId: id,
    detalle: { cantidad: cerradas },
  });
  return cerradas;
}
