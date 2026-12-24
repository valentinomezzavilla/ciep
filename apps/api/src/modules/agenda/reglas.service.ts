import {
  minutosDeHora,
  type ConflictoAgenda,
  type FranjaHoraria,
  type HorarioLibre,
  type Modalidad,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { diaDeLaSemana, enCordoba, instanteCordoba, sumarDias } from '../../core/time';
import { horarioDelCentro, intervaloDeAgenda } from '../configuracion/configuracion.service';

/**
 * Reglas de la agenda (RN-01 a RN-04). La base también impide las superposiciones (EXCLUDE), así que
 * estas comprobaciones sirven para explicar el problema y sugerir otro horario; la última palabra es de la base.
 */

export const ESTADOS_QUE_OCUPAN = [
  'PROGRAMADO',
  'EN_ESPERA',
  'EN_ATENCION',
  'FINALIZADO',
  'AUSENTE',
] as const;

/** Margen para registrar un turno que acaba de empezar (por ejemplo, un paciente que llegó sin turno). */
export const MARGEN_PASADO_MS = 30 * 60_000;

export interface Candidato {
  profesionalId: string;
  consultorioId: string | null;
  modalidad: Modalidad;
  pacienteIds: string[];
  inicio: Date;
  fin: Date;
  /** Turnos que se reemplazan (reprogramación): no cuentan como ocupados. */
  excluir: string[];
}

interface Contexto {
  horarioCentro: FranjaHoraria[];
  disponibilidad: { dia_semana: number; minuto_desde: number; minuto_hasta: number }[];
  licencias: { desde: string; hasta: string }[];
  lugarExterno: Map<string, boolean>;
}

/** Datos que no cambian entre ocurrencias de una serie: se cargan una vez. */
export async function contextoDeAgenda(db: Db, profesionalId: string): Promise<Contexto> {
  const [horarioCentro, disponibilidad, licencias, consultorios] = await Promise.all([
    horarioDelCentro(db),
    db
      .selectFrom('disponibilidad')
      .select(['dia_semana', 'minuto_desde', 'minuto_hasta'])
      .where('profesional_id', '=', profesionalId)
      .execute(),
    db
      .selectFrom('licencia')
      .select(['desde', 'hasta'])
      .where('profesional_id', '=', profesionalId)
      .where('anulada_en', 'is', null)
      .execute(),
    db
      .selectFrom('consultorio as c')
      .innerJoin('lugar as l', 'l.id', 'c.lugar_id')
      .select(['c.id', 'l.tipo'])
      .execute(),
  ]);
  return {
    horarioCentro,
    disponibilidad,
    licencias: licencias.map((l) => ({ desde: String(l.desde), hasta: String(l.hasta) })),
    lugarExterno: new Map(consultorios.map((c) => [c.id, c.tipo === 'EXTERNO'])),
  };
}

const entra = (franjas: { desde: number; hasta: number }[], desde: number, hasta: number) =>
  franjas.some((f) => f.desde <= desde && hasta <= f.hasta);

/** RN-04 (sin consultar la base): horario del centro, disponibilidad y licencias. */
export function verificarCalendario(ctx: Contexto, c: Candidato): string | null {
  const ini = enCordoba(c.inicio);
  const finLocal = enCordoba(new Date(c.fin.getTime() - 1));
  if (finLocal.fecha !== ini.fecha) return 'El turno no puede pasar la medianoche';
  const desde = ini.minutos;
  const hasta = desde + Math.round((c.fin.getTime() - c.inicio.getTime()) / 60_000);
  // D-047: el horario de la sede rige para los turnos en la sede y los virtuales; no para lugares externos.
  const externo = c.consultorioId ? ctx.lugarExterno.get(c.consultorioId) === true : false;
  if (!externo) {
    const franjas = ctx.horarioCentro
      .filter((f) => f.dia === ini.diaSemana)
      .map((f) => ({ desde: minutosDeHora(f.desde), hasta: minutosDeHora(f.hasta) }));
    if (!entra(franjas, desde, hasta)) return 'Fuera del horario de atención de la sede';
  }
  const disponible = ctx.disponibilidad
    .filter((d) => d.dia_semana === ini.diaSemana)
    .map((d) => ({ desde: d.minuto_desde, hasta: d.minuto_hasta }));
  if (!entra(disponible, desde, hasta)) return 'Fuera de la disponibilidad del profesional';
  if (ctx.licencias.some((l) => l.desde <= ini.fecha && ini.fecha <= l.hasta))
    return 'El profesional tiene una licencia ese día';
  return null;
}

const rango = (inicio: Date, fin: Date) =>
  sql`tstzrange(${inicio.toISOString()}::timestamptz, ${fin.toISOString()}::timestamptz)`;

/** RN-01 a RN-03 contra la base. */
export async function verificarOcupacion(db: Db, c: Candidato): Promise<string | null> {
  const excluir = c.excluir.length ? c.excluir : ['00000000-0000-0000-0000-000000000000'];
  const profesional = await db
    .selectFrom('turno')
    .select('id')
    .where('profesional_id', '=', c.profesionalId)
    .where('estado', 'in', ESTADOS_QUE_OCUPAN)
    .where('id', 'not in', excluir)
    .where(sql<boolean>`tstzrange(inicio, fin) && ${rango(c.inicio, c.fin)}`)
    .executeTakeFirst();
  if (profesional) return 'El profesional ya tiene un turno en ese horario';
  // Fase 2 · D3 (RN-D02, AD-D09): si también trabaja en el DAI, sus acompañamientos ocupan el horario.
  const acompanamiento = await db
    .selectFrom('ocupacion_profesional')
    .select('id')
    .where('profesional_id', '=', c.profesionalId)
    .where('origen', '=', 'ACOMPANAMIENTO')
    .where(sql<boolean>`rango && ${rango(c.inicio, c.fin)}`)
    .executeTakeFirst();
  if (acompanamiento) return 'El profesional tiene un acompañamiento DAI en ese horario';
  if (c.consultorioId) {
    const consultorio = await db
      .selectFrom('turno')
      .select('id')
      .where('consultorio_id', '=', c.consultorioId)
      .where('estado', 'in', ESTADOS_QUE_OCUPAN)
      .where('id', 'not in', excluir)
      .where(sql<boolean>`tstzrange(inicio, fin) && ${rango(c.inicio, c.fin)}`)
      .executeTakeFirst();
    if (consultorio) return 'El consultorio está ocupado en ese horario';
  }
  if (c.pacienteIds.length) {
    const paciente = await db
      .selectFrom('turno_participante as tp')
      .innerJoin('persona as p', 'p.id', 'tp.paciente_id')
      .select(['p.nombre', 'p.apellido'])
      .where('tp.paciente_id', 'in', c.pacienteIds)
      .where('tp.vigente', '=', true)
      .where('tp.turno_id', 'not in', excluir)
      .where(sql<boolean>`tp.rango && ${rango(c.inicio, c.fin)}`)
      .executeTakeFirst();
    if (paciente) return `${paciente.nombre} ${paciente.apellido} ya tiene un turno en ese horario`;
  }
  return null;
}

export async function verificarCandidato(
  db: Db,
  ctx: Contexto,
  c: Candidato,
  ahora = Date.now(),
): Promise<string | null> {
  if (c.inicio.getTime() < ahora - MARGEN_PASADO_MS) return 'Ese horario ya pasó';
  return verificarCalendario(ctx, c) ?? (await verificarOcupacion(db, c));
}

export const conflictoDe = (inicio: Date, motivo: string): ConflictoAgenda => {
  const m = enCordoba(inicio);
  return { fecha: m.fecha, hora: m.hora, motivo };
};

interface ConsultaLibres {
  profesionalId: string;
  fecha: string;
  duracionMinutos: number;
  modalidad: Modalidad;
  consultorioId?: string;
  pacienteIds: string[];
  excluir: string[];
}

/** CU-07 paso 2: horarios libres de un día, con los consultorios libres en cada uno. */
export async function horariosLibres(db: Db, q: ConsultaLibres): Promise<HorarioLibre[]> {
  const ctx = await contextoDeAgenda(db, q.profesionalId);
  const intervalo = await intervaloDeAgenda(db);
  const dia = diaDeLaSemana(q.fecha);
  const inicioDia = instanteCordoba(q.fecha, '00:00');
  const finDia = instanteCordoba(sumarDias(q.fecha, 1), '00:00');
  const excluir = q.excluir.length ? q.excluir : ['00000000-0000-0000-0000-000000000000'];

  let consultorios: { id: string; nombre: string; lugar: string }[] = [];
  if (q.modalidad === 'PRESENCIAL') {
    let qc = db
      .selectFrom('consultorio as c')
      .innerJoin('lugar as l', 'l.id', 'c.lugar_id')
      .select(['c.id', 'c.nombre', 'l.nombre as lugar'])
      .where('c.estado', '=', 'ACTIVO')
      .where('l.activo', '=', true);
    if (q.consultorioId) qc = qc.where('c.id', '=', q.consultorioId);
    consultorios = await qc.orderBy('l.nombre').orderBy('c.nombre').execute();
    if (!consultorios.length) return [];
  }

  // Ocupación del día: profesional, consultorios y pacientes.
  const ocupados = await db
    .selectFrom('turno')
    .select(['inicio', 'fin', 'profesional_id', 'consultorio_id'])
    .where('estado', 'in', ESTADOS_QUE_OCUPAN)
    .where('id', 'not in', excluir)
    .where('inicio', '<', finDia)
    .where('fin', '>', inicioDia)
    .where((eb) =>
      eb.or([
        eb('profesional_id', '=', q.profesionalId),
        ...(consultorios.length
          ? [
              eb(
                'consultorio_id',
                'in',
                consultorios.map((c) => c.id),
              ),
            ]
          : []),
      ]),
    )
    .execute();
  const pacientes = q.pacienteIds.length
    ? await db
        .selectFrom('turno_participante')
        .select(sql<Date>`lower(rango)`.as('inicio'))
        .select(sql<Date>`upper(rango)`.as('fin'))
        .where('paciente_id', 'in', q.pacienteIds)
        .where('vigente', '=', true)
        .where('turno_id', 'not in', excluir)
        .where(sql<boolean>`rango && ${rango(inicioDia, finDia)}`)
        .execute()
    : [];

  // Fase 2 · D3: los acompañamientos DAI del profesional también ocupan (AD-D09).
  const acompanamientos = await db
    .selectFrom('ocupacion_profesional')
    .select(sql<Date>`lower(rango)`.as('inicio'))
    .select(sql<Date>`upper(rango)`.as('fin'))
    .where('profesional_id', '=', q.profesionalId)
    .where('origen', '=', 'ACOMPANAMIENTO')
    .where(sql<boolean>`rango && ${rango(inicioDia, finDia)}`)
    .execute();

  const solapa = (a: { inicio: Date; fin: Date }, ini: Date, fin: Date) =>
    a.inicio < fin && ini < a.fin;
  const ahora = Date.now();
  const franjas = ctx.disponibilidad
    .filter((d) => d.dia_semana === dia)
    .sort((a, b) => a.minuto_desde - b.minuto_desde);
  const libres: HorarioLibre[] = [];
  for (const f of franjas) {
    const primero = Math.ceil(f.minuto_desde / intervalo) * intervalo;
    for (let m = primero; m + q.duracionMinutos <= f.minuto_hasta; m += intervalo) {
      const hora = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const ini = instanteCordoba(q.fecha, hora);
      const fin = new Date(ini.getTime() + q.duracionMinutos * 60_000);
      if (ini.getTime() < ahora) continue;
      if (ocupados.some((t) => t.profesional_id === q.profesionalId && solapa(t, ini, fin)))
        continue;
      if (pacientes.some((t) => solapa(t, ini, fin))) continue;
      if (acompanamientos.some((t) => solapa(t, ini, fin))) continue;
      const base = { ...q, inicio: ini, fin, excluir: q.excluir };
      if (q.modalidad === 'VIRTUAL') {
        if (verificarCalendario(ctx, { ...base, consultorioId: null })) continue;
        libres.push({ hora, consultorios: [] });
        continue;
      }
      const disponibles = consultorios.filter(
        (c) =>
          !ocupados.some((t) => t.consultorio_id === c.id && solapa(t, ini, fin)) &&
          !verificarCalendario(ctx, { ...base, consultorioId: c.id }),
      );
      if (disponibles.length) libres.push({ hora, consultorios: disponibles });
    }
  }
  return libres;
}

/** CU-07, alternativa: ante un conflicto, el horario libre más cercano en los próximos 14 días. */
export async function sugerirHorario(
  db: Db,
  q: Omit<ConsultaLibres, 'fecha'> & { fecha: string; hora: string },
): Promise<{ fecha: string; hora: string; consultorioId: string | null } | null> {
  for (let d = 0; d < 14; d++) {
    const fecha = sumarDias(q.fecha, d);
    const libres = await horariosLibres(db, { ...q, fecha });
    const elegido = d === 0 ? libres.find((l) => l.hora >= q.hora) : libres[0];
    if (elegido)
      return { fecha, hora: elegido.hora, consultorioId: elegido.consultorios[0]?.id ?? null };
  }
  return null;
}
