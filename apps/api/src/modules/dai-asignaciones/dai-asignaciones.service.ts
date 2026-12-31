import { randomUUID } from 'node:crypto';
import {
  franjaDentroDe,
  franjasSeSuperponen,
  horaDeMinutos,
  minutosDeHora,
  NOMBRES_DIA,
  RECURSOS,
  type ActualizarSolicitudInput,
  type Advertencia,
  type AsignacionDetalle,
  type AsignacionListado,
  type CambiarCronogramaInput,
  type CodigoAdvertencia,
  type CrearAsignacionInput,
  type CrearSolicitudInput,
  type EstadoAsignacion,
  type EstadoSolicitud,
  type Franja,
  type FranjaCronograma,
  type OrigenSolicitud,
  type PacienteParaSolicitud,
  type Pagina,
  type ReemplazarDaiInput,
  type SinCubrir,
  type SolicitudDetalle,
  type SolicitudListado,
  type Sugerencia,
  type TramoAsignacion,
  type TramoDelDai,
  type ValidarAsignacionInput,
  ZONA_HORARIA,
} from '@ciep/shared';
import { sql, type RawBuilder } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { CifradorClinico } from '../../core/crypto/clinico';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado, prohibido } from '../../core/http/errores';
import { aFechaIso, hoyCordoba, hoyEnCordoba, sumarDias } from '../../core/time';
import { ESTADOS_QUE_OCUPAN } from '../agenda/reglas.service';
import { leerParametro } from '../configuracion/configuracion.service';
import { cancelarProgramadosDesde, generarDesde } from '../dai-acompanamientos/generacion';
import { candidatosDai, type CandidatoDai } from '../dai-directorio/dai-directorio.service';
import { exigirInstitucionActiva } from '../instituciones/instituciones.service';
import { notificar } from '../notificaciones/notificaciones.service';
import { validarEspecialidades } from '../profesionales/profesionales.service';

/**
 * Fase 2 · D2. Solicitudes de acompañamiento, sugerencias y asignaciones por tramos
 * (RF-D20 a RF-D27, RF-D30; RN-D01, RN-D03, RN-D04, RN-D06, RN-D10, RN-D11, RN-D14, RN-D17).
 *
 * Una asignación une paciente + institución durante un período (RN-D04). Cada DAI que la cubre es un
 * tramo con fechas (AD-D03): al reemplazar se cierra el tramo y se abre otro, y el DAI saliente deja de
 * ver al paciente desde el día del traspaso (RN-D10, RN-D14). El cronograma es de la asignación: pasa
 * al nuevo DAI. Nada se borra (RN-D11): se cancela, se cierra o se anula con fecha y motivo.
 */

/** Semanas que se miran hacia adelante para advertir choques con turnos y licencias (RF-D23). */
const DIAS_A_REVISAR = 28;

const patron = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const fechaAr = (iso: string) => iso.split('-').reverse().join('/');
const describir = (f: Franja) => `${NOMBRES_DIA[f.diaSemana - 1]} ${f.desde} a ${f.hasta}`;
const aFranja = (f: {
  dia_semana: number;
  minuto_desde: number;
  minuto_hasta: number;
}): Franja => ({
  diaSemana: f.dia_semana,
  desde: horaDeMinutos(f.minuto_desde),
  hasta: horaDeMinutos(f.minuto_hasta),
});
const conflicto = (codigo: string, mensaje: string, extra?: Record<string, unknown>) =>
  new ErrorApp(409, codigo, mensaje, undefined, extra);
const campoInvalido = (campo: string, mensaje: string) =>
  new ErrorApp(400, 'VALIDACION', 'Revisá los datos ingresados', { [campo]: mensaje });

// ---------------------------------------------------------------- alcance

/**
 * Alcance sobre asignaciones. "propio" (D-054): el DAI ve solo las asignaciones en las que tiene un tramo
 * vigente hoy (RN-D14): no antes de que empiece ni después del traspaso (RN-D10). El Profesional Líder
 * además ve todas las de los integrantes de los equipos que lidera.
 */
export type AlcanceAsignaciones = 'todos' | { propio: string | null; equipo: string[] };

export const profesionalEnAlcance = (alc: AlcanceAsignaciones, profesionalId: string) =>
  alc === 'todos' || alc.propio === profesionalId || alc.equipo.includes(profesionalId);

const profesionalesDelAlcanceDe = (alc: Exclude<AlcanceAsignaciones, 'todos'>) => [
  ...new Set([alc.propio, ...alc.equipo].filter((x): x is string => !!x)),
];

/** El tramo `t` está vigente hoy (fechas de Córdoba, ambas incluidas). */
const tramoVigenteSql = sql<boolean>`(t.desde <= ${hoyEnCordoba()}
  AND (t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()}))`;

/** Condición SQL sobre `a` (asignacion_dai). La usan también los acompañamientos y los pacientes (D3). */
export function visibleSql(alc: AlcanceAsignaciones): RawBuilder<boolean> {
  if (alc === 'todos') return sql<boolean>`true`;
  const condiciones = [];
  if (alc.propio) condiciones.push(sql`(t.profesional_id = ${alc.propio} AND ${tramoVigenteSql})`);
  if (alc.equipo.length) condiciones.push(sql`t.profesional_id IN (${sql.join(alc.equipo)})`);
  if (!condiciones.length) return sql<boolean>`false`;
  return sql<boolean>`EXISTS (SELECT 1 FROM tramo_asignacion t
    WHERE t.asignacion_id = a.id AND (${sql.join(condiciones, sql` OR `)}))`;
}

async function exigirAsignacion(db: Db, id: string, alc: AlcanceAsignaciones) {
  const fila = await db
    .selectFrom('asignacion_dai as a')
    .select(['a.id', visibleSql(alc).as('visible')])
    .where('a.id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró la asignación');
  if (!fila.visible) throw prohibido();
}

// ---------------------------------------------------------------- solicitudes (RF-D20, RF-D26)

function baseSolicitudes(db: Db) {
  return db
    .selectFrom('solicitud_acompanamiento as s')
    .innerJoin('persona as pe', 'pe.id', 's.paciente_id')
    .innerJoin('institucion as i', 'i.id', 's.institucion_id')
    .leftJoin('especialidad as e', 'e.id', 's.especialidad_id')
    .select([
      's.id',
      's.paciente_id',
      'pe.nombre as paciente_nombre',
      'pe.apellido as paciente_apellido',
      's.institucion_id',
      'i.nombre as institucion_nombre',
      's.origen',
      's.recibida_el',
      's.prioridad',
      's.estado',
      's.especialidad_id',
      'e.nombre as especialidad_nombre',
      's.franjas_pedidas',
    ]);
}

type FilaSolicitud = Awaited<
  ReturnType<ReturnType<typeof baseSolicitudes>['executeTakeFirstOrThrow']>
>;

const aSolicitud = (f: FilaSolicitud): SolicitudListado => ({
  id: f.id,
  paciente: { id: f.paciente_id, nombre: f.paciente_nombre, apellido: f.paciente_apellido },
  institucion: { id: f.institucion_id, nombre: f.institucion_nombre },
  origen: f.origen as OrigenSolicitud,
  recibidaEl: aFechaIso(f.recibida_el),
  prioridad: f.prioridad,
  estado: f.estado as EstadoSolicitud,
  especialidad:
    f.especialidad_id && f.especialidad_nombre
      ? { id: f.especialidad_id, nombre: f.especialidad_nombre }
      : null,
  franjas: f.franjas_pedidas as unknown as Franja[],
});

export async function listarSolicitudes(
  db: Db,
  f: { estado?: EstadoSolicitud; q?: string; pagina: number; porPagina: number },
): Promise<Pagina<SolicitudListado>> {
  let base = baseSolicitudes(db);
  if (f.estado) base = base.where('s.estado', '=', f.estado);
  if (f.q) {
    const p = patron(f.q);
    base = base.where(
      sql<boolean>`(pe.nombre ILIKE ${p} OR pe.apellido ILIKE ${p}
        OR (pe.apellido || ' ' || pe.nombre) ILIKE ${p} OR i.nombre ILIKE ${p})`,
    );
  }
  const { total } = await base
    .clearSelect()
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = await base
    .orderBy('s.prioridad')
    .orderBy('s.recibida_el')
    .orderBy('s.creada_en')
    .limit(f.porPagina)
    .offset((f.pagina - 1) * f.porPagina)
    .execute();
  return {
    items: filas.map(aSolicitud),
    total: Number(total),
    pagina: f.pagina,
    porPagina: f.porPagina,
  };
}

/** RN-D17: solicitudes abiertas y asignaciones sin cobertura, por prioridad y antigüedad. */
export async function listarSinCubrir(db: Db): Promise<SinCubrir[]> {
  const [solicitudes, asignaciones] = await Promise.all([
    db
      .selectFrom('solicitud_acompanamiento as s')
      .innerJoin('persona as pe', 'pe.id', 's.paciente_id')
      .innerJoin('institucion as i', 'i.id', 's.institucion_id')
      .select([
        's.id',
        's.paciente_id',
        'pe.nombre',
        'pe.apellido',
        's.institucion_id',
        'i.nombre as institucion',
        's.prioridad',
        's.recibida_el as espera_desde',
      ])
      .where('s.estado', '=', 'ABIERTA')
      .execute(),
    db
      .selectFrom('asignacion_dai as a')
      .innerJoin('solicitud_acompanamiento as s', 's.id', 'a.solicitud_id')
      .innerJoin('persona as pe', 'pe.id', 'a.paciente_id')
      .innerJoin('institucion as i', 'i.id', 'a.institucion_id')
      .select([
        'a.id',
        'a.paciente_id',
        'pe.nombre',
        'pe.apellido',
        'a.institucion_id',
        'i.nombre as institucion',
        's.prioridad',
        sql<string>`coalesce((SELECT max(t.hasta) FROM tramo_asignacion t
          WHERE t.asignacion_id = a.id) + 1, a.desde)`.as('espera_desde'),
      ])
      .where('a.estado', '=', 'SIN_COBERTURA')
      .execute(),
  ]);
  const items: SinCubrir[] = [
    ...solicitudes.map((f) => ({ ...f, tipo: 'SOLICITUD' as const })),
    ...asignaciones.map((f) => ({ ...f, tipo: 'ASIGNACION' as const })),
  ].map((f) => ({
    tipo: f.tipo,
    id: f.id,
    paciente: { id: f.paciente_id, nombre: f.nombre, apellido: f.apellido },
    institucion: { id: f.institucion_id, nombre: f.institucion },
    prioridad: f.prioridad,
    esperaDesde: aFechaIso(f.espera_desde),
  }));
  return items.sort(
    (a, b) => a.prioridad - b.prioridad || a.esperaDesde.localeCompare(b.esperaDesde),
  );
}

/** Búsqueda mínima de pacientes para registrar una solicitud: nombre, apellido e institución. */
export async function buscarPacientesParaSolicitud(
  db: Db,
  q: string,
): Promise<PacienteParaSolicitud[]> {
  const p = patron(q);
  const filas = await db
    .selectFrom('paciente as pa')
    .innerJoin('persona as pe', 'pe.id', 'pa.persona_id')
    .leftJoin('institucion as i', 'i.id', 'pa.institucion_id')
    .select([
      'pe.id',
      'pe.nombre',
      'pe.apellido',
      'i.id as institucion_id',
      'i.nombre as institucion',
    ])
    .where('pa.archivado_en', 'is', null)
    .where(
      sql<boolean>`(pe.nombre ILIKE ${p} OR pe.apellido ILIKE ${p}
        OR (pe.apellido || ' ' || pe.nombre) ILIKE ${p} OR (pe.nombre || ' ' || pe.apellido) ILIKE ${p}
        OR pe.documento_numero ILIKE ${p})`,
    )
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .limit(20)
    .execute();
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    apellido: f.apellido,
    institucion:
      f.institucion_id && f.institucion ? { id: f.institucion_id, nombre: f.institucion } : null,
  }));
}

export async function pacienteDeSolicitud(db: Db, id: string): Promise<string> {
  const f = await db
    .selectFrom('solicitud_acompanamiento')
    .select('paciente_id')
    .where('id', '=', id)
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró la solicitud');
  return f.paciente_id;
}

export async function obtenerSolicitud(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
): Promise<SolicitudDetalle> {
  const f = await baseSolicitudes(db)
    .select(['s.necesidad_cifrada', 's.motivo_cancelacion'])
    .where('s.id', '=', id)
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró la solicitud');
  const asignaciones = await db
    .selectFrom('asignacion_dai')
    .select(['id', 'estado', 'desde', 'hasta'])
    .where('solicitud_id', '=', id)
    .orderBy('desde')
    .execute();
  return {
    ...aSolicitud(f),
    necesidad: cifrador.descifrarTexto(f.necesidad_cifrada, `solicitud_dai:${id}`),
    motivoCancelacion: f.motivo_cancelacion,
    asignaciones: asignaciones.map((a) => ({
      id: a.id,
      estado: a.estado as EstadoAsignacion,
      desde: aFechaIso(a.desde),
      hasta: aFechaIso(a.hasta),
    })),
  };
}

export async function crearSolicitud(
  db: Db,
  cifrador: CifradorClinico,
  datos: CrearSolicitudInput,
  actor: Actor,
): Promise<string> {
  const paciente = await db
    .selectFrom('paciente')
    .select(['institucion_id', 'archivado_en'])
    .where('persona_id', '=', datos.pacienteId)
    .executeTakeFirst();
  if (!paciente || paciente.archivado_en)
    throw new ErrorApp(400, 'PACIENTE_INVALIDO', 'El paciente no existe o está archivado', {
      pacienteId: 'Elegí un paciente activo',
    });
  // RN-D04: la solicitud es para una institución. Sin elegirla, la de la ficha del paciente.
  const institucionId = datos.institucionId ?? paciente.institucion_id;
  if (!institucionId)
    throw campoInvalido('institucionId', 'Elegí la institución: el paciente no tiene una cargada');
  await exigirInstitucionActiva(db, institucionId);
  if (datos.especialidadId) await validarEspecialidades(db, [datos.especialidadId]);

  const id = randomUUID();
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('solicitud_acompanamiento')
      .values({
        id,
        paciente_id: datos.pacienteId,
        institucion_id: institucionId,
        origen: datos.origen,
        recibida_el: datos.recibidaEl,
        necesidad_cifrada: cifrador.cifrarTexto(datos.necesidad, `solicitud_dai:${id}`),
        especialidad_id: datos.especialidadId ?? null,
        franjas_pedidas: JSON.stringify(datos.franjas),
        prioridad: datos.prioridad,
        creada_por: actor.usuarioId,
      })
      .execute();
    await auditar(trx, {
      accion: 'SOLICITUD_DAI_CREADA',
      actor,
      recurso: RECURSOS.DAI_SOLICITUDES,
      recursoId: id,
      pacienteId: datos.pacienteId,
      detalle: { institucionId },
    });
  });
  return id;
}

async function solicitudAbiertaParaActualizar(trx: Db, id: string) {
  const f = await trx
    .selectFrom('solicitud_acompanamiento')
    .select([
      'estado',
      'paciente_id',
      'institucion_id',
      'especialidad_id',
      'franjas_pedidas',
      'recibida_el',
    ])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró la solicitud');
  if (f.estado !== 'ABIERTA')
    throw conflicto('SOLICITUD_NO_ABIERTA', 'La solicitud ya fue cubierta o cancelada');
  return f;
}

export async function actualizarSolicitud(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  cambios: ActualizarSolicitudInput,
  actor: Actor,
): Promise<void> {
  if (cambios.institucionId) await exigirInstitucionActiva(db, cambios.institucionId);
  if (cambios.especialidadId) await validarEspecialidades(db, [cambios.especialidadId]);
  await db.transaction().execute(async (trx) => {
    const actual = await solicitudAbiertaParaActualizar(trx, id);
    const set: Record<string, unknown> = {};
    if (cambios.institucionId) set.institucion_id = cambios.institucionId;
    if (cambios.origen) set.origen = cambios.origen;
    if (cambios.recibidaEl) set.recibida_el = cambios.recibidaEl;
    if (cambios.necesidad)
      set.necesidad_cifrada = cifrador.cifrarTexto(cambios.necesidad, `solicitud_dai:${id}`);
    if (cambios.especialidadId !== undefined) set.especialidad_id = cambios.especialidadId;
    if (cambios.franjas) set.franjas_pedidas = JSON.stringify(cambios.franjas);
    if (cambios.prioridad) set.prioridad = cambios.prioridad;
    const campos = Object.keys(set);
    if (!campos.length) return;
    await trx
      .updateTable('solicitud_acompanamiento')
      .set({ ...set, actualizada_en: sql`now()` })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'SOLICITUD_DAI_EDITADA',
      actor,
      recurso: RECURSOS.DAI_SOLICITUDES,
      recursoId: id,
      pacienteId: actual.paciente_id,
      detalle: { campos },
    });
  });
}

/** RF-D26: una solicitud que no se va a cubrir se cancela con motivo. */
export async function cancelarSolicitud(
  db: Db,
  id: string,
  motivo: string,
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const actual = await solicitudAbiertaParaActualizar(trx, id);
    await trx
      .updateTable('solicitud_acompanamiento')
      .set({
        estado: 'CANCELADA',
        motivo_cancelacion: motivo,
        cancelada_por: actor.usuarioId,
        cancelada_en: sql`now()`,
        actualizada_en: sql`now()`,
      })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'SOLICITUD_DAI_CANCELADA',
      actor,
      recurso: RECURSOS.DAI_SOLICITUDES,
      recursoId: id,
      pacienteId: actual.paciente_id,
    });
  });
}

// ---------------------------------------------------------------- ocupación y advertencias (RF-D23)

interface Ocupada extends Franja {
  profesionalId: string;
}

/**
 * Franjas que cada DAI ya tiene comprometidas desde `desde`: cronogramas (no anulados, vigentes desde esa
 * fecha) de asignaciones en las que tiene un tramo que llega a esa fecha y coincide con la vigencia.
 */
async function ocupacion(
  db: Db,
  profesionalIds: string[],
  desde: string,
  excluirAsignacionId?: string,
): Promise<Ocupada[]> {
  if (!profesionalIds.length) return [];
  let q = db
    .selectFrom('cronograma_asignacion as c')
    .innerJoin('tramo_asignacion as t', 't.asignacion_id', 'c.asignacion_id')
    .select(['t.profesional_id', 'c.dia_semana', 'c.minuto_desde', 'c.minuto_hasta'])
    .where('t.profesional_id', 'in', profesionalIds)
    .where('c.anulada_en', 'is', null)
    .where(sql<boolean>`(t.hasta IS NULL OR t.hasta >= ${desde})`)
    .where(sql<boolean>`(c.vigente_hasta IS NULL OR c.vigente_hasta >= ${desde})`)
    // La franja y el tramo se superponen en el tiempo.
    .where(sql<boolean>`(c.vigente_hasta IS NULL OR t.desde <= c.vigente_hasta)`)
    .where(sql<boolean>`(t.hasta IS NULL OR c.vigente_desde <= t.hasta)`);
  if (excluirAsignacionId) q = q.where('c.asignacion_id', '<>', excluirAsignacionId);
  return (await q.execute()).map((f) => ({ profesionalId: f.profesional_id, ...aFranja(f) }));
}

async function disponibilidades(db: Db, profesionalIds: string[]) {
  const mapa = new Map<string, Franja[]>();
  if (!profesionalIds.length) return mapa;
  const filas = await db
    .selectFrom('disponibilidad')
    .select(['profesional_id', 'dia_semana', 'minuto_desde', 'minuto_hasta'])
    .where('profesional_id', 'in', profesionalIds)
    .execute();
  for (const f of filas)
    mapa.set(f.profesional_id, [...(mapa.get(f.profesional_id) ?? []), aFranja(f)]);
  return mapa;
}

/**
 * RF-D23 · RN-D01 · RN-D03: lo que se advierte antes de confirmar un DAI con un cronograma desde una
 * fecha. Ninguna advertencia impide asignar: obliga a justificar.
 */
export async function advertenciasDe(db: Db, v: ValidarAsignacionInput): Promise<Advertencia[]> {
  const hasta = sumarDias(v.desde, DIAS_A_REVISAR - 1);
  const [dispo, ocupadas, turnos, licencias, documentos] = await Promise.all([
    disponibilidades(db, [v.profesionalId]),
    ocupacion(db, [v.profesionalId], v.desde, v.asignacionId),
    db
      .selectFrom('turno as t')
      .select([
        sql<number>`extract(isodow FROM t.inicio AT TIME ZONE ${ZONA_HORARIA})::int`.as('dia'),
        sql<number>`(extract(hour FROM t.inicio AT TIME ZONE ${ZONA_HORARIA}) * 60
          + extract(minute FROM t.inicio AT TIME ZONE ${ZONA_HORARIA}))::int`.as('md'),
        sql<number>`(extract(hour FROM t.fin AT TIME ZONE ${ZONA_HORARIA}) * 60
          + extract(minute FROM t.fin AT TIME ZONE ${ZONA_HORARIA}))::int`.as('mh'),
      ])
      .where('t.profesional_id', '=', v.profesionalId)
      .where('t.estado', 'in', ESTADOS_QUE_OCUPAN)
      .where(
        sql<boolean>`(t.inicio AT TIME ZONE ${ZONA_HORARIA})::date BETWEEN ${v.desde} AND ${hasta}`,
      )
      .execute(),
    db
      .selectFrom('licencia')
      .select(['desde', 'hasta'])
      .where('profesional_id', '=', v.profesionalId)
      .where('anulada_en', 'is', null)
      .where(sql<boolean>`desde <= ${hasta}`)
      .where(sql<boolean>`hasta >= ${v.desde}`)
      .orderBy('desde')
      .execute(),
    db
      .selectFrom('documento_dai')
      .select('id')
      .where('profesional_id', '=', v.profesionalId)
      .where('archivado_en', 'is', null)
      .where(sql<boolean>`vence_el < ${v.desde}`)
      .execute(),
  ]);

  const advertencias: Advertencia[] = [];
  const disponibles = dispo.get(v.profesionalId) ?? [];
  const fuera = v.franjas.filter((f) => !franjaDentroDe(f, disponibles));
  if (fuera.length)
    advertencias.push({
      codigo: 'FUERA_DE_DISPONIBILIDAD',
      mensaje: `Fuera de su disponibilidad: ${fuera.map(describir).join('; ')}`,
    });
  const choques = v.franjas.filter((f) => ocupadas.some((o) => franjasSeSuperponen(f, o)));
  if (choques.length)
    advertencias.push({
      codigo: 'CHOQUE_ASIGNACION',
      mensaje: `Choca con otra asignación suya: ${choques.map(describir).join('; ')}`,
    });
  const turnosQueChocan = turnos.filter((t) =>
    v.franjas.some(
      (f) =>
        f.diaSemana === t.dia && minutosDeHora(f.desde) < t.mh && t.md < minutosDeHora(f.hasta),
    ),
  ).length;
  if (turnosQueChocan)
    advertencias.push({
      codigo: 'CHOQUE_TURNO',
      mensaje: `${turnosQueChocan} ${turnosQueChocan === 1 ? 'turno' : 'turnos'} del Centro en las próximas 4 semanas ${turnosQueChocan === 1 ? 'choca' : 'chocan'} con el cronograma`,
    });
  for (const l of licencias)
    advertencias.push({
      codigo: 'LICENCIA',
      mensaje: `Tiene licencia del ${fechaAr(aFechaIso(l.desde))} al ${fechaAr(aFechaIso(l.hasta))}`,
    });
  if (documentos.length)
    advertencias.push({
      codigo: 'DOCUMENTACION_VENCIDA',
      mensaje: 'Tiene documentación vencida',
    });
  return advertencias;
}

const codigos = (a: Advertencia[]) => [...new Set(a.map((x) => x.codigo))] as CodigoAdvertencia[];

/** RN-D03: con advertencias hay que justificar; sin justificación no se guarda y se devuelven. */
function exigirJustificacion(advertencias: Advertencia[], justificacion?: string | null) {
  if (advertencias.length && !justificacion)
    throw conflicto(
      'ADVERTENCIAS_SIN_JUSTIFICAR',
      'Hay advertencias: para confirmar igual, escribí la justificación',
      { advertencias },
    );
}

export async function bloquearDocVencida(db: Db) {
  return (await leerParametro(db, 'dai_bloquear_doc_vencida', false)) === true;
}

/** El DAI tiene que estar activo (RN-D05) y, si la configuración lo pide, con la documentación al día. */
export async function exigirDaiAsignable(db: Db, profesionalId: string): Promise<CandidatoDai> {
  const [dai] = await candidatosDai(db, [profesionalId]);
  if (!dai)
    throw new ErrorApp(400, 'DAI_INVALIDO', 'El DAI no existe o no está activo', {
      profesionalId: 'Elegí un DAI activo',
    });
  if (dai.documentacionVencida && (await bloquearDocVencida(db)))
    throw conflicto(
      'DOCUMENTACION_VENCIDA',
      'El DAI tiene documentación vencida y la configuración no permite asignarlo',
    );
  return dai;
}

// ---------------------------------------------------------------- sugerencias (RF-D21, RN-D06)

/**
 * RN-D06: orden determinístico. Primero quien cubre todas las franjas dentro de su disponibilidad y sin
 * chocar con lo que ya tiene; después más franjas cubiertas, zona, especialidad, documentación al día,
 * menos minutos asignados y apellido. Cada sugerencia lleva sus motivos.
 */
export async function sugerencias(
  db: Db,
  solicitudId: string,
  franjasElegidas: Franja[] | undefined,
  alc: AlcanceAsignaciones,
): Promise<Sugerencia[]> {
  const solicitud = await db
    .selectFrom('solicitud_acompanamiento as s')
    .innerJoin('institucion as i', 'i.id', 's.institucion_id')
    .select(['s.franjas_pedidas', 's.especialidad_id', 'i.zona_id'])
    .where('s.id', '=', solicitudId)
    .executeTakeFirst();
  if (!solicitud) throw noEncontrado('No se encontró la solicitud');
  const franjas = franjasElegidas ?? (solicitud.franjas_pedidas as unknown as Franja[]);

  let candidatos = await candidatosDai(
    db,
    alc === 'todos' ? undefined : profesionalesDelAlcanceDe(alc),
  );
  if (await bloquearDocVencida(db)) candidatos = candidatos.filter((c) => !c.documentacionVencida);
  const ids = candidatos.map((c) => c.id);
  const [dispo, ocupadas] = await Promise.all([
    disponibilidades(db, ids),
    ocupacion(db, ids, hoyCordoba()),
  ]);

  const lista = candidatos.map((c): Sugerencia => {
    const propias = ocupadas.filter((o) => o.profesionalId === c.id);
    const cubiertas = franjas.filter(
      (f) =>
        franjaDentroDe(f, dispo.get(c.id) ?? []) && !propias.some((o) => franjasSeSuperponen(f, o)),
    ).length;
    return {
      profesional: { id: c.id, nombre: c.nombre, apellido: c.apellido },
      franjasCubiertas: cubiertas,
      franjasPedidas: franjas.length,
      cubreTodas: cubiertas === franjas.length,
      zonaCoincide: !!solicitud.zona_id && c.zonaIds.includes(solicitud.zona_id),
      especialidadCoincide:
        !solicitud.especialidad_id || c.especialidadIds.includes(solicitud.especialidad_id),
      documentacionVigente: !c.documentacionVencida,
      minutosAsignados: c.minutosAsignados,
      minutosDisponibles: c.minutosDisponibles,
    };
  });
  const n = (b: boolean) => (b ? 0 : 1);
  return lista.sort(
    (a, b) =>
      n(a.cubreTodas) - n(b.cubreTodas) ||
      b.franjasCubiertas - a.franjasCubiertas ||
      n(a.zonaCoincide) - n(b.zonaCoincide) ||
      n(a.especialidadCoincide) - n(b.especialidadCoincide) ||
      n(a.documentacionVigente) - n(b.documentacionVigente) ||
      a.minutosAsignados - b.minutosAsignados ||
      a.profesional.apellido.localeCompare(b.profesional.apellido, 'es') ||
      a.profesional.nombre.localeCompare(b.profesional.nombre, 'es') ||
      a.profesional.id.localeCompare(b.profesional.id),
  );
}

// ---------------------------------------------------------------- avisos

async function usuarioDelProfesional(db: Db, profesionalId: string) {
  const f = await db
    .selectFrom('profesional')
    .select('usuario_id')
    .where('persona_id', '=', profesionalId)
    .executeTakeFirst();
  return f?.usuario_id ? [f.usuario_id] : [];
}

/** Avisos en la app, sin datos del paciente en el texto (A3/A4). */
async function avisar(
  trx: Db,
  profesionalId: string,
  tipo: 'DAI_ASIGNACION' | 'DAI_REEMPLAZO' | 'DAI_CRONOGRAMA' | 'DAI_CIERRE',
  asignacionId: string,
  clave: string,
  conEnlace = true,
) {
  const titulos = {
    DAI_ASIGNACION: 'Tenés un acompañamiento nuevo',
    DAI_REEMPLAZO: 'Termina tu acompañamiento en una asignación',
    DAI_CRONOGRAMA: 'Cambió el cronograma de una asignación tuya',
    DAI_CIERRE: 'Se cerró una asignación tuya',
  } as const;
  await notificar(trx, {
    usuarioIds: await usuarioDelProfesional(trx, profesionalId),
    tipo,
    titulo: titulos[tipo],
    cuerpo: 'Entrá al portal DAI para ver el detalle.',
    enlace: conEnlace ? `/dai/asignaciones/${asignacionId}` : undefined,
    recurso: RECURSOS.DAI_ASIGNACIONES,
    recursoId: asignacionId,
    clave,
  });
}

// ---------------------------------------------------------------- asignaciones (RF-D22 a RF-D25, RF-D30)

/**
 * D3: la base impide dos ocupaciones superpuestas (RN-D02). Si otra operación ocupó un horario entre la
 * generación y el alta, se avisa en vez de fallar con un error genérico.
 */
async function conOcupacion<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if ((err as { code?: string }).code === '23P01')
      throw conflicto('OCUPADO', 'Otro cambio ocupó un horario recién. Probá de nuevo.');
    throw err;
  }
}

function exigirDesdeHoy(campo: string, fecha: string) {
  if (fecha < hoyCordoba()) throw campoInvalido(campo, 'Elegí hoy o una fecha posterior');
}

/** RF-D22: confirma el DAI para una solicitud abierta, con su cronograma. */
export async function crearAsignacion(
  db: Db,
  datos: CrearAsignacionInput,
  actor: Actor,
  alc: AlcanceAsignaciones,
): Promise<string> {
  exigirDesdeHoy('desde', datos.desde);
  if (!profesionalEnAlcance(alc, datos.profesionalId)) throw prohibido();
  await exigirDaiAsignable(db, datos.profesionalId);
  const advertencias = await advertenciasDe(db, datos);
  exigirJustificacion(advertencias, datos.justificacion);

  const id = randomUUID();
  const tramoId = randomUUID();
  await conOcupacion(() =>
    db.transaction().execute(async (trx) => {
      const s = await trx
        .selectFrom('solicitud_acompanamiento')
        .select(['estado', 'paciente_id', 'institucion_id'])
        .where('id', '=', datos.solicitudId)
        .forUpdate()
        .executeTakeFirst();
      if (!s) throw noEncontrado('No se encontró la solicitud');
      if (s.estado !== 'ABIERTA')
        throw conflicto('SOLICITUD_NO_ABIERTA', 'La solicitud ya fue cubierta o cancelada');
      await trx
        .insertInto('asignacion_dai')
        .values({
          id,
          solicitud_id: datos.solicitudId,
          paciente_id: s.paciente_id,
          institucion_id: s.institucion_id,
          desde: datos.desde,
          creada_por: actor.usuarioId,
        })
        .execute();
      await trx
        .insertInto('tramo_asignacion')
        .values({
          id: tramoId,
          asignacion_id: id,
          profesional_id: datos.profesionalId,
          desde: datos.desde,
          motivo_inicio: 'Asignación inicial',
          advertencias: codigos(advertencias),
          justificacion: advertencias.length ? datos.justificacion! : null,
          creado_por: actor.usuarioId,
        })
        .execute();
      await trx
        .insertInto('cronograma_asignacion')
        .values(
          datos.franjas.map((f) => ({
            asignacion_id: id,
            dia_semana: f.diaSemana,
            minuto_desde: minutosDeHora(f.desde),
            minuto_hasta: minutosDeHora(f.hasta),
            vigente_desde: datos.desde,
            creado_por: actor.usuarioId,
          })),
        )
        .execute();
      await trx
        .updateTable('solicitud_acompanamiento')
        .set({ estado: 'CUBIERTA', actualizada_en: sql`now()` })
        .where('id', '=', datos.solicitudId)
        .execute();
      await auditar(trx, {
        accion: 'ASIGNACION_DAI_CREADA',
        actor,
        recurso: RECURSOS.DAI_ASIGNACIONES,
        recursoId: id,
        pacienteId: s.paciente_id,
        detalle: {
          solicitudId: datos.solicitudId,
          tramoId,
          profesionalId: datos.profesionalId,
          advertencias: codigos(advertencias),
        },
      });
      // RF-D31: las jornadas hasta el horizonte.
      await generarDesde(trx, id, datos.desde);
      await avisar(trx, datos.profesionalId, 'DAI_ASIGNACION', id, `dai-asignacion:${tramoId}`);
    }),
  );
  return id;
}

async function asignacionParaCambiar(trx: Db, id: string) {
  const a = await trx
    .selectFrom('asignacion_dai')
    .select(['id', 'estado', 'desde', 'hasta', 'paciente_id'])
    .where('id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!a) throw noEncontrado('No se encontró la asignación');
  if (a.estado === 'CERRADA')
    throw conflicto('ASIGNACION_CERRADA', 'La asignación está cerrada: no admite cambios');
  const tramos = await trx
    .selectFrom('tramo_asignacion')
    .select(['id', 'profesional_id', 'desde', 'hasta'])
    .where('asignacion_id', '=', id)
    .orderBy('desde')
    .execute();
  return {
    ...a,
    desde: aFechaIso(a.desde),
    tramos: tramos.map((t) => ({ ...t, desde: aFechaIso(t.desde), hasta: aFechaIso(t.hasta) })),
  };
}

/** Franjas del cronograma que rigen en `fecha` o después (no anuladas). */
async function franjasDesde(db: Db, asignacionId: string, fecha: string): Promise<Franja[]> {
  const filas = await db
    .selectFrom('cronograma_asignacion')
    .select(['dia_semana', 'minuto_desde', 'minuto_hasta'])
    .where('asignacion_id', '=', asignacionId)
    .where('anulada_en', 'is', null)
    .where(sql<boolean>`(vigente_hasta IS NULL OR vigente_hasta >= ${fecha})`)
    .execute();
  return filas.map(aFranja);
}

/**
 * RF-D24 · RN-D10: cambia el DAI desde `fecha`. El tramo actual termina el día anterior (el DAI saliente
 * deja de ver al paciente desde el traspaso) y empieza otro. Sin nuevo DAI, la asignación queda sin
 * cobertura (RN-D17).
 */
export async function reemplazarDai(
  db: Db,
  id: string,
  datos: ReemplazarDaiInput,
  actor: Actor,
  alc: AlcanceAsignaciones,
): Promise<void> {
  exigirDesdeHoy('fecha', datos.fecha);
  let advertencias: Advertencia[] = [];
  if (datos.profesionalId) {
    if (!profesionalEnAlcance(alc, datos.profesionalId)) throw prohibido();
    await exigirDaiAsignable(db, datos.profesionalId);
    advertencias = await advertenciasDe(db, {
      profesionalId: datos.profesionalId,
      desde: datos.fecha,
      franjas: await franjasDesde(db, id, datos.fecha),
      asignacionId: id,
    });
    exigirJustificacion(advertencias, datos.justificacion);
  }

  await conOcupacion(() =>
    db.transaction().execute(async (trx) => {
      const a = await asignacionParaCambiar(trx, id);
      const abierto = a.tramos.find((t) => t.hasta === null);
      const ultimoFin = a.tramos.reduce<string | null>(
        (m, t) => (t.hasta && (!m || t.hasta > m) ? t.hasta : m),
        null,
      );
      if (abierto) {
        if (datos.fecha <= abierto.desde)
          throw conflicto(
            'FECHA_DE_TRASPASO',
            `El tramo actual empieza el ${fechaAr(abierto.desde)}: el traspaso tiene que ser después`,
          );
        if (abierto.profesional_id === datos.profesionalId)
          throw campoInvalido('profesionalId', 'Elegí un DAI distinto del actual');
      } else {
        if (!datos.profesionalId)
          throw conflicto('SIN_COBERTURA', 'La asignación ya está sin cobertura');
        if (ultimoFin && datos.fecha <= ultimoFin)
          throw conflicto(
            'FECHA_DE_TRASPASO',
            `El último tramo termina el ${fechaAr(ultimoFin)}: elegí una fecha posterior`,
          );
      }

      if (abierto)
        await trx
          .updateTable('tramo_asignacion')
          .set({
            hasta: sumarDias(datos.fecha, -1),
            motivo_fin: datos.motivo,
            cerrado_por: actor.usuarioId,
          })
          .where('id', '=', abierto.id)
          .execute();
      let tramoNuevoId: string | null = null;
      if (datos.profesionalId) {
        tramoNuevoId = randomUUID();
        await trx
          .insertInto('tramo_asignacion')
          .values({
            id: tramoNuevoId,
            asignacion_id: id,
            profesional_id: datos.profesionalId,
            desde: datos.fecha,
            motivo_inicio: datos.motivo,
            advertencias: codigos(advertencias),
            justificacion: advertencias.length ? datos.justificacion! : null,
            creado_por: actor.usuarioId,
          })
          .execute();
      }
      const estado: EstadoAsignacion = datos.profesionalId ? 'ACTIVA' : 'SIN_COBERTURA';
      if (estado !== a.estado)
        await trx.updateTable('asignacion_dai').set({ estado }).where('id', '=', id).execute();
      // RN-D10 · D3: lo programado desde el traspaso pasa al DAI nuevo (o se cancela si no hay).
      await cancelarProgramadosDesde(trx, id, datos.fecha, 'Reemplazo del DAI', actor.usuarioId);
      if (datos.profesionalId) await generarDesde(trx, id, datos.fecha);

      await auditar(trx, {
        accion: 'ASIGNACION_DAI_REEMPLAZADA',
        actor,
        recurso: RECURSOS.DAI_ASIGNACIONES,
        recursoId: id,
        pacienteId: a.paciente_id,
        detalle: {
          tramoAnteriorId: abierto?.id ?? null,
          profesionalAnteriorId: abierto?.profesional_id ?? null,
          tramoNuevoId,
          profesionalNuevoId: datos.profesionalId,
          advertencias: codigos(advertencias),
        },
      });
      // El saliente recibe el aviso sin enlace: desde el traspaso ya no ve la asignación.
      if (abierto)
        await avisar(
          trx,
          abierto.profesional_id,
          'DAI_REEMPLAZO',
          id,
          `dai-reemplazo:${abierto.id}`,
          false,
        );
      if (datos.profesionalId && tramoNuevoId)
        await avisar(
          trx,
          datos.profesionalId,
          'DAI_ASIGNACION',
          id,
          `dai-asignacion:${tramoNuevoId}`,
        );
    }),
  );
}

/** RF-D25 · RN-D11: se cierra con fecha (último día) y motivo; nada se borra. */
export async function cerrarAsignacion(
  db: Db,
  id: string,
  datos: { fecha: string; motivo: string },
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const a = await asignacionParaCambiar(trx, id);
    const abierto = a.tramos.find((t) => t.hasta === null);
    // No puede cerrar antes de que termine o empiece un tramo ya registrado.
    const minimo = a.tramos.reduce((m, t) => {
      const f = t.hasta ?? t.desde;
      return f > m ? f : m;
    }, a.desde);
    if (datos.fecha < minimo)
      throw campoInvalido(
        'fecha',
        `La fecha de cierre no puede ser anterior al ${fechaAr(minimo)}`,
      );

    if (abierto)
      await trx
        .updateTable('tramo_asignacion')
        .set({ hasta: datos.fecha, motivo_fin: datos.motivo, cerrado_por: actor.usuarioId })
        .where('id', '=', abierto.id)
        .execute();
    await cerrarCronogramaDesde(trx, id, sumarDias(datos.fecha, 1));
    // RN-D07: después del cierre no queda nada programado.
    await cancelarProgramadosDesde(
      trx,
      id,
      sumarDias(datos.fecha, 1),
      'Cierre de la asignación',
      actor.usuarioId,
    );
    await trx
      .updateTable('asignacion_dai')
      .set({
        estado: 'CERRADA',
        hasta: datos.fecha,
        motivo_cierre: datos.motivo,
        cerrada_por: actor.usuarioId,
        cerrada_en: sql`now()`,
      })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'ASIGNACION_DAI_CERRADA',
      actor,
      recurso: RECURSOS.DAI_ASIGNACIONES,
      recursoId: id,
      pacienteId: a.paciente_id,
      detalle: { tramoId: abierto?.id ?? null },
    });
    if (abierto)
      await avisar(trx, abierto.profesional_id, 'DAI_CIERRE', id, `dai-cierre:${id}`, false);
  });
}

/**
 * Deja de regir el cronograma desde `fecha`: lo que ya rigió termina el día anterior y lo que todavía
 * no había empezado se anula (no se borra).
 */
async function cerrarCronogramaDesde(trx: Db, asignacionId: string, fecha: string) {
  await trx
    .updateTable('cronograma_asignacion')
    .set({ anulada_en: sql`now()` })
    .where('asignacion_id', '=', asignacionId)
    .where('anulada_en', 'is', null)
    .where(sql<boolean>`vigente_desde >= ${fecha}`)
    .execute();
  await trx
    .updateTable('cronograma_asignacion')
    .set({ vigente_hasta: sumarDias(fecha, -1) })
    .where('asignacion_id', '=', asignacionId)
    .where('anulada_en', 'is', null)
    .where(sql<boolean>`(vigente_hasta IS NULL OR vigente_hasta >= ${fecha})`)
    .execute();
}

/** RF-D30: un cambio de cronograma rige desde una fecha; lo anterior queda como historial. */
export async function cambiarCronograma(
  db: Db,
  id: string,
  datos: CambiarCronogramaInput,
  actor: Actor,
): Promise<void> {
  exigirDesdeHoy('desde', datos.desde);
  // Se advierte por cada DAI que cubre la asignación desde esa fecha (el actual y el que viene).
  const pre = await asignacionParaCambiar(db, id);
  if (datos.desde < pre.desde)
    throw campoInvalido('desde', `La asignación empieza el ${fechaAr(pre.desde)}`);
  const afectados = pre.tramos.filter((t) => t.hasta === null || t.hasta >= datos.desde);
  const advertencias: Advertencia[] = [];
  for (const t of afectados) {
    const desde = t.desde > datos.desde ? t.desde : datos.desde;
    for (const adv of await advertenciasDe(db, {
      profesionalId: t.profesional_id,
      desde,
      franjas: datos.franjas,
      asignacionId: id,
    }))
      if (!advertencias.some((x) => x.codigo === adv.codigo && x.mensaje === adv.mensaje))
        advertencias.push(adv);
  }
  exigirJustificacion(advertencias, datos.justificacion);

  await conOcupacion(() =>
    db.transaction().execute(async (trx) => {
      const a = await asignacionParaCambiar(trx, id);
      await cancelarProgramadosDesde(trx, id, datos.desde, 'Cambio de cronograma', actor.usuarioId);
      await cerrarCronogramaDesde(trx, id, datos.desde);
      await trx
        .insertInto('cronograma_asignacion')
        .values(
          datos.franjas.map((f) => ({
            asignacion_id: id,
            dia_semana: f.diaSemana,
            minuto_desde: minutosDeHora(f.desde),
            minuto_hasta: minutosDeHora(f.hasta),
            vigente_desde: datos.desde,
            advertencias: codigos(advertencias),
            justificacion: advertencias.length ? datos.justificacion! : null,
            creado_por: actor.usuarioId,
          })),
        )
        .execute();
      await auditar(trx, {
        accion: 'CRONOGRAMA_DAI_CAMBIADO',
        actor,
        recurso: RECURSOS.DAI_CRONOGRAMA,
        recursoId: id,
        pacienteId: a.paciente_id,
        detalle: { franjas: datos.franjas.length, advertencias: codigos(advertencias) },
      });
      if (a.estado === 'ACTIVA') await generarDesde(trx, id, datos.desde);
      const clave = `dai-cronograma:${id}:${randomUUID()}`;
      for (const t of afectados) await avisar(trx, t.profesional_id, 'DAI_CRONOGRAMA', id, clave);
    }),
  );
}

// ---------------------------------------------------------------- consultas (RF-D27)

/** Cronograma que rige en la fecha de referencia: hoy, el inicio si todavía no empezó, o el cierre. */
const fechaReferenciaSql = sql<string>`least(greatest(${hoyEnCordoba()}, a.desde), coalesce(a.hasta, 'infinity'::date))`;
const minutosSemanaSql = sql<number>`coalesce((
  SELECT sum(c.minuto_hasta - c.minuto_desde) FROM cronograma_asignacion c
  WHERE c.asignacion_id = a.id AND c.anulada_en IS NULL
    AND c.vigente_desde <= ${fechaReferenciaSql}
    AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= ${fechaReferenciaSql})), 0)::int`;
/** DAI del tramo vigente hoy o, si todavía no empezó, del próximo. */
const daiActualSql = sql<string | null>`(SELECT t.profesional_id FROM tramo_asignacion t
  WHERE t.asignacion_id = a.id AND (t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()})
  ORDER BY t.desde LIMIT 1)`;

function baseAsignaciones(db: Db) {
  return db
    .selectFrom('asignacion_dai as a')
    .innerJoin('persona as pe', 'pe.id', 'a.paciente_id')
    .innerJoin('institucion as i', 'i.id', 'a.institucion_id')
    .select([
      'a.id',
      'a.paciente_id',
      'pe.nombre as paciente_nombre',
      'pe.apellido as paciente_apellido',
      'a.institucion_id',
      'i.nombre as institucion_nombre',
      'a.estado',
      'a.desde',
      'a.hasta',
      daiActualSql.as('dai_id'),
      minutosSemanaSql.as('minutos_semana'),
    ]);
}
type FilaAsignacion = Awaited<
  ReturnType<ReturnType<typeof baseAsignaciones>['executeTakeFirstOrThrow']>
>;

async function nombres(db: Db, ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unicos.length) return new Map<string, { id: string; nombre: string; apellido: string }>();
  const filas = await db
    .selectFrom('persona')
    .select(['id', 'nombre', 'apellido'])
    .where('id', 'in', unicos)
    .execute();
  return new Map(filas.map((f) => [f.id, f]));
}

const aAsignacion = (
  f: FilaAsignacion,
  personas: Map<string, { id: string; nombre: string; apellido: string }>,
): AsignacionListado => ({
  id: f.id,
  paciente: { id: f.paciente_id, nombre: f.paciente_nombre, apellido: f.paciente_apellido },
  institucion: { id: f.institucion_id, nombre: f.institucion_nombre },
  estado: f.estado as EstadoAsignacion,
  desde: aFechaIso(f.desde),
  hasta: aFechaIso(f.hasta),
  profesional: f.dai_id ? (personas.get(f.dai_id) ?? null) : null,
  minutosSemana: f.minutos_semana,
});

export async function listarAsignaciones(
  db: Db,
  f: {
    pacienteId?: string;
    profesionalId?: string;
    institucionId?: string;
    estado?: EstadoAsignacion;
    pagina: number;
    porPagina: number;
  },
  alc: AlcanceAsignaciones,
): Promise<Pagina<AsignacionListado>> {
  let base = baseAsignaciones(db).where(visibleSql(alc));
  if (f.pacienteId) base = base.where('a.paciente_id', '=', f.pacienteId);
  if (f.institucionId) base = base.where('a.institucion_id', '=', f.institucionId);
  if (f.estado) base = base.where('a.estado', '=', f.estado);
  if (f.profesionalId)
    base = base.where(
      sql<boolean>`EXISTS (SELECT 1 FROM tramo_asignacion x
        WHERE x.asignacion_id = a.id AND x.profesional_id = ${f.profesionalId})`,
    );
  const { total } = await base
    .clearSelect()
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = await base
    .orderBy(sql`CASE a.estado WHEN 'SIN_COBERTURA' THEN 0 WHEN 'ACTIVA' THEN 1 ELSE 2 END`)
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .orderBy('a.desde', 'desc')
    .limit(f.porPagina)
    .offset((f.pagina - 1) * f.porPagina)
    .execute();
  const personas = await nombres(
    db,
    filas.map((x) => x.dai_id),
  );
  return {
    items: filas.map((x) => aAsignacion(x, personas)),
    total: Number(total),
    pagina: f.pagina,
    porPagina: f.porPagina,
  };
}

export async function obtenerAsignacion(
  db: Db,
  id: string,
  alc: AlcanceAsignaciones,
  permisos: { puedeEditar: boolean; puedeCerrar: boolean; puedeCambiarCronograma: boolean },
): Promise<AsignacionDetalle> {
  await exigirAsignacion(db, id, alc);
  const f = await baseAsignaciones(db)
    .select(['a.solicitud_id', 'a.motivo_cierre'])
    .where('a.id', '=', id)
    .executeTakeFirstOrThrow();
  const [tramos, cronograma] = await Promise.all([
    db
      .selectFrom('tramo_asignacion as t')
      .innerJoin('persona as pe', 'pe.id', 't.profesional_id')
      .select([
        't.id',
        't.profesional_id',
        'pe.nombre',
        'pe.apellido',
        't.desde',
        't.hasta',
        't.motivo_inicio',
        't.motivo_fin',
        't.advertencias',
        't.justificacion',
      ])
      .where('t.asignacion_id', '=', id)
      .orderBy('t.desde')
      .execute(),
    db
      .selectFrom('cronograma_asignacion')
      .select([
        'id',
        'dia_semana',
        'minuto_desde',
        'minuto_hasta',
        'vigente_desde',
        'vigente_hasta',
      ])
      .where('asignacion_id', '=', id)
      .where('anulada_en', 'is', null)
      .orderBy('vigente_desde')
      .orderBy('dia_semana')
      .orderBy('minuto_desde')
      .execute(),
  ]);
  const personas = await nombres(db, [f.dai_id]);
  const hoy = hoyCordoba();
  const franjas: FranjaCronograma[] = cronograma.map((c) => ({
    id: c.id,
    ...aFranja(c),
    vigenteDesde: aFechaIso(c.vigente_desde),
    vigenteHasta: aFechaIso(c.vigente_hasta),
  }));
  const abierta = f.estado !== 'CERRADA';
  return {
    ...aAsignacion(f, personas),
    solicitudId: f.solicitud_id,
    motivoCierre: f.motivo_cierre,
    tramos: tramos.map((t): TramoAsignacion => ({
      id: t.id,
      profesional: { id: t.profesional_id, nombre: t.nombre, apellido: t.apellido },
      desde: aFechaIso(t.desde),
      hasta: aFechaIso(t.hasta),
      motivoInicio: t.motivo_inicio,
      motivoFin: t.motivo_fin,
      advertencias: t.advertencias as CodigoAdvertencia[],
      justificacion: t.justificacion,
    })),
    // En una asignación cerrada, lo último que rigió sigue a la vista.
    cronograma: franjas.filter(
      (c) =>
        c.vigenteHasta === null ||
        c.vigenteHasta >= hoy ||
        (!abierta && c.vigenteHasta === aFechaIso(f.hasta)),
    ),
    cronogramaAnterior: franjas.filter(
      (c) =>
        c.vigenteHasta !== null &&
        c.vigenteHasta < hoy &&
        !(!abierta && c.vigenteHasta === aFechaIso(f.hasta)),
    ),
    puedeEditar: abierta && permisos.puedeEditar,
    puedeCerrar: abierta && permisos.puedeCerrar,
    puedeCambiarCronograma: abierta && permisos.puedeCambiarCronograma,
  };
}

export async function pacienteDeAsignacion(db: Db, id: string): Promise<string> {
  const f = await db
    .selectFrom('asignacion_dai')
    .select('paciente_id')
    .where('id', '=', id)
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró la asignación');
  return f.paciente_id;
}

export async function asignacionVisible(db: Db, id: string, alc: AlcanceAsignaciones) {
  await exigirAsignacion(db, id, alc);
}

/** RF-D07: los tramos de un DAI. El paciente figura solo si quien consulta puede ver la asignación. */
export async function historialDai(
  db: Db,
  profesionalId: string,
  alc: AlcanceAsignaciones,
): Promise<TramoDelDai[]> {
  const filas = await db
    .selectFrom('tramo_asignacion as t')
    .innerJoin('asignacion_dai as a', 'a.id', 't.asignacion_id')
    .innerJoin('institucion as i', 'i.id', 'a.institucion_id')
    .innerJoin('persona as pe', 'pe.id', 'a.paciente_id')
    .select([
      'a.id as asignacion_id',
      'i.id as institucion_id',
      'i.nombre as institucion',
      'pe.id as paciente_id',
      'pe.nombre',
      'pe.apellido',
      't.desde',
      't.hasta',
      't.motivo_fin',
      visibleSql(alc).as('visible'),
    ])
    .where('t.profesional_id', '=', profesionalId)
    .orderBy('t.desde', 'desc')
    .execute();
  return filas.map((f) => ({
    asignacionId: f.asignacion_id,
    institucion: { id: f.institucion_id, nombre: f.institucion },
    paciente: f.visible ? { id: f.paciente_id, nombre: f.nombre, apellido: f.apellido } : null,
    desde: aFechaIso(f.desde),
    hasta: aFechaIso(f.hasta),
    motivoFin: f.motivo_fin,
  }));
}

// ---------------------------------------------------------------- para instituciones (RF-D13, RN-D14)

/** Condición: el tramo está vigente hoy o todavía no empezó. */
const tramoVigenteOFuturo = sql<boolean>`(t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()})`;

/** RN-D14: instituciones de las asignaciones vigentes hoy de un DAI. */
export async function institucionesDelDai(db: Db, profesionalId: string): Promise<string[]> {
  const filas = await db
    .selectFrom('tramo_asignacion as t')
    .innerJoin('asignacion_dai as a', 'a.id', 't.asignacion_id')
    .select('a.institucion_id')
    .distinct()
    .where('t.profesional_id', '=', profesionalId)
    .where(tramoVigenteSql)
    .execute();
  return filas.map((f) => f.institucion_id);
}

/** DAI que hoy (o desde una fecha próxima) acompañan en la institución. Solo nombre y apellido. */
export async function daiDeInstitucion(db: Db, institucionId: string) {
  return db
    .selectFrom('tramo_asignacion as t')
    .innerJoin('asignacion_dai as a', 'a.id', 't.asignacion_id')
    .innerJoin('persona as pe', 'pe.id', 't.profesional_id')
    .select(['pe.id', 'pe.nombre', 'pe.apellido'])
    .distinct()
    .where('a.institucion_id', '=', institucionId)
    .where(tramoVigenteOFuturo)
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .execute();
}

/** Pacientes que un DAI acompaña hoy en una institución (RN-D14). */
export async function pacientesDelDaiEnInstitucion(
  db: Db,
  profesionalId: string,
  institucionId: string,
) {
  return db
    .selectFrom('tramo_asignacion as t')
    .innerJoin('asignacion_dai as a', 'a.id', 't.asignacion_id')
    .innerJoin('persona as pe', 'pe.id', 'a.paciente_id')
    .select(['pe.id', 'pe.nombre', 'pe.apellido'])
    .distinct()
    .where('a.institucion_id', '=', institucionId)
    .where('t.profesional_id', '=', profesionalId)
    .where(tramoVigenteSql)
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .execute();
}
