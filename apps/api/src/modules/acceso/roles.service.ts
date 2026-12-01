import {
  CATALOGO_PERMISOS,
  RECURSOS,
  RECURSOS_CLINICOS,
  type ActualizarRolInput,
  type Alcance,
  type CrearRolInput,
  type PermisoAsignado,
  type RolDetalle,
} from '@ciep/shared';
import { auditar, type Actor } from '../../core/audit/auditoria';
import { revocarSesionesDeUsuario } from '../../core/auth/sesiones';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';

const esViolacionUnica = (err: unknown) => (err as { code?: string })?.code === '23505';

const nombreDuplicado = () =>
  new ErrorApp(409, 'ROL_DUPLICADO', 'Ya existe un rol con ese nombre', {
    nombre: 'Ya existe un rol con ese nombre',
  });

const clave = (p: Pick<PermisoAsignado, 'recurso' | 'accion'>) => `${p.recurso}.${p.accion}`;

/** Código estable derivado del nombre: sin tildes, mayúsculas y guiones bajos (p. ej. "Psicología" → PSICOLOGIA). */
function codigoDesdeNombre(nombre: string): string {
  const base = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  return base.length >= 2 ? base : 'ROL';
}

async function permisosDe(db: Db, rolIds: string[]) {
  if (rolIds.length === 0) return new Map<string, PermisoAsignado[]>();
  const filas = await db
    .selectFrom('rol_permiso as rp')
    .innerJoin('permiso as p', 'p.id', 'rp.permiso_id')
    .select(['rp.rol_id as rolId', 'p.recurso', 'p.accion', 'rp.alcance'])
    .where('rp.rol_id', 'in', rolIds)
    .orderBy('p.recurso')
    .orderBy('p.accion')
    .execute();
  const porRol = new Map<string, PermisoAsignado[]>();
  for (const f of filas) {
    const lista = porRol.get(f.rolId) ?? [];
    lista.push({
      recurso: f.recurso,
      accion: f.accion as PermisoAsignado['accion'],
      alcance: f.alcance as Alcance,
    });
    porRol.set(f.rolId, lista);
  }
  return porRol;
}

export async function listarRoles(
  db: Db,
  opciones: { soloActivos?: boolean } = {},
): Promise<RolDetalle[]> {
  let consulta = db
    .selectFrom('rol')
    .select([
      'id',
      'codigo',
      'nombre',
      'descripcion',
      'requiere_2fa',
      'es_sistema',
      'activo',
      (eb) =>
        eb
          .selectFrom('acceso_usuario')
          .select((e) => e.fn.countAll<string>().as('n'))
          .whereRef('acceso_usuario.rol_id', '=', 'rol.id')
          .as('cantidadUsuarios'),
    ])
    .orderBy('es_sistema', 'desc')
    .orderBy('nombre');
  if (opciones.soloActivos) consulta = consulta.where('activo', '=', true);
  const filas = await consulta.execute();
  const permisos = await permisosDe(
    db,
    filas.map((f) => f.id),
  );
  return filas.map((f) => ({
    id: f.id,
    codigo: f.codigo,
    nombre: f.nombre,
    descripcion: f.descripcion,
    requiere2fa: f.requiere_2fa,
    esSistema: f.es_sistema,
    activo: f.activo,
    cantidadUsuarios: Number(f.cantidadUsuarios ?? 0),
    permisos: permisos.get(f.id) ?? [],
  }));
}

export async function obtenerRol(db: Db, id: string): Promise<RolDetalle> {
  const rol = (await listarRoles(db)).find((r) => r.id === id);
  if (!rol) throw noEncontrado('No se encontró el rol');
  return rol;
}

/** Ids de las filas de `permiso` para (recurso, acción); falla si alguna combinación no existe. */
async function resolverPermisos(db: Db, permisos: PermisoAsignado[]) {
  if (permisos.length === 0) return [];
  const filas = await db.selectFrom('permiso').select(['id', 'recurso', 'accion']).execute();
  const ids = new Map(filas.map((f) => [`${f.recurso}.${f.accion}`, f.id]));
  return permisos.map((p) => {
    const permisoId = ids.get(clave(p));
    if (!permisoId) {
      throw new ErrorApp(400, 'PERMISO_INVALIDO', `El permiso ${clave(p)} no existe`);
    }
    return { permiso_id: permisoId, alcance: p.alcance };
  });
}

const alcanceDe = (lista: PermisoAsignado[]) => new Map(lista.map((p) => [clave(p), p.alcance]));

/** Qué permisos se agregaron, se sacaron o cambiaron de alcance. Solo claves del catálogo: no hay datos personales. */
function diferencias(antes: PermisoAsignado[], despues: PermisoAsignado[]) {
  const a = alcanceDe(antes);
  const d = alcanceDe(despues);
  const agregados = [...d].filter(([k]) => !a.has(k)).map(([k, v]) => `${k}:${v}`);
  const quitados = [...a].filter(([k]) => !d.has(k)).map(([k]) => k);
  const alcanceCambiado = [...d]
    .filter(([k, v]) => a.has(k) && a.get(k) !== v)
    .map(([k, v]) => `${k}:${v}`);
  return { agregados, quitados, alcanceCambiado };
}

const esClinico = (k: string) => RECURSOS_CLINICOS.includes(k.split('.')[0] ?? '');

/** RF-06: crea un rol propio con sus permisos. Nace sin usuarios. */
export async function crearRol(db: Db, datos: CrearRolInput, actor: Actor): Promise<RolDetalle> {
  const permisos = await resolverPermisos(db, datos.permisos);
  const base = codigoDesdeNombre(datos.nombre);
  try {
    const id = await db.transaction().execute(async (trx) => {
      // El código es único: si el derivado del nombre está ocupado, se le agrega un número.
      const existentes = await trx
        .selectFrom('rol')
        .select('codigo')
        .where('codigo', 'like', `${base}%`)
        .execute();
      const usados = new Set(existentes.map((e) => e.codigo));
      let codigo = base;
      for (let n = 2; usados.has(codigo); n++) codigo = `${base.slice(0, 36)}_${n}`;

      const nuevo = await trx
        .insertInto('rol')
        .values({
          codigo,
          nombre: datos.nombre,
          descripcion: datos.descripcion ?? null,
          requiere_2fa: datos.requiere2fa,
          es_sistema: false,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      if (permisos.length > 0) {
        await trx
          .insertInto('rol_permiso')
          .values(permisos.map((p) => ({ ...p, rol_id: nuevo.id })))
          .execute();
      }
      const d = diferencias([], datos.permisos);
      await auditar(trx, {
        accion: 'ROL_CREADO',
        actor,
        recurso: 'roles',
        recursoId: nuevo.id,
        detalle: { codigo, requiere2fa: datos.requiere2fa, permisosAgregados: d.agregados },
      });
      return nuevo.id;
    });
    return await obtenerRol(db, id);
  } catch (err) {
    if (esViolacionUnica(err)) throw nombreDuplicado();
    throw err;
  }
}

/**
 * RF-06 y A1: edita nombre, descripción, exigencia de segundo factor y la matriz de permisos de un rol.
 * Reglas de seguridad:
 *  - No se editan los permisos de un rol que el propio usuario tiene asignado (nadie se otorga acceso a sí mismo).
 *  - El Administrador conserva siempre la gestión de usuarios y roles (para no dejar el sistema sin quien lo administre).
 *  - Administrador y Dirección siempre exigen segundo factor (A10).
 * Los cambios aplican de inmediato: los permisos se leen del servidor en cada petición.
 */
export async function actualizarRol(
  db: Db,
  id: string,
  datos: ActualizarRolInput,
  actor: Actor,
): Promise<RolDetalle> {
  const permisos = await resolverPermisos(db, datos.permisos);
  try {
    await db.transaction().execute(async (trx) => {
      const rol = await trx
        .selectFrom('rol')
        .select(['id', 'codigo', 'es_sistema', 'requiere_2fa', 'activo', 'nombre'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!rol) throw noEncontrado('No se encontró el rol');
      if (!rol.activo)
        throw new ErrorApp(400, 'ROL_ARCHIVADO', 'El rol está archivado: reactivalo para editarlo');

      const propio = await trx
        .selectFrom('acceso_usuario')
        .select('rol_id')
        .where('usuario_id', '=', actor.usuarioId ?? '00000000-0000-0000-0000-000000000000')
        .where('rol_id', '=', id)
        .executeTakeFirst();
      if (propio) {
        throw new ErrorApp(
          403,
          'ROL_PROPIO',
          'No podés editar un rol que tenés asignado. Pedile a otra persona con permiso que lo haga.',
        );
      }

      const rolesQueSiempreExigen2fa = ['ADMINISTRADOR', 'DIRECCION'];
      if (rolesQueSiempreExigen2fa.includes(rol.codigo) && !datos.requiere2fa) {
        throw new ErrorApp(
          400,
          'SEGUNDO_FACTOR_OBLIGATORIO',
          'Este rol siempre exige el segundo factor (A10)',
        );
      }
      if (rol.codigo === 'ADMINISTRADOR') {
        const gestion = ['ver', 'crear', 'editar', 'archivar'].every((accion) =>
          datos.permisos.some(
            (p) => p.recurso === RECURSOS.USUARIOS && p.accion === accion && p.alcance === 'todos',
          ),
        );
        if (!gestion) {
          throw new ErrorApp(
            400,
            'ADMINISTRADOR_SIN_GESTION',
            'El rol Administrador debe conservar la gestión completa de usuarios y roles',
          );
        }
      }

      const antes = (await permisosDe(trx, [id])).get(id) ?? [];
      await trx
        .updateTable('rol')
        .set({
          nombre: datos.nombre,
          descripcion: datos.descripcion ?? null,
          requiere_2fa: datos.requiere2fa,
        })
        .where('id', '=', id)
        .execute();
      await trx.deleteFrom('rol_permiso').where('rol_id', '=', id).execute();
      if (permisos.length > 0) {
        await trx
          .insertInto('rol_permiso')
          .values(permisos.map((p) => ({ ...p, rol_id: id })))
          .execute();
      }

      // A10: si el rol pasó a exigir el segundo factor, quienes lo tienen vuelven a ingresar para activarlo.
      if (datos.requiere2fa && !rol.requiere_2fa) {
        const afectados = await trx
          .selectFrom('acceso_usuario')
          .select('usuario_id')
          .where('rol_id', '=', id)
          .execute();
        for (const a of afectados) await revocarSesionesDeUsuario(trx, a.usuario_id);
      }

      const d = diferencias(antes, datos.permisos);
      await auditar(trx, {
        accion: 'ROL_EDITADO',
        actor,
        recurso: 'roles',
        recursoId: id,
        detalle: {
          codigo: rol.codigo,
          nombreCambiado: rol.nombre !== datos.nombre,
          requiere2fa: datos.requiere2fa,
          ...d,
          // Los cambios sobre contenido clínico se marcan aparte para revisarlos fácilmente (A1).
          cambioClinico: [...d.agregados, ...d.quitados, ...d.alcanceCambiado].some(esClinico),
        },
      });
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw nombreDuplicado();
    throw err;
  }
  return obtenerRol(db, id);
}

/** Archivar un rol propio sin usuarios (los roles del sistema no se archivan). Nada se borra. */
export async function cambiarEstadoRol(
  db: Db,
  id: string,
  activo: boolean,
  actor: Actor,
): Promise<RolDetalle> {
  await db.transaction().execute(async (trx) => {
    const rol = await trx
      .selectFrom('rol')
      .select(['id', 'codigo', 'es_sistema', 'activo'])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!rol) throw noEncontrado('No se encontró el rol');
    if (rol.activo === activo) return;
    if (!activo) {
      if (rol.es_sistema) {
        throw new ErrorApp(400, 'ROL_DE_SISTEMA', 'Los roles del sistema no se pueden archivar');
      }
      const usado = await trx
        .selectFrom('acceso_usuario')
        .select('usuario_id')
        .where('rol_id', '=', id)
        .executeTakeFirst();
      if (usado) {
        throw new ErrorApp(
          409,
          'ROL_EN_USO',
          'Hay usuarios con este rol. Reasignalos antes de archivarlo.',
        );
      }
    }
    await trx.updateTable('rol').set({ activo }).where('id', '=', id).execute();
    await auditar(trx, {
      accion: activo ? 'ROL_REACTIVADO' : 'ROL_ARCHIVADO',
      actor,
      recurso: 'roles',
      recursoId: id,
      detalle: { codigo: rol.codigo },
    });
  });
  return obtenerRol(db, id);
}

export const catalogoDePermisos = () => CATALOGO_PERMISOS;
