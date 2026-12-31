import {
  MAXIMO_DIAS_SERIE,
  type AlcanceSerie,
  type CancelarTurnoInput,
  type ConflictoAgenda,
  type CrearTurnoInput,
  type EditarTurnoInput,
  type EstadoTurno,
  type FinalizarTurnoInput,
  type Modalidad,
  type OrigenCancelacion,
  type ParticipanteTurno,
  type ReprogramarTurnoInput,
  type ResultadoAsistencia,
  type ResultadoCrearTurno,
  type TurnoDetalle,
  type TurnoListado,
} from '@ciep/shared';
import { sql, type Transaction } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import type { DB } from '../../core/db/tipos';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { diasEntre, enCordoba, instanteCordoba, sumarDias } from '../../core/time';
import { evaluarPaciente } from '../alertas/evaluacion';
import {
  conflictoDe,
  contextoDeAgenda,
  sugerirHorario,
  verificarCandidato,
  type Candidato,
} from './reglas.service';

type Trx = Transaction<DB>;

const invalido = (mensaje: string, campo = '_') =>
  new ErrorApp(400, 'VALIDACION', mensaje, { [campo]: mensaje });
const estadoInvalido = (mensaje: string) => new ErrorApp(409, 'TURNO_ESTADO', mensaje);
const conflictoAgenda = (
  conflictos: ConflictoAgenda[],
  sugerencia?: { fecha: string; hora: string; consultorioId: string | null } | null,
) =>
  new ErrorApp(
    409,
    'AGENDA_CONFLICTO',
    conflictos.length === 1
      ? `No se puede agendar: ${conflictos[0]!.motivo.charAt(0).toLowerCase()}${conflictos[0]!.motivo.slice(1)}`
      : `Hay ${conflictos.length} horarios con conflicto`,
    undefined,
    { conflictos, sugerencia: sugerencia ?? null },
  );

/** La base rechaza una superposición que se coló entre la verificación y el alta (dos personas a la vez). */
async function conCarrera<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    // Fase 2 · D3 (RN-D02): el choque es con un acompañamiento DAI del profesional.
    if ((err as { constraint?: string })?.constraint === 'ocupacion_sin_superposicion')
      throw new ErrorApp(
        409,
        'CONFLICTO_ACOMPANAMIENTO',
        'El profesional tiene un acompañamiento DAI en ese horario',
        undefined,
        { conflictos: [], sugerencia: null },
      );
    if ((err as { code?: string })?.code === '23P01')
      throw new ErrorApp(
        409,
        'AGENDA_CONFLICTO',
        'Otro turno ocupó ese horario recién. Elegí otro.',
        undefined,
        { conflictos: [], sugerencia: null },
      );
    throw err;
  }
}

/** Filtro de alcance por profesional: `null` = todos; arreglo = los del usuario y su equipo (D-045). */
export type FiltroProfesionales = string[] | null;

const dentroDe = (filtro: FiltroProfesionales, id: string) => !filtro || filtro.includes(id);

// --------------------------------------------------------------------------------------------
// Lectura

async function participantesDe(
  db: Db | Trx,
  turnoIds: string[],
): Promise<Map<string, ParticipanteTurno[]>> {
  const mapa = new Map<string, ParticipanteTurno[]>();
  if (!turnoIds.length) return mapa;
  const filas = await db
    .selectFrom('turno_participante as tp')
    .innerJoin('persona as p', 'p.id', 'tp.paciente_id')
    .leftJoin('cobertura_paciente as cp', 'cp.id', 'tp.cobertura_paciente_id')
    .leftJoin('financiador as f', 'f.id', 'cp.financiador_id')
    .select([
      'tp.turno_id',
      'tp.paciente_id',
      'p.nombre',
      'p.apellido',
      'tp.estado',
      'tp.llegada_en',
      'tp.asistencia',
      'tp.cobertura_registrada_en',
      'tp.cobertura_financiador_nombre',
      'f.nombre as financiadorElegido',
    ])
    .where('tp.turno_id', 'in', turnoIds)
    .orderBy('p.apellido')
    .orderBy('p.nombre')
    .execute();
  for (const f of filas) {
    const lista = mapa.get(f.turno_id) ?? [];
    lista.push({
      pacienteId: f.paciente_id,
      nombre: f.nombre,
      apellido: f.apellido,
      activo: f.estado === 'ACTIVO',
      llegadaEn: f.llegada_en?.toISOString() ?? null,
      asistencia: f.asistencia as ResultadoAsistencia | null,
      cobertura: f.cobertura_registrada_en
        ? (f.cobertura_financiador_nombre ?? 'Sin cobertura')
        : (f.financiadorElegido ?? null),
    });
    mapa.set(f.turno_id, lista);
  }
  return mapa;
}

function consultaBase(db: Db | Trx) {
  return db
    .selectFrom('turno as t')
    .innerJoin('tipo_turno as tt', 'tt.id', 't.tipo_turno_id')
    .innerJoin('persona as pr', 'pr.id', 't.profesional_id')
    .leftJoin('consultorio as c', 'c.id', 't.consultorio_id')
    .leftJoin('lugar as l', 'l.id', 'c.lugar_id')
    .select([
      't.id',
      't.inicio',
      't.fin',
      't.estado',
      't.modalidad',
      't.serie_id',
      't.tipo_turno_id',
      'tt.nombre as tipoNombre',
      'tt.grupal',
      'tt.es_evaluacion',
      't.profesional_id',
      'pr.nombre as profesionalNombre',
      'pr.apellido as profesionalApellido',
      't.consultorio_id',
      'c.nombre as consultorioNombre',
      'l.nombre as lugarNombre',
    ]);
}
type FilaBase = Awaited<ReturnType<ReturnType<typeof consultaBase>['executeTakeFirstOrThrow']>>;

function mapearListado(f: FilaBase, participantes: ParticipanteTurno[]): TurnoListado {
  const ini = enCordoba(f.inicio);
  return {
    id: f.id,
    fecha: ini.fecha,
    hora: ini.hora,
    horaFin: enCordoba(f.fin).hora,
    inicio: f.inicio.toISOString(),
    fin: f.fin.toISOString(),
    estado: f.estado as EstadoTurno,
    modalidad: f.modalidad as Modalidad,
    tipo: {
      id: f.tipo_turno_id,
      nombre: f.tipoNombre,
      grupal: f.grupal,
      esEvaluacion: f.es_evaluacion,
    },
    profesional: {
      id: f.profesional_id,
      nombre: f.profesionalNombre,
      apellido: f.profesionalApellido,
    },
    consultorio: f.consultorio_id
      ? { id: f.consultorio_id, nombre: f.consultorioNombre!, lugar: f.lugarNombre! }
      : null,
    participantes,
    serieId: f.serie_id,
  };
}

export interface FiltrosListado {
  desde: string;
  hasta: string;
  profesionalId?: string;
  consultorioId?: string;
  pacienteId?: string;
  incluirCancelados: boolean;
}

/** RF-47: turnos de un rango (día, semana o mes), por profesional, consultorio o paciente. */
export async function listarTurnos(
  db: Db,
  q: FiltrosListado,
  alcance: FiltroProfesionales,
): Promise<TurnoListado[]> {
  if (diasEntre(q.desde, q.hasta) > 62) throw invalido('El rango máximo es de 62 días', 'hasta');
  if (alcance?.length === 0) return [];
  let consulta = consultaBase(db)
    .where('t.inicio', '>=', instanteCordoba(q.desde, '00:00'))
    .where('t.inicio', '<', instanteCordoba(sumarDias(q.hasta, 1), '00:00'));
  if (!q.incluirCancelados)
    consulta = consulta.where('t.estado', 'not in', ['CANCELADO', 'REPROGRAMADO']);
  if (alcance) consulta = consulta.where('t.profesional_id', 'in', alcance);
  if (q.profesionalId) consulta = consulta.where('t.profesional_id', '=', q.profesionalId);
  if (q.consultorioId) consulta = consulta.where('t.consultorio_id', '=', q.consultorioId);
  if (q.pacienteId)
    consulta = consulta.where('t.id', 'in', (eb) =>
      eb
        .selectFrom('turno_participante')
        .select('turno_id')
        .where('paciente_id', '=', q.pacienteId!)
        .where('estado', '=', 'ACTIVO'),
    );
  const filas = await consulta.orderBy('t.inicio').orderBy('t.id').limit(2000).execute();
  const participantes = await participantesDe(
    db,
    filas.map((f) => f.id),
  );
  return filas.map((f) => mapearListado(f, participantes.get(f.id) ?? []));
}

export async function detalleTurno(
  db: Db,
  id: string,
  alcance: FiltroProfesionales,
): Promise<TurnoDetalle> {
  const f = await consultaBase(db)
    .leftJoin('especialidad as e', 'e.id', 't.especialidad_id')
    .leftJoin('persona as pa', 'pa.id', 't.profesional_atendio_id')
    .leftJoin('serie_turnos as s', 's.id', 't.serie_id')
    .select([
      't.especialidad_id',
      'e.nombre as especialidadNombre',
      't.enlace',
      't.observaciones',
      't.admision_id',
      't.motivo_cambio',
      't.origen_cancelacion',
      't.cambio_en',
      't.reprogramado_desde',
      't.iniciado_en',
      't.finalizado_en',
      't.profesional_atendio_id',
      'pa.nombre as atendioNombre',
      'pa.apellido as atendioApellido',
      's.frecuencia_semanas',
      's.fecha_fin',
    ])
    .where('t.id', '=', id)
    .executeTakeFirst();
  if (!f || !dentroDe(alcance, f.profesional_id)) throw noEncontrado('No se encontró el turno');
  const siguiente = await db
    .selectFrom('turno')
    .select('id')
    .where('reprogramado_desde', '=', id)
    .executeTakeFirst();
  const participantes = await participantesDe(db, [id]);
  return {
    ...mapearListado(f, participantes.get(id) ?? []),
    especialidad: f.especialidad_id
      ? { id: f.especialidad_id, nombre: f.especialidadNombre! }
      : null,
    enlace: f.enlace,
    observaciones: f.observaciones,
    admisionId: f.admision_id,
    motivoCambio: f.motivo_cambio,
    origenCancelacion: f.origen_cancelacion as OrigenCancelacion | null,
    cambioEn: f.cambio_en?.toISOString() ?? null,
    reprogramadoDesde: f.reprogramado_desde,
    reprogramadoA: siguiente?.id ?? null,
    iniciadoEn: f.iniciado_en?.toISOString() ?? null,
    finalizadoEn: f.finalizado_en?.toISOString() ?? null,
    profesionalAtendio: f.profesional_atendio_id
      ? {
          id: f.profesional_atendio_id,
          nombre: f.atendioNombre!,
          apellido: f.atendioApellido!,
        }
      : null,
    serie: f.serie_id
      ? { frecuenciaSemanas: f.frecuencia_semanas!, fechaFin: String(f.fecha_fin) }
      : null,
    habilitaEvolutiva: f.estado === 'FINALIZADO',
  };
}

// --------------------------------------------------------------------------------------------
// Validaciones de entidades

async function exigirProfesionalActivo(db: Db | Trx, id: string, especialidadId?: string | null) {
  const p = await db
    .selectFrom('profesional')
    .select(['estado', 'tipo'])
    .where('persona_id', '=', id)
    .executeTakeFirst();
  if (!p) throw invalido('No se encontró el profesional', 'profesionalId');
  if (p.estado !== 'ACTIVO') throw invalido('El profesional está inactivo', 'profesionalId');
  if (p.tipo === 'DAI')
    throw invalido(
      'El profesional trabaja solo en DAI; no tiene agenda del Centro',
      'profesionalId',
    );
  if (especialidadId) {
    const e = await db
      .selectFrom('profesional_especialidad')
      .select('especialidad_id')
      .where('profesional_id', '=', id)
      .where('especialidad_id', '=', especialidadId)
      .executeTakeFirst();
    if (!e) throw invalido('El profesional no tiene esa especialidad', 'especialidadId');
  }
}

async function exigirConsultorioActivo(db: Db | Trx, id: string) {
  const c = await db
    .selectFrom('consultorio as c')
    .innerJoin('lugar as l', 'l.id', 'c.lugar_id')
    .select(['c.estado', 'l.activo', 'c.capacidad'])
    .where('c.id', '=', id)
    .executeTakeFirst();
  if (!c) throw invalido('No se encontró el consultorio', 'consultorioId');
  if (c.estado !== 'ACTIVO' || !c.activo)
    throw invalido('El consultorio está desactivado', 'consultorioId');
  return c.capacidad;
}

/** CU-07: precondición "paciente admitido" (A7: la evaluación va con una admisión abierta). */
async function exigirPacientesAgendables(db: Db | Trx, ids: string[], esEvaluacion: boolean) {
  const filas = await db
    .selectFrom('paciente as pa')
    .innerJoin('persona as p', 'p.id', 'pa.persona_id')
    .leftJoin('admision as a', (j) =>
      j.onRef('a.paciente_id', '=', 'pa.persona_id').on('a.estado', '=', 'INGRESO'),
    )
    .select(['pa.persona_id', 'pa.archivado_en', 'p.nombre', 'p.apellido', 'a.id as ingreso'])
    .where('pa.persona_id', 'in', ids)
    .execute();
  for (const id of ids) {
    const f = filas.find((x) => x.persona_id === id);
    if (!f) throw noEncontrado('No se encontró el paciente');
    if (f.archivado_en) throw invalido(`${f.nombre} ${f.apellido} está archivado`, 'pacienteIds');
    if (!esEvaluacion && !f.ingreso)
      throw invalido(
        `${f.nombre} ${f.apellido} no completó el ingreso. Para una primera entrevista, agendá una evaluación de admisión.`,
        'pacienteIds',
      );
  }
}

/** A6: cobertura elegida para el turno. Con una sola vigente se toma esa; con varias hay que elegir. */
async function coberturaElegida(
  db: Db | Trx,
  pacienteId: string,
  fecha: string,
  elegida: string | null | undefined,
): Promise<string | null> {
  const vigentes = await db
    .selectFrom('cobertura_paciente as cp')
    .innerJoin('persona as p', 'p.id', 'cp.paciente_id')
    .select(['cp.id', 'p.nombre', 'p.apellido'])
    .where('cp.paciente_id', '=', pacienteId)
    .where(
      sql<boolean>`cp.vigente_desde <= ${fecha}::date AND (cp.vigente_hasta IS NULL OR cp.vigente_hasta >= ${fecha}::date)`,
    )
    .execute();
  if (elegida) {
    if (!vigentes.some((v) => v.id === elegida))
      throw invalido('La cobertura elegida no está vigente para ese paciente', 'coberturas');
    return elegida;
  }
  if (vigentes.length > 1)
    throw invalido(
      `${vigentes[0]!.nombre} ${vigentes[0]!.apellido} tiene más de una cobertura vigente: elegí cuál usar`,
      'coberturas',
    );
  return vigentes[0]?.id ?? null;
}

/** A6 / D-046 (10): al registrar la asistencia se copia la cobertura completa usada. */
async function copiarCobertura(trx: Trx, turnoId: string, pacienteId: string, fecha: string) {
  const p = await trx
    .selectFrom('turno_participante')
    .select('cobertura_paciente_id')
    .where('turno_id', '=', turnoId)
    .where('paciente_id', '=', pacienteId)
    .executeTakeFirstOrThrow();
  const vigentes = await trx
    .selectFrom('cobertura_paciente as cp')
    .innerJoin('financiador as f', 'f.id', 'cp.financiador_id')
    .select(['cp.id', 'cp.financiador_id', 'f.nombre', 'cp.plan', 'cp.numero_afiliado'])
    .where('cp.paciente_id', '=', pacienteId)
    .where(
      sql<boolean>`cp.vigente_desde <= ${fecha}::date AND (cp.vigente_hasta IS NULL OR cp.vigente_hasta >= ${fecha}::date)`,
    )
    .execute();
  const usada =
    vigentes.find((v) => v.id === p.cobertura_paciente_id) ??
    (vigentes.length === 1 ? vigentes[0] : undefined);
  await trx
    .updateTable('turno_participante')
    .set({
      cobertura_paciente_id: usada?.id ?? p.cobertura_paciente_id,
      cobertura_financiador_id: usada?.financiador_id ?? null,
      cobertura_financiador_nombre: usada?.nombre ?? null,
      cobertura_plan: usada?.plan ?? null,
      cobertura_numero_afiliado: usada?.numero_afiliado ?? null,
      cobertura_registrada_en: sql<Date>`now()`,
    })
    .where('turno_id', '=', turnoId)
    .where('paciente_id', '=', pacienteId)
    .execute();
}

// --------------------------------------------------------------------------------------------
// Alta (RF-40, RF-41, RF-43, RF-44, RF-46, A7, A8)

export interface AlcanceAlta {
  profesionales: FiltroProfesionales;
  /** Pacientes del caseload (alcance "propio"); null = todos. */
  pacientes: string[] | null;
}

export async function crearTurnos(
  db: Db,
  datos: CrearTurnoInput,
  actor: Actor,
  alcance: AlcanceAlta,
): Promise<ResultadoCrearTurno> {
  if (!dentroDe(alcance.profesionales, datos.profesionalId))
    throw new ErrorApp(403, 'PROHIBIDO', 'Solo podés agendar en tu agenda o en la de tu equipo');
  if (alcance.pacientes && datos.pacienteIds.some((p) => !alcance.pacientes!.includes(p)))
    throw noEncontrado('No se encontró el paciente');

  const tipo = await db
    .selectFrom('tipo_turno')
    .select(['id', 'grupal', 'es_evaluacion', 'duracion_minutos', 'cupo_maximo', 'activo'])
    .where('id', '=', datos.tipoTurnoId)
    .executeTakeFirst();
  if (!tipo || !tipo.activo) throw invalido('Elegí un tipo de turno activo', 'tipoTurnoId');
  if (!tipo.grupal && datos.pacienteIds.length !== 1)
    throw invalido('Un turno individual lleva un solo paciente', 'pacienteIds');
  if (tipo.grupal && datos.pacienteIds.length > tipo.cupo_maximo!)
    throw invalido(`El cupo de este tipo de turno es de ${tipo.cupo_maximo}`, 'pacienteIds');
  if (datos.modalidad === 'PRESENCIAL' && datos.enlace)
    throw invalido('El enlace es solo para turnos virtuales', 'enlace');

  await exigirProfesionalActivo(db, datos.profesionalId, datos.especialidadId);
  if (datos.consultorioId) {
    const capacidad = await exigirConsultorioActivo(db, datos.consultorioId);
    if (datos.pacienteIds.length > capacidad)
      throw invalido(`El consultorio tiene capacidad para ${capacidad}`, 'consultorioId');
  }
  await exigirPacientesAgendables(db, datos.pacienteIds, tipo.es_evaluacion);

  // A7: la evaluación de admisión va con su admisión abierta y no se repite en serie.
  let admision: { id: string; estado: string } | null = null;
  if (tipo.es_evaluacion) {
    if (!datos.admisionId) throw invalido('Indicá la admisión que se evalúa', 'admisionId');
    if (datos.recurrencia) throw invalido('La evaluación de admisión no se repite', 'recurrencia');
    admision =
      (await db
        .selectFrom('admision')
        .select(['id', 'estado'])
        .where('id', '=', datos.admisionId)
        .where('paciente_id', '=', datos.pacienteIds[0]!)
        .executeTakeFirst()) ?? null;
    if (!admision) throw noEncontrado('No se encontró la admisión');
    if (!['CONSULTA_INICIAL', 'EVALUACION', 'LISTA_ESPERA'].includes(admision.estado))
      throw invalido('La admisión no está abierta', 'admisionId');
  } else if (datos.admisionId) {
    throw invalido('Solo la evaluación de admisión se vincula a una admisión', 'admisionId');
  }

  const coberturas = new Map<string, string | null>();
  for (const p of datos.pacienteIds)
    coberturas.set(p, await coberturaElegida(db, p, datos.fecha, datos.coberturas?.[p]));

  // RF-41: la serie termina en una fecha o al completar una cantidad de sesiones.
  const { recurrencia } = datos;
  const paso = 7 * (recurrencia?.frecuenciaSemanas ?? 1);
  const cantidad = recurrencia ? (recurrencia.cantidad ?? Infinity) : 1;
  if (recurrencia?.hasta && diasEntre(datos.fecha, recurrencia.hasta) > MAXIMO_DIAS_SERIE)
    throw invalido('Una serie puede durar hasta un año', 'recurrencia.hasta');
  if (recurrencia?.cantidad && (recurrencia.cantidad - 1) * paso > MAXIMO_DIAS_SERIE)
    throw invalido('Una serie puede durar hasta un año', 'recurrencia.cantidad');
  const tope = recurrencia?.hasta ?? sumarDias(datos.fecha, MAXIMO_DIAS_SERIE);
  const duracion = datos.duracionMinutos ?? tipo.duracion_minutos;
  const ctx = await contextoDeAgenda(db, datos.profesionalId);
  const conflictos: ConflictoAgenda[] = [];
  const validos: Candidato[] = [];
  let ultimaFecha = datos.fecha;
  // Por cantidad: lo omitido no cuenta como sesión, así que la serie sigue hasta completarla.
  const sesiones = () => validos.length + (datos.omitirConflictos ? 0 : conflictos.length);
  for (let f = datos.fecha; f <= tope && sesiones() < cantidad; f = sumarDias(f, paso)) {
    const inicio = instanteCordoba(f, datos.hora);
    const c: Candidato = {
      profesionalId: datos.profesionalId,
      consultorioId: datos.consultorioId ?? null,
      modalidad: datos.modalidad,
      pacienteIds: datos.pacienteIds,
      inicio,
      fin: new Date(inicio.getTime() + duracion * 60_000),
      excluir: [],
    };
    const motivo = await verificarCandidato(db, ctx, c);
    if (motivo) conflictos.push(conflictoDe(c.inicio, motivo));
    else {
      validos.push(c);
      ultimaFecha = f;
    }
    // Un turno suelto no tiene otra fecha que probar.
    if (!recurrencia) break;
  }
  if (conflictos.length && (!datos.omitirConflictos || !validos.length)) {
    const sugerencia =
      conflictos.length + validos.length === 1
        ? await sugerirHorario(db, {
            profesionalId: datos.profesionalId,
            fecha: datos.fecha,
            hora: datos.hora,
            duracionMinutos: duracion,
            modalidad: datos.modalidad,
            consultorioId: datos.consultorioId ?? undefined,
            pacienteIds: datos.pacienteIds,
            excluir: [],
          })
        : null;
    throw conflictoAgenda(conflictos, sugerencia);
  }

  const ids = await conCarrera(() =>
    db.transaction().execute(async (trx) => {
      let serieId: string | null = null;
      if (recurrencia) {
        serieId = (
          await trx
            .insertInto('serie_turnos')
            .values({
              frecuencia_semanas: recurrencia.frecuenciaSemanas,
              fecha_fin: recurrencia.hasta ?? ultimaFecha,
              creada_por: actor.usuarioId!,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      }
      const creados: string[] = [];
      for (const c of validos) {
        const { id } = await trx
          .insertInto('turno')
          .values({
            tipo_turno_id: datos.tipoTurnoId,
            profesional_id: datos.profesionalId,
            especialidad_id: datos.especialidadId ?? null,
            modalidad: datos.modalidad,
            consultorio_id: datos.consultorioId ?? null,
            enlace: datos.enlace ?? null,
            inicio: c.inicio,
            fin: c.fin,
            serie_id: serieId,
            admision_id: admision?.id ?? null,
            observaciones: datos.observaciones ?? null,
            creado_por: actor.usuarioId!,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .insertInto('turno_participante')
          .values(
            datos.pacienteIds.map((p) => ({
              turno_id: id,
              paciente_id: p,
              cobertura_paciente_id: coberturas.get(p) ?? null,
              agregado_por: actor.usuarioId!,
              // El trigger completa rango y vigente; se envían para cumplir el NOT NULL.
              rango: sql<string>`tstzrange(${c.inicio.toISOString()}::timestamptz, ${c.fin.toISOString()}::timestamptz)`,
              vigente: true,
            })),
          )
          .execute();
        await auditar(trx, {
          accion: 'TURNO_CREADO',
          actor,
          recurso: 'agenda',
          recursoId: id,
          pacienteId: datos.pacienteIds.length === 1 ? datos.pacienteIds[0] : undefined,
          detalle: { serieId, participantes: datos.pacienteIds.length },
        });
        creados.push(id);
      }
      // A7 / CU-05 paso 2: agendar la evaluación pasa la admisión a "evaluación".
      if (admision && admision.estado !== 'EVALUACION') {
        await trx
          .updateTable('admision')
          .set({ estado: 'EVALUACION' })
          .where('id', '=', admision.id)
          .execute();
        await trx
          .insertInto('cambio_estado_admision')
          .values({
            admision_id: admision.id,
            estado: 'EVALUACION',
            motivo: `Evaluación agendada para el ${datos.fecha.split('-').reverse().join('/')} a las ${datos.hora}`,
            responsable_id: actor.usuarioId!,
          })
          .execute();
        await auditar(trx, {
          accion: 'ADMISION_ESTADO',
          actor,
          recurso: 'admisiones',
          recursoId: admision.id,
          pacienteId: datos.pacienteIds[0],
          detalle: { estadoAnterior: admision.estado, estado: 'EVALUACION', turnoId: creados[0] },
        });
      }
      return creados;
    }),
  );
  return { ids, omitidos: conflictos };
}

// --------------------------------------------------------------------------------------------
// Cambios (RF-41, RF-42, RN-05, RN-06)

interface TurnoBase {
  id: string;
  estado: string;
  inicio: Date;
  fin: Date;
  profesional_id: string;
  consultorio_id: string | null;
  modalidad: string;
  enlace: string | null;
  serie_id: string | null;
  tipo_turno_id: string;
  especialidad_id: string | null;
  admision_id: string | null;
  observaciones: string | null;
  grupal: boolean;
}

async function cargarTurno(db: Db | Trx, id: string, alcance: FiltroProfesionales) {
  const t = await db
    .selectFrom('turno as t')
    .innerJoin('tipo_turno as tt', 'tt.id', 't.tipo_turno_id')
    .select([
      't.id',
      't.estado',
      't.inicio',
      't.fin',
      't.profesional_id',
      't.consultorio_id',
      't.modalidad',
      't.enlace',
      't.serie_id',
      't.tipo_turno_id',
      't.especialidad_id',
      't.admision_id',
      't.observaciones',
      'tt.grupal',
    ])
    .where('t.id', '=', id)
    .executeTakeFirst();
  if (!t || !dentroDe(alcance, t.profesional_id)) throw noEncontrado('No se encontró el turno');
  return t as TurnoBase;
}

/** RN-06: la ocurrencia elegida y, si se pide, las siguientes de la serie todavía programadas. */
async function objetivos(db: Db | Trx, t: TurnoBase, alcanceSerie: AlcanceSerie) {
  if (alcanceSerie === 'ESTE' || !t.serie_id) return [t];
  const siguientes = await db
    .selectFrom('turno as t')
    .innerJoin('tipo_turno as tt', 'tt.id', 't.tipo_turno_id')
    .select([
      't.id',
      't.estado',
      't.inicio',
      't.fin',
      't.profesional_id',
      't.consultorio_id',
      't.modalidad',
      't.enlace',
      't.serie_id',
      't.tipo_turno_id',
      't.especialidad_id',
      't.admision_id',
      't.observaciones',
      'tt.grupal',
    ])
    .where('t.serie_id', '=', t.serie_id)
    .where('t.inicio', '>', t.inicio)
    .where('t.estado', '=', 'PROGRAMADO')
    .orderBy('t.inicio')
    .execute();
  return [t, ...(siguientes as TurnoBase[])];
}

async function pacientesActivos(db: Db | Trx, turnoId: string) {
  return (
    await db
      .selectFrom('turno_participante')
      .select(['paciente_id', 'cobertura_paciente_id'])
      .where('turno_id', '=', turnoId)
      .where('estado', '=', 'ACTIVO')
      .execute()
  ).map((p) => ({ id: p.paciente_id, cobertura: p.cobertura_paciente_id }));
}

/** Cambios que no mueven el horario: modalidad, consultorio, enlace, observaciones. */
export async function editarTurno(
  db: Db,
  id: string,
  datos: EditarTurnoInput,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<number> {
  const t = await cargarTurno(db, id, alcance);
  if (!['PROGRAMADO', 'EN_ESPERA'].includes(t.estado))
    throw estadoInvalido('Solo se editan turnos que todavía no empezaron');
  const lista = await objetivos(db, t, datos.alcance);
  const conflictos: ConflictoAgenda[] = [];
  const cambios = lista.map((o) => {
    const modalidad = (datos.modalidad ?? o.modalidad) as Modalidad;
    const consultorioId =
      datos.modalidad !== undefined
        ? (datos.consultorioId ?? null)
        : datos.consultorioId !== undefined
          ? datos.consultorioId
          : o.consultorio_id;
    const enlace =
      modalidad === 'VIRTUAL' ? (datos.enlace !== undefined ? datos.enlace : o.enlace) : null;
    return { o, modalidad, consultorioId, enlace };
  });
  for (const c of cambios) {
    if ((c.modalidad === 'PRESENCIAL') !== !!c.consultorioId)
      throw invalido(
        'Los turnos presenciales llevan consultorio; los virtuales, no',
        'consultorioId',
      );
    if (datos.enlace && c.modalidad !== 'VIRTUAL')
      throw invalido('El enlace es solo para turnos virtuales', 'enlace');
  }
  const mueveLugar = datos.modalidad !== undefined || datos.consultorioId !== undefined;
  if (mueveLugar) {
    const ctx = await contextoDeAgenda(db, t.profesional_id);
    for (const c of cambios) {
      if (c.consultorioId) await exigirConsultorioActivo(db, c.consultorioId);
      const motivo = await verificarCandidato(
        db,
        ctx,
        {
          profesionalId: c.o.profesional_id,
          consultorioId: c.consultorioId,
          modalidad: c.modalidad,
          pacienteIds: [],
          inicio: c.o.inicio,
          fin: c.o.fin,
          excluir: [c.o.id],
        },
        0,
      );
      if (motivo) conflictos.push(conflictoDe(c.o.inicio, motivo));
    }
    if (conflictos.length) throw conflictoAgenda(conflictos);
  }
  await conCarrera(() =>
    db.transaction().execute(async (trx) => {
      for (const c of cambios) {
        await trx
          .updateTable('turno')
          .set({
            modalidad: c.modalidad,
            consultorio_id: c.consultorioId,
            enlace: c.enlace,
            ...(datos.observaciones !== undefined && { observaciones: datos.observaciones }),
            actualizado_en: sql<Date>`now()`,
          })
          .where('id', '=', c.o.id)
          .execute();
        await auditar(trx, {
          accion: 'TURNO_EDITADO',
          actor,
          recurso: 'agenda',
          recursoId: c.o.id,
          detalle: {
            campos: Object.keys(datos).filter((k) => k !== 'alcance'),
            alcance: datos.alcance,
          },
        });
      }
    }),
  );
  return cambios.length;
}

/** RN-05: reprogramar crea un turno nuevo y deja el original como "reprogramado", con motivo. */
export async function reprogramarTurno(
  db: Db,
  id: string,
  datos: ReprogramarTurnoInput,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<string[]> {
  const t = await cargarTurno(db, id, alcance);
  if (t.estado !== 'PROGRAMADO')
    throw estadoInvalido('Solo se reprograman turnos programados que no empezaron');
  const profesionalId = datos.profesionalId ?? t.profesional_id;
  if (!dentroDe(alcance, profesionalId))
    throw new ErrorApp(403, 'PROHIBIDO', 'Solo podés agendar en tu agenda o en la de tu equipo');
  if (profesionalId !== t.profesional_id) await exigirProfesionalActivo(db, profesionalId);
  const lista = await objetivos(db, t, datos.alcance);
  const desplazamiento = diasEntre(enCordoba(t.inicio).fecha, datos.fecha);
  const ctx = await contextoDeAgenda(db, profesionalId);
  const excluir = lista.map((o) => o.id);
  const nuevos: {
    o: TurnoBase;
    c: Candidato;
    enlace: string | null;
    pacientes: { id: string; cobertura: string | null }[];
  }[] = [];
  const conflictos: ConflictoAgenda[] = [];
  for (const o of lista) {
    const modalidad = (datos.modalidad ?? o.modalidad) as Modalidad;
    const consultorioId =
      datos.modalidad !== undefined
        ? (datos.consultorioId ?? null)
        : datos.consultorioId !== undefined
          ? datos.consultorioId
          : o.consultorio_id;
    if ((modalidad === 'PRESENCIAL') !== !!consultorioId)
      throw invalido(
        'Los turnos presenciales llevan consultorio; los virtuales, no',
        'consultorioId',
      );
    if (datos.enlace && modalidad !== 'VIRTUAL')
      throw invalido('El enlace es solo para turnos virtuales', 'enlace');
    if (consultorioId && consultorioId !== o.consultorio_id)
      await exigirConsultorioActivo(db, consultorioId);
    const fecha = sumarDias(enCordoba(o.inicio).fecha, desplazamiento);
    const inicio = instanteCordoba(fecha, datos.hora);
    const duracion =
      datos.duracionMinutos ?? Math.round((o.fin.getTime() - o.inicio.getTime()) / 60_000);
    const pacientes = await pacientesActivos(db, o.id);
    const c: Candidato = {
      profesionalId,
      consultorioId,
      modalidad,
      pacienteIds: pacientes.map((p) => p.id),
      inicio,
      fin: new Date(inicio.getTime() + duracion * 60_000),
      excluir,
    };
    const motivo = await verificarCandidato(db, ctx, c);
    if (motivo) conflictos.push(conflictoDe(inicio, motivo));
    nuevos.push({
      o,
      c,
      enlace:
        modalidad === 'VIRTUAL' ? (datos.enlace !== undefined ? datos.enlace : o.enlace) : null,
      pacientes,
    });
  }
  if (conflictos.length) {
    const sugerencia =
      lista.length === 1
        ? await sugerirHorario(db, {
            profesionalId,
            fecha: datos.fecha,
            hora: datos.hora,
            duracionMinutos: Math.round(
              (nuevos[0]!.c.fin.getTime() - nuevos[0]!.c.inicio.getTime()) / 60_000,
            ),
            modalidad: nuevos[0]!.c.modalidad,
            consultorioId: nuevos[0]!.c.consultorioId ?? undefined,
            pacienteIds: nuevos[0]!.c.pacienteIds,
            excluir,
          })
        : null;
    throw conflictoAgenda(conflictos, sugerencia);
  }
  return conCarrera(() =>
    db.transaction().execute(async (trx) => {
      const ids: string[] = [];
      for (const n of nuevos) {
        // Primero se libera el horario original; después se crea el nuevo.
        const r = await trx
          .updateTable('turno')
          .set({
            estado: 'REPROGRAMADO',
            motivo_cambio: datos.motivo,
            cambio_por: actor.usuarioId,
            cambio_en: sql<Date>`now()`,
            actualizado_en: sql<Date>`now()`,
          })
          .where('id', '=', n.o.id)
          .where('estado', '=', 'PROGRAMADO')
          .executeTakeFirst();
        if (!r.numUpdatedRows) throw estadoInvalido('El turno cambió mientras lo reprogramabas');
        const { id: nuevoId } = await trx
          .insertInto('turno')
          .values({
            tipo_turno_id: n.o.tipo_turno_id,
            profesional_id: n.c.profesionalId,
            especialidad_id: profesionalId === n.o.profesional_id ? n.o.especialidad_id : null,
            modalidad: n.c.modalidad,
            consultorio_id: n.c.consultorioId,
            enlace: n.enlace,
            inicio: n.c.inicio,
            fin: n.c.fin,
            serie_id: n.o.serie_id,
            admision_id: n.o.admision_id,
            observaciones: n.o.observaciones,
            reprogramado_desde: n.o.id,
            creado_por: actor.usuarioId!,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        if (n.pacientes.length)
          await trx
            .insertInto('turno_participante')
            .values(
              n.pacientes.map((p) => ({
                turno_id: nuevoId,
                paciente_id: p.id,
                cobertura_paciente_id: p.cobertura,
                agregado_por: actor.usuarioId!,
                rango: sql<string>`tstzrange(${n.c.inicio.toISOString()}::timestamptz, ${n.c.fin.toISOString()}::timestamptz)`,
                vigente: true,
              })),
            )
            .execute();
        await auditar(trx, {
          accion: 'TURNO_REPROGRAMADO',
          actor,
          recurso: 'agenda',
          recursoId: n.o.id,
          pacienteId: n.pacientes.length === 1 ? n.pacientes[0]!.id : undefined,
          detalle: { turnoNuevoId: nuevoId, alcance: datos.alcance },
        });
        ids.push(nuevoId);
      }
      return ids;
    }),
  );
}

/** RF-42, RN-05, RN-09: cancelar con motivo. Una cancelación del centro no cuenta como falta. */
export async function cancelarTurno(
  db: Db,
  id: string,
  datos: CancelarTurnoInput,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<number> {
  const t = await cargarTurno(db, id, alcance);
  if (!['PROGRAMADO', 'EN_ESPERA'].includes(t.estado))
    throw estadoInvalido('Solo se cancelan turnos que todavía no empezaron');
  if (t.grupal && datos.origen === 'PACIENTE')
    throw invalido(
      'En un turno grupal, si un paciente no viene se lo quita del turno o se registra su ausencia',
      'origen',
    );
  const lista = await objetivos(db, t, datos.alcance);
  const asistencia: ResultadoAsistencia =
    datos.origen === 'CENTRO' ? 'CANCELADO_CENTRO' : 'AUSENTE_CON_AVISO';
  await db.transaction().execute(async (trx) => {
    for (const o of lista) {
      await trx
        .updateTable('turno')
        .set({
          estado: 'CANCELADO',
          origen_cancelacion: datos.origen,
          motivo_cambio: datos.motivo,
          cambio_por: actor.usuarioId,
          cambio_en: sql<Date>`now()`,
          actualizado_en: sql<Date>`now()`,
        })
        .where('id', '=', o.id)
        .execute();
      const pacientes = await pacientesActivos(trx, o.id);
      await trx
        .updateTable('turno_participante')
        .set({ asistencia, asistencia_por: actor.usuarioId, asistencia_en: sql<Date>`now()` })
        .where('turno_id', '=', o.id)
        .where('estado', '=', 'ACTIVO')
        .execute();
      if (datos.origen === 'PACIENTE')
        for (const p of pacientes) {
          await copiarCobertura(trx, o.id, p.id, enCordoba(o.inicio).fecha);
          // RN-13: una ausencia con aviso ya ocurrida se evalúa enseguida (las futuras, cuando llegue el día).
          await evaluarPaciente(trx, p.id, 'asistencia');
        }
      await auditar(trx, {
        accion: 'TURNO_CANCELADO',
        actor,
        recurso: 'agenda',
        recursoId: o.id,
        pacienteId: pacientes.length === 1 ? pacientes[0]!.id : undefined,
        detalle: { origen: datos.origen, alcance: datos.alcance },
      });
    }
  });
  return lista.length;
}

// --------------------------------------------------------------------------------------------
// Participantes de un turno grupal (A8)

export async function agregarParticipante(
  db: Db,
  id: string,
  pacienteId: string,
  coberturaId: string | null | undefined,
  actor: Actor,
  alcance: AlcanceAlta,
): Promise<void> {
  const t = await cargarTurno(db, id, alcance.profesionales);
  if (alcance.pacientes && !alcance.pacientes.includes(pacienteId))
    throw noEncontrado('No se encontró el paciente');
  if (!t.grupal) throw invalido('Solo los turnos grupales suman participantes', 'pacienteId');
  if (!['PROGRAMADO', 'EN_ESPERA'].includes(t.estado))
    throw estadoInvalido('El turno ya empezó o terminó');
  const tipo = await db
    .selectFrom('tipo_turno')
    .select('cupo_maximo')
    .where('id', '=', t.tipo_turno_id)
    .executeTakeFirstOrThrow();
  const actuales = await pacientesActivos(db, id);
  if (actuales.some((p) => p.id === pacienteId))
    throw invalido('El paciente ya está en el turno', 'pacienteId');
  const capacidad = t.consultorio_id ? await exigirConsultorioActivo(db, t.consultorio_id) : 100;
  if (actuales.length + 1 > Math.min(tipo.cupo_maximo ?? 100, capacidad))
    throw invalido('El turno no tiene cupo', 'pacienteId');
  await exigirPacientesAgendables(db, [pacienteId], false);
  const cobertura = await coberturaElegida(db, pacienteId, enCordoba(t.inicio).fecha, coberturaId);
  const motivo = await verificarCandidato(
    db,
    await contextoDeAgenda(db, t.profesional_id),
    {
      profesionalId: t.profesional_id,
      consultorioId: null,
      modalidad: t.modalidad as Modalidad,
      pacienteIds: [pacienteId],
      inicio: t.inicio,
      fin: t.fin,
      excluir: [id],
    },
    0,
  );
  if (motivo) throw conflictoAgenda([conflictoDe(t.inicio, motivo)]);
  await conCarrera(() =>
    db.transaction().execute(async (trx) => {
      const existente = await trx
        .selectFrom('turno_participante')
        .select('estado')
        .where('turno_id', '=', id)
        .where('paciente_id', '=', pacienteId)
        .executeTakeFirst();
      if (existente)
        await trx
          .updateTable('turno_participante')
          .set({ estado: 'ACTIVO', motivo_quitado: null, cobertura_paciente_id: cobertura })
          .where('turno_id', '=', id)
          .where('paciente_id', '=', pacienteId)
          .execute();
      else
        await trx
          .insertInto('turno_participante')
          .values({
            turno_id: id,
            paciente_id: pacienteId,
            cobertura_paciente_id: cobertura,
            agregado_por: actor.usuarioId!,
            rango: sql<string>`tstzrange(${t.inicio.toISOString()}::timestamptz, ${t.fin.toISOString()}::timestamptz)`,
            vigente: true,
          })
          .execute();
      await auditar(trx, {
        accion: 'TURNO_PARTICIPANTE_AGREGADO',
        actor,
        recurso: 'agenda',
        recursoId: id,
        pacienteId,
      });
    }),
  );
}

export async function quitarParticipante(
  db: Db,
  id: string,
  pacienteId: string,
  motivo: string,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<void> {
  const t = await cargarTurno(db, id, alcance);
  if (!t.grupal) throw invalido('En un turno individual se cancela el turno', 'pacienteId');
  if (!['PROGRAMADO', 'EN_ESPERA'].includes(t.estado))
    throw estadoInvalido('El turno ya empezó o terminó');
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .updateTable('turno_participante')
      .set({ estado: 'QUITADO', motivo_quitado: motivo })
      .where('turno_id', '=', id)
      .where('paciente_id', '=', pacienteId)
      .where('estado', '=', 'ACTIVO')
      .executeTakeFirst();
    if (!r.numUpdatedRows) throw noEncontrado('El paciente no está en el turno');
    await auditar(trx, {
      accion: 'TURNO_PARTICIPANTE_QUITADO',
      actor,
      recurso: 'agenda',
      recursoId: id,
      pacienteId,
    });
  });
}

// --------------------------------------------------------------------------------------------
// Check-in y atención (RF-48, RF-49, RN-09, A6)

const esDeHoy = (t: TurnoBase) => enCordoba(t.inicio).fecha === enCordoba(new Date()).fecha;

export async function registrarLlegada(
  db: Db,
  id: string,
  pacienteId: string | undefined,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<void> {
  const t = await cargarTurno(db, id, alcance);
  if (!['PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION'].includes(t.estado))
    throw estadoInvalido('El turno no admite registrar llegadas');
  if (!esDeHoy(t)) throw estadoInvalido('La llegada se registra el día del turno');
  const pacientes = await pacientesActivos(db, id);
  const paciente = pacienteId ?? (pacientes.length === 1 ? pacientes[0]!.id : undefined);
  if (!paciente) throw invalido('Indicá qué paciente llegó', 'pacienteId');
  if (!pacientes.some((p) => p.id === paciente))
    throw noEncontrado('El paciente no está en el turno');
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('turno_participante')
      .set({ llegada_en: sql<Date>`coalesce(llegada_en, now())` })
      .where('turno_id', '=', id)
      .where('paciente_id', '=', paciente)
      .execute();
    if (t.estado === 'PROGRAMADO')
      await trx
        .updateTable('turno')
        .set({ estado: 'EN_ESPERA', actualizado_en: sql<Date>`now()` })
        .where('id', '=', id)
        .execute();
    await auditar(trx, {
      accion: 'TURNO_LLEGADA',
      actor,
      recurso: 'asistencia',
      recursoId: id,
      pacienteId: paciente,
    });
  });
}

export async function iniciarAtencion(
  db: Db,
  id: string,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<void> {
  const t = await cargarTurno(db, id, alcance);
  const puedeIniciar =
    t.estado === 'EN_ESPERA' || (t.estado === 'PROGRAMADO' && t.modalidad === 'VIRTUAL');
  if (!puedeIniciar)
    throw estadoInvalido(
      t.estado === 'PROGRAMADO'
        ? 'Registrá primero la llegada del paciente'
        : 'El turno no se puede iniciar en este estado',
    );
  if (!esDeHoy(t)) throw estadoInvalido('La atención se inicia el día del turno');
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('turno')
      .set({
        estado: 'EN_ATENCION',
        iniciado_en: sql<Date>`now()`,
        actualizado_en: sql<Date>`now()`,
      })
      .where('id', '=', id)
      .execute();
    await auditar(trx, { accion: 'TURNO_INICIADO', actor, recurso: 'asistencia', recursoId: id });
  });
}

export async function finalizarTurno(
  db: Db,
  id: string,
  datos: FinalizarTurnoInput,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<void> {
  const t = await cargarTurno(db, id, alcance);
  // D-049: un turno de un día pasado que quedó sin cerrar se puede finalizar después (asistencia tardía).
  const tardio = enCordoba(t.inicio).fecha < enCordoba(new Date()).fecha;
  if (!(t.estado === 'EN_ATENCION' || (tardio && ['PROGRAMADO', 'EN_ESPERA'].includes(t.estado))))
    throw estadoInvalido(
      tardio
        ? 'Ese turno ya tiene la asistencia registrada'
        : 'Solo se finaliza un turno en atención',
    );
  const atendio = datos.profesionalAtendioId ?? t.profesional_id;
  if (atendio !== t.profesional_id) await exigirProfesionalActivo(db, atendio);
  const participantes = await db
    .selectFrom('turno_participante')
    .select(['paciente_id', 'llegada_en'])
    .where('turno_id', '=', id)
    .where('estado', '=', 'ACTIVO')
    .execute();
  for (const a of datos.asistencias ?? [])
    if (!participantes.some((p) => p.paciente_id === a.pacienteId))
      throw invalido('Hay un paciente que no está en el turno', 'asistencias');
  const resultados = participantes.map((p) => ({
    pacienteId: p.paciente_id,
    resultado: (datos.asistencias?.find((a) => a.pacienteId === p.paciente_id)?.resultado ??
      (p.llegada_en || t.modalidad === 'VIRTUAL' || tardio
        ? 'PRESENTE'
        : 'AUSENTE_SIN_AVISO')) as ResultadoAsistencia,
  }));
  if (!t.grupal && resultados[0]?.resultado !== 'PRESENTE')
    throw invalido(
      'Si el paciente no vino, registrá la ausencia en lugar de finalizar',
      'asistencias',
    );
  const fecha = enCordoba(t.inicio).fecha;
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('turno')
      .set({
        estado: 'FINALIZADO',
        finalizado_en: sql<Date>`now()`,
        profesional_atendio_id: atendio,
        actualizado_en: sql<Date>`now()`,
      })
      .where('id', '=', id)
      .execute();
    for (const r of resultados) {
      await trx
        .updateTable('turno_participante')
        .set({
          asistencia: r.resultado,
          asistencia_por: actor.usuarioId,
          asistencia_en: sql<Date>`now()`,
        })
        .where('turno_id', '=', id)
        .where('paciente_id', '=', r.pacienteId)
        .execute();
      await copiarCobertura(trx, id, r.pacienteId, fecha);
    }
    await auditar(trx, {
      accion: 'TURNO_FINALIZADO',
      actor,
      recurso: 'asistencia',
      recursoId: id,
      pacienteId: resultados.length === 1 ? resultados[0]!.pacienteId : undefined,
      detalle: {
        profesionalAtendioId: atendio,
        participantes: resultados.length,
        ...(t.estado !== 'EN_ATENCION' && { tardio: true }),
      },
    });
    // RN-13: las reglas de alerta se evalúan tras cada registro de asistencia, en la misma transacción.
    for (const r of resultados) await evaluarPaciente(trx, r.pacienteId, 'asistencia');
  });
}

export async function registrarAusencia(
  db: Db,
  id: string,
  conAviso: boolean,
  actor: Actor,
  alcance: FiltroProfesionales,
): Promise<void> {
  const t = await cargarTurno(db, id, alcance);
  if (t.grupal)
    throw invalido(
      'En un turno grupal la ausencia se registra por paciente al finalizar',
      'conAviso',
    );
  if (!['PROGRAMADO', 'EN_ESPERA'].includes(t.estado))
    throw estadoInvalido('El turno no admite registrar una ausencia');
  if (enCordoba(t.inicio).fecha > enCordoba(new Date()).fecha)
    throw estadoInvalido('La ausencia se registra desde el día del turno');
  const [paciente] = await pacientesActivos(db, id);
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('turno')
      .set({
        estado: 'AUSENTE',
        cambio_por: actor.usuarioId,
        cambio_en: sql<Date>`now()`,
        actualizado_en: sql<Date>`now()`,
      })
      .where('id', '=', id)
      .execute();
    if (paciente) {
      await trx
        .updateTable('turno_participante')
        .set({
          asistencia: conAviso ? 'AUSENTE_CON_AVISO' : 'AUSENTE_SIN_AVISO',
          asistencia_por: actor.usuarioId,
          asistencia_en: sql<Date>`now()`,
        })
        .where('turno_id', '=', id)
        .where('paciente_id', '=', paciente.id)
        .execute();
      await copiarCobertura(trx, id, paciente.id, enCordoba(t.inicio).fecha);
    }
    await auditar(trx, {
      accion: 'TURNO_AUSENTE',
      actor,
      recurso: 'asistencia',
      recursoId: id,
      pacienteId: paciente?.id,
      detalle: { conAviso },
    });
    if (paciente) await evaluarPaciente(trx, paciente.id, 'asistencia');
  });
}
