import { alRegistrarLicencia, reevaluarCobertura } from '../dai-acompanamientos/generacion';
import {
  CAMPOS_DE_CONTACTO,
  horaDeMinutos,
  minutosDeHora,
  type ActualizarProfesionalInput,
  type CrearLicenciaInput,
  type CrearProfesionalInput,
  type Especialidad,
  type EstadoProfesional,
  type FranjaDisponibilidad,
  type FranjaInput,
  type LicenciaListada,
  type Pagina,
  type ProfesionalDetalle,
  type ProfesionalListado,
  type TipoLicencia,
  type TipoProfesional,
} from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { aFechaIso } from '../../core/time';
import {
  actualizarPersona,
  aPersonaDatos,
  COLUMNAS_PERSONA,
  CAMPOS_PERSONA,
  crearPersona,
  type CambiosPersona,
} from '../personas/personas.service';

const codigoDe = (err: unknown) => (err as { code?: string })?.code;
const esViolacionUnica = (err: unknown) => codigoDe(err) === '23505';

// ---------------------------------------------------------------- especialidades

export async function listarEspecialidades(
  db: Db,
  opciones: { soloActivas: boolean },
): Promise<Especialidad[]> {
  let consulta = db.selectFrom('especialidad').select(['id', 'nombre', 'activo']);
  if (opciones.soloActivas) consulta = consulta.where('activo', '=', true);
  return consulta.orderBy('nombre').execute();
}

const especialidadDuplicada = () =>
  new ErrorApp(409, 'ESPECIALIDAD_DUPLICADA', 'Ya existe una especialidad con ese nombre', {
    nombre: 'Ya existe una especialidad con ese nombre',
  });

export async function crearEspecialidad(
  db: Db,
  nombre: string,
  actor: Actor,
): Promise<Especialidad> {
  try {
    return await db.transaction().execute(async (trx) => {
      const fila = await trx
        .insertInto('especialidad')
        .values({ nombre })
        .returning(['id', 'nombre', 'activo'])
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'ESPECIALIDAD_CREADA',
        actor,
        recurso: 'especialidades',
        recursoId: fila.id,
      });
      return fila;
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw especialidadDuplicada();
    throw err;
  }
}

export async function actualizarEspecialidad(
  db: Db,
  id: string,
  cambios: { nombre?: string; activo?: boolean },
  actor: Actor,
): Promise<Especialidad> {
  try {
    return await db.transaction().execute(async (trx) => {
      const fila = await trx
        .updateTable('especialidad')
        .set({
          ...(cambios.nombre !== undefined && { nombre: cambios.nombre }),
          ...(cambios.activo !== undefined && { activo: cambios.activo }),
        })
        .where('id', '=', id)
        .returning(['id', 'nombre', 'activo'])
        .executeTakeFirst();
      if (!fila) throw noEncontrado('No se encontró la especialidad');
      await auditar(trx, {
        accion: 'ESPECIALIDAD_EDITADA',
        actor,
        recurso: 'especialidades',
        recursoId: id,
        detalle: { campos: Object.keys(cambios) },
      });
      return fila;
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw especialidadDuplicada();
    throw err;
  }
}

export async function validarEspecialidades(db: Db, ids: string[]) {
  if (ids.length === 0) return;
  const filas = await db
    .selectFrom('especialidad')
    .select('id')
    .where('activo', '=', true)
    .where('id', 'in', ids)
    .execute();
  if (filas.length !== new Set(ids).size) {
    throw new ErrorApp(
      400,
      'ESPECIALIDAD_INVALIDA',
      'Alguna de las especialidades elegidas no existe o está inactiva',
    );
  }
}

// ---------------------------------------------------------------- fichas

type FilaProfesional = {
  persona_id: string;
  nombre: string;
  apellido: string;
  tipo: string;
  estado: string;
  matricula: string | null;
  email: string | null;
  telefono: string | null;
  usuario_id: string | null;
};

async function especialidadesDe(db: Db, ids: string[]) {
  const porProfesional = new Map<string, { id: string; nombre: string }[]>();
  if (ids.length === 0) return porProfesional;
  const filas = await db
    .selectFrom('profesional_especialidad as pe')
    .innerJoin('especialidad as e', 'e.id', 'pe.especialidad_id')
    .select(['pe.profesional_id', 'e.id', 'e.nombre'])
    .where('pe.profesional_id', 'in', ids)
    .orderBy('e.nombre')
    .execute();
  for (const f of filas) {
    const lista = porProfesional.get(f.profesional_id) ?? [];
    lista.push({ id: f.id, nombre: f.nombre });
    porProfesional.set(f.profesional_id, lista);
  }
  return porProfesional;
}

/** Con `completo = false` (solo "datos básicos") no salen matrícula, contacto ni usuario vinculado. */
function aListado(
  f: FilaProfesional,
  especialidades: { id: string; nombre: string }[],
  completo: boolean,
): ProfesionalListado {
  return {
    id: f.persona_id,
    nombre: f.nombre,
    apellido: f.apellido,
    tipo: f.tipo as TipoProfesional,
    estado: f.estado as EstadoProfesional,
    especialidades,
    ...(completo && {
      matricula: f.matricula,
      email: f.email,
      telefono: f.telefono,
      usuarioId: f.usuario_id,
    }),
  };
}

const patron = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

export async function listarProfesionales(
  db: Db,
  filtros: {
    q?: string;
    especialidadId?: string;
    tipo?: string;
    estado?: string;
    pagina: number;
    porPagina: number;
  },
  completo: boolean,
): Promise<Pagina<ProfesionalListado>> {
  let consulta = db
    .selectFrom('profesional')
    .innerJoin('persona', 'persona.id', 'profesional.persona_id');
  if (filtros.tipo) consulta = consulta.where('profesional.tipo', '=', filtros.tipo);
  if (filtros.estado) consulta = consulta.where('profesional.estado', '=', filtros.estado);
  if (filtros.especialidadId) {
    const esp = filtros.especialidadId;
    consulta = consulta.where((eb) =>
      eb.exists(
        eb
          .selectFrom('profesional_especialidad as pe')
          .select('pe.profesional_id')
          .whereRef('pe.profesional_id', '=', 'profesional.persona_id')
          .where('pe.especialidad_id', '=', esp),
      ),
    );
  }
  if (filtros.q) {
    const p = patron(filtros.q);
    consulta = consulta.where((eb) =>
      eb.or([
        eb('persona.nombre', 'ilike', p),
        eb('persona.apellido', 'ilike', p),
        eb(sql`(persona.apellido || ' ' || persona.nombre)`, 'ilike', p),
        eb(sql`(persona.nombre || ' ' || persona.apellido)`, 'ilike', p),
        // La matrícula es un dato de la ficha completa: no se puede buscar con permiso básico.
        ...(completo ? [eb('profesional.matricula', 'ilike', p)] : []),
      ]),
    );
  }
  const { total } = await consulta
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = await consulta
    .select([
      'profesional.persona_id',
      'persona.nombre',
      'persona.apellido',
      'profesional.tipo',
      'profesional.estado',
      'profesional.matricula',
      'persona.email',
      'persona.telefono',
      'profesional.usuario_id',
    ])
    .orderBy('persona.apellido')
    .orderBy('persona.nombre')
    .limit(filtros.porPagina)
    .offset((filtros.pagina - 1) * filtros.porPagina)
    .execute();
  const esp = await especialidadesDe(
    db,
    filas.map((f) => f.persona_id),
  );
  return {
    items: filas.map((f) => aListado(f, esp.get(f.persona_id) ?? [], completo)),
    total: Number(total),
    pagina: filtros.pagina,
    porPagina: filtros.porPagina,
  };
}

export async function obtenerProfesional(
  db: Db,
  id: string,
  completo: boolean,
): Promise<ProfesionalDetalle> {
  const fila = await db
    .selectFrom('profesional')
    .innerJoin('persona', 'persona.id', 'profesional.persona_id')
    .leftJoin('usuario', 'usuario.id', 'profesional.usuario_id')
    .select([
      ...COLUMNAS_PERSONA,
      'profesional.persona_id',
      'profesional.tipo',
      'profesional.estado',
      'profesional.matricula',
      'profesional.usuario_id',
      'usuario.correo as usuarioCorreo',
    ])
    .where('profesional.persona_id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró el profesional');
  const esp = await especialidadesDe(db, [id]);
  return {
    ...aListado(fila, esp.get(id) ?? [], completo),
    completo,
    ...(completo && {
      datos: aPersonaDatos(fila),
      usuario: fila.usuario_id ? { id: fila.usuario_id, correo: fila.usuarioCorreo ?? '' } : null,
    }),
  };
}

async function validarUsuario(db: Db, usuarioId: string | null | undefined) {
  if (!usuarioId) return;
  const u = await db
    .selectFrom('usuario')
    .select('id')
    .where('id', '=', usuarioId)
    .executeTakeFirst();
  if (!u)
    throw new ErrorApp(400, 'USUARIO_INVALIDO', 'El usuario elegido no existe', {
      usuarioId: 'No existe',
    });
}

const usuarioYaVinculado = () =>
  new ErrorApp(409, 'USUARIO_YA_VINCULADO', 'Ese usuario ya está vinculado a otro profesional', {
    usuarioId: 'Ya está vinculado a otro profesional',
  });

/** RF-10 · CU-03: alta de la ficha (persona + profesional + especialidades) en una transacción. */
export async function crearProfesional(
  db: Db,
  datos: CrearProfesionalInput,
  actor: Actor,
): Promise<ProfesionalDetalle> {
  await validarEspecialidades(db, datos.especialidadIds);
  await validarUsuario(db, datos.usuarioId);
  try {
    const id = await db.transaction().execute(async (trx) => {
      const personaId = await crearPersona(trx, datos);
      await trx
        .insertInto('profesional')
        .values({
          persona_id: personaId,
          usuario_id: datos.usuarioId ?? null,
          matricula: datos.matricula ?? null,
          tipo: datos.tipo,
        })
        .execute();
      if (datos.especialidadIds.length > 0) {
        await trx
          .insertInto('profesional_especialidad')
          .values(
            datos.especialidadIds.map((e) => ({ profesional_id: personaId, especialidad_id: e })),
          )
          .execute();
      }
      await auditar(trx, {
        accion: 'PROFESIONAL_CREADO',
        actor,
        recurso: 'profesionales',
        recursoId: personaId,
        detalle: {
          tipo: datos.tipo,
          especialidadIds: datos.especialidadIds,
          usuarioVinculado: Boolean(datos.usuarioId),
        },
      });
      return personaId;
    });
    return await obtenerProfesional(db, id, true);
  } catch (err) {
    if (esViolacionUnica(err)) throw usuarioYaVinculado();
    throw err;
  }
}

/**
 * RF-10. Con `soloContacto` (permiso de editar solo lo propio) se aceptan únicamente email, teléfono y
 * domicilio: es la excepción de la matriz "V; E sus datos de contacto".
 */
export async function actualizarProfesional(
  db: Db,
  id: string,
  cambios: ActualizarProfesionalInput,
  actor: Actor,
  opciones: { soloContacto: boolean },
): Promise<ProfesionalDetalle> {
  const claves = Object.keys(cambios);
  if (
    opciones.soloContacto &&
    claves.some((c) => !(CAMPOS_DE_CONTACTO as readonly string[]).includes(c))
  ) {
    throw new ErrorApp(
      403,
      'SOLO_CONTACTO',
      'Solo podés editar tus datos de contacto (correo, teléfono y domicilio)',
    );
  }
  if (cambios.especialidadIds) await validarEspecialidades(db, cambios.especialidadIds);
  if (cambios.usuarioId) await validarUsuario(db, cambios.usuarioId);
  try {
    await db.transaction().execute(async (trx) => {
      const existe = await trx
        .selectFrom('profesional')
        .select('persona_id')
        .where('persona_id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!existe) throw noEncontrado('No se encontró el profesional');

      const cambiosPersona: CambiosPersona = {};
      for (const c of CAMPOS_PERSONA) {
        const v = cambios[c as keyof ActualizarProfesionalInput];
        if (v !== undefined) cambiosPersona[c] = v as string | null;
      }
      await actualizarPersona(trx, id, cambiosPersona);

      if (
        cambios.matricula !== undefined ||
        cambios.tipo !== undefined ||
        cambios.usuarioId !== undefined
      ) {
        await trx
          .updateTable('profesional')
          .set({
            ...(cambios.matricula !== undefined && { matricula: cambios.matricula }),
            ...(cambios.tipo !== undefined && { tipo: cambios.tipo }),
            ...(cambios.usuarioId !== undefined && { usuario_id: cambios.usuarioId }),
            actualizado_en: sql<Date>`now()`,
          })
          .where('persona_id', '=', id)
          .execute();
      }
      if (cambios.especialidadIds) {
        await trx.deleteFrom('profesional_especialidad').where('profesional_id', '=', id).execute();
        if (cambios.especialidadIds.length > 0) {
          await trx
            .insertInto('profesional_especialidad')
            .values(
              cambios.especialidadIds.map((e) => ({ profesional_id: id, especialidad_id: e })),
            )
            .execute();
        }
      }
      // Solo los nombres de los campos: el valor (documento, contacto) es un dato personal.
      await auditar(trx, {
        accion: 'PROFESIONAL_EDITADO',
        actor,
        recurso: 'profesionales',
        recursoId: id,
        detalle: { campos: claves },
      });
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw usuarioYaVinculado();
    throw err;
  }
  return obtenerProfesional(db, id, true);
}

/** Baja lógica: el profesional se inactiva, nunca se elimina (sus turnos y asignaciones se conservan). */
export async function cambiarEstadoProfesional(
  db: Db,
  id: string,
  activo: boolean,
  actor: Actor,
): Promise<ProfesionalDetalle> {
  await db.transaction().execute(async (trx) => {
    const fila = await trx
      .selectFrom('profesional')
      .select('estado')
      .where('persona_id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!fila) throw noEncontrado('No se encontró el profesional');
    if ((fila.estado === 'ACTIVO') === activo) return;
    await trx
      .updateTable('profesional')
      .set({
        estado: activo ? 'ACTIVO' : 'INACTIVO',
        inactivado_en: activo ? null : sql<Date>`now()`,
        actualizado_en: sql<Date>`now()`,
      })
      .where('persona_id', '=', id)
      .execute();
    await auditar(trx, {
      accion: activo ? 'PROFESIONAL_REACTIVADO' : 'PROFESIONAL_ARCHIVADO',
      actor,
      recurso: 'profesionales',
      recursoId: id,
    });
  });
  return obtenerProfesional(db, id, true);
}

/**
 * Alcance "propio" sobre profesionales (D-045): la ficha vinculada al usuario y, si lidera equipos
 * (`integrante_equipo.es_lider`), las de los integrantes vigentes de esos equipos activos. Solo líderes
 * activos (los quitados del equipo pierden la marca de Líder, D-050).
 */
export async function profesionalesDelAlcance(
  db: Db,
  usuarioId: string,
): Promise<{ propio: string | null; equipo: string[] }> {
  const propio = await db
    .selectFrom('profesional')
    .select('persona_id')
    .where('usuario_id', '=', usuarioId)
    .executeTakeFirst();
  const equipo = await db
    .selectFrom('integrante_equipo as lider')
    .innerJoin('profesional as pl', 'pl.persona_id', 'lider.profesional_id')
    .innerJoin('integrante_equipo as i', 'i.equipo_id', 'lider.equipo_id')
    .innerJoin('equipo as e', 'e.id', 'lider.equipo_id')
    .select('i.profesional_id')
    .distinct()
    .where('pl.usuario_id', '=', usuarioId)
    .where('pl.estado', '=', 'ACTIVO')
    .where('lider.es_lider', '=', true)
    .where('e.estado', '=', 'ACTIVO')
    .where('i.hasta', 'is', null)
    .whereRef('i.profesional_id', '!=', 'lider.profesional_id')
    .execute();
  return { propio: propio?.persona_id ?? null, equipo: equipo.map((f) => f.profesional_id) };
}

// ---------------------------------------------------------------- disponibilidad (RF-11)

async function exigirProfesional(db: Db, id: string) {
  const f = await db
    .selectFrom('profesional')
    .select('persona_id')
    .where('persona_id', '=', id)
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró el profesional');
}

export async function obtenerDisponibilidad(
  db: Db,
  profesionalId: string,
): Promise<FranjaDisponibilidad[]> {
  await exigirProfesional(db, profesionalId);
  const filas = await db
    .selectFrom('disponibilidad')
    .select(['id', 'dia_semana', 'minuto_desde', 'minuto_hasta'])
    .where('profesional_id', '=', profesionalId)
    .orderBy('dia_semana')
    .orderBy('minuto_desde')
    .execute();
  return filas.map((f) => ({
    id: f.id,
    diaSemana: f.dia_semana,
    desde: horaDeMinutos(f.minuto_desde),
    hasta: horaDeMinutos(f.minuto_hasta),
  }));
}

/** Reemplaza toda la disponibilidad semanal. La base impide superposiciones del mismo día. */
export async function reemplazarDisponibilidad(
  db: Db,
  profesionalId: string,
  franjas: FranjaInput[],
  actor: Actor,
): Promise<FranjaDisponibilidad[]> {
  try {
    await db.transaction().execute(async (trx) => {
      const existe = await trx
        .selectFrom('profesional')
        .select('persona_id')
        .where('persona_id', '=', profesionalId)
        .forUpdate()
        .executeTakeFirst();
      if (!existe) throw noEncontrado('No se encontró el profesional');
      await trx.deleteFrom('disponibilidad').where('profesional_id', '=', profesionalId).execute();
      if (franjas.length > 0) {
        await trx
          .insertInto('disponibilidad')
          .values(
            franjas.map((f) => ({
              profesional_id: profesionalId,
              dia_semana: f.diaSemana,
              minuto_desde: minutosDeHora(f.desde),
              minuto_hasta: minutosDeHora(f.hasta),
            })),
          )
          .execute();
      }
      await auditar(trx, {
        accion: 'PROFESIONAL_DISPONIBILIDAD_CAMBIADA',
        actor,
        recurso: 'profesionales',
        recursoId: profesionalId,
        detalle: { franjas: franjas.length },
      });
    });
  } catch (err) {
    if (codigoDe(err) === '23P01') {
      throw new ErrorApp(409, 'FRANJAS_SUPERPUESTAS', 'Hay franjas superpuestas en un mismo día');
    }
    throw err;
  }
  return obtenerDisponibilidad(db, profesionalId);
}

// ---------------------------------------------------------------- licencias (RF-12)

export async function listarLicencias(
  db: Db,
  profesionalId: string,
  opciones: { incluirAnuladas: boolean },
): Promise<LicenciaListada[]> {
  await exigirProfesional(db, profesionalId);
  let consulta = db
    .selectFrom('licencia')
    .select(['id', 'tipo', 'desde', 'hasta', 'motivo', 'anulada_en'])
    .where('profesional_id', '=', profesionalId);
  if (!opciones.incluirAnuladas) consulta = consulta.where('anulada_en', 'is', null);
  const filas = await consulta.orderBy('desde', 'desc').execute();
  return filas.map((f) => ({
    id: f.id,
    tipo: f.tipo as TipoLicencia,
    desde: aFechaIso(f.desde),
    hasta: aFechaIso(f.hasta),
    motivo: f.motivo,
    anulada: f.anulada_en !== null,
  }));
}

export async function crearLicencia(
  db: Db,
  profesionalId: string,
  datos: CrearLicenciaInput,
  actor: Actor,
): Promise<LicenciaListada> {
  await exigirProfesional(db, profesionalId);
  return db.transaction().execute(async (trx) => {
    const f = await trx
      .insertInto('licencia')
      .values({
        profesional_id: profesionalId,
        tipo: datos.tipo,
        desde: datos.desde,
        hasta: datos.hasta,
        motivo: datos.motivo ?? null,
        creada_por: actor.usuarioId,
      })
      .returning(['id', 'tipo', 'desde', 'hasta', 'motivo'])
      .executeTakeFirstOrThrow();
    // Fase 2 · D3: las jornadas DAI de esos días quedan sin cobertura y se avisa al Líder.
    await alRegistrarLicencia(trx, profesionalId, f.id, datos.desde, datos.hasta);
    await auditar(trx, {
      accion: 'LICENCIA_REGISTRADA',
      actor,
      recurso: 'profesionales',
      recursoId: profesionalId,
      detalle: { licenciaId: f.id, tipo: datos.tipo },
    });
    return {
      id: f.id,
      tipo: f.tipo as TipoLicencia,
      desde: aFechaIso(f.desde),
      hasta: aFechaIso(f.hasta),
      motivo: f.motivo,
      anulada: false,
    };
  });
}

export async function anularLicencia(
  db: Db,
  profesionalId: string,
  licenciaId: string,
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .updateTable('licencia')
      .set({ anulada_en: sql<Date>`now()`, anulada_por: actor.usuarioId })
      .where('id', '=', licenciaId)
      .where('profesional_id', '=', profesionalId)
      .where('anulada_en', 'is', null)
      .executeTakeFirst();
    if (Number(r.numUpdatedRows) === 0) throw noEncontrado('No se encontró la licencia');
    // Fase 2 · D3: si ya puede, el titular vuelve a cubrir sus jornadas DAI.
    await reevaluarCobertura(trx, profesionalId);
    await auditar(trx, {
      accion: 'LICENCIA_ANULADA',
      actor,
      recurso: 'profesionales',
      recursoId: profesionalId,
      detalle: { licenciaId },
    });
  });
}
