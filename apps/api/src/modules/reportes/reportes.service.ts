import {
  diaDeLaSemana,
  instanteCordoba,
  minutosDeHora,
  MOVIMIENTOS,
  porcentaje,
  sumarDias,
  diasEntre,
  type CifrasAsistencia,
  type CifrasOcupacion,
  type FilaAsistencia,
  type FilaMovimiento,
  type FilaOcupacion,
  type Movimiento,
  type ReporteAsistencia,
  type ReporteAsistenciaQuery,
  type ReporteMovimientos,
  type ReporteMovimientosQuery,
  type ReporteOcupacion,
  type ReporteOcupacionQuery,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { horarioDelCentro } from '../configuracion/configuracion.service';
import { subordinadosCon } from '../equipos/equipos.service';
import { profesionalesDelAlcance } from '../profesionales/profesionales.service';

/**
 * Alcance de los reportes (D-051): `null` = todo el centro; un arreglo = solo los turnos y pacientes de
 * esos profesionales (alcance "propio": el suyo, los de los equipos que lidera y los de quienes le
 * reportan con "ver agenda", como en la agenda). Sin profesionales, el arreglo vacío deja todo en cero.
 */
export type AlcanceReporte = string[] | null;

export async function profesionalesDelReporte(db: Db, usuarioId: string): Promise<string[]> {
  const { propio, equipo } = await profesionalesDelAlcance(db, usuarioId);
  const supervisados = (await subordinadosCon(db, usuarioId, 'VER_AGENDA')).map(
    (s) => s.profesionalId,
  );
  return [...new Set([...(propio ? [propio] : []), ...equipo, ...supervisados])];
}

/** Desde las 00:00 del primer día hasta las 00:00 del día siguiente al último, en Córdoba. */
function rango(desde: string, hasta: string) {
  return {
    inicio: instanteCordoba(desde, '00:00'),
    fin: instanteCordoba(sumarDias(hasta, 1), '00:00'),
  };
}

const nombreDe = (apellido: string, nombre: string) => `${apellido}, ${nombre}`;
const porNombre = <T extends { nombre: string }>(a: T, b: T) =>
  a.nombre.localeCompare(b.nombre, 'es');

// ---------------------------------------------------------------- RF-71 · asistencia

const cifrasAsistenciaVacias = (): CifrasAsistencia => ({
  turnos: 0,
  presentes: 0,
  ausentesConAviso: 0,
  ausentesSinAviso: 0,
  canceladosCentro: 0,
  sinRegistrar: 0,
  porcentaje: null,
});

function sumarAsistencia(c: CifrasAsistencia, asistencia: string | null) {
  c.turnos++;
  if (asistencia === 'PRESENTE') c.presentes++;
  else if (asistencia === 'AUSENTE_CON_AVISO') c.ausentesConAviso++;
  else if (asistencia === 'AUSENTE_SIN_AVISO') c.ausentesSinAviso++;
  else if (asistencia === 'CANCELADO_CENTRO') c.canceladosCentro++;
  else c.sinRegistrar++;
}

function cerrarAsistencia(c: CifrasAsistencia) {
  // RN-09: la cancelación del centro no es una falta y no entra en el porcentaje.
  c.porcentaje = porcentaje(c.presentes, c.presentes + c.ausentesConAviso + c.ausentesSinAviso);
}

/**
 * RF-71: una fila por participación de un paciente en un turno del período. Cuenta los turnos con
 * resultado y los pasados que quedaron sin registrar; no cuenta los futuros, los reprogramados (cuenta
 * el turno nuevo) ni a los participantes quitados. El profesional es quien atendió o, si no, el del turno.
 */
export async function reporteAsistencia(
  db: Db,
  q: ReporteAsistenciaQuery,
  alcance: AlcanceReporte,
): Promise<ReporteAsistencia> {
  const { inicio, fin } = rango(q.desde, q.hasta);
  const filas = await db
    .selectFrom('turno_participante as tp')
    .innerJoin('turno as t', 't.id', 'tp.turno_id')
    .innerJoin('persona as pac', 'pac.id', 'tp.paciente_id')
    .innerJoin('persona as pro', (j) =>
      j.on(
        sql<string>`coalesce(t.profesional_atendio_id, t.profesional_id)`,
        '=',
        sql.ref('pro.id'),
      ),
    )
    .select([
      'tp.paciente_id',
      'tp.asistencia',
      'pac.nombre as pac_nombre',
      'pac.apellido as pac_apellido',
      'pro.id as pro_id',
      'pro.nombre as pro_nombre',
      'pro.apellido as pro_apellido',
    ])
    .where('tp.estado', '=', 'ACTIVO')
    .where('t.inicio', '>=', inicio)
    .where('t.inicio', '<', fin)
    .where('t.estado', '!=', 'REPROGRAMADO')
    .where((eb) =>
      eb.or([
        eb('tp.asistencia', 'is not', null),
        eb.and([eb('t.estado', '!=', 'CANCELADO'), eb('t.fin', '<', sql<Date>`now()`)]),
      ]),
    )
    .$if(alcance !== null, (qb) =>
      qb.where(
        sql<string>`coalesce(t.profesional_atendio_id, t.profesional_id)`,
        'in',
        alcance!.length ? alcance! : ['00000000-0000-0000-0000-000000000000'],
      ),
    )
    .$if(!!q.profesionalId, (qb) =>
      qb.where(
        sql<string>`coalesce(t.profesional_atendio_id, t.profesional_id)`,
        '=',
        q.profesionalId!,
      ),
    )
    .$if(!!q.pacienteId, (qb) => qb.where('tp.paciente_id', '=', q.pacienteId!))
    .execute();

  const grupos = new Map<string, FilaAsistencia>();
  const total = cifrasAsistenciaVacias();
  for (const f of filas) {
    const [id, nombre] =
      q.agrupar === 'paciente'
        ? [f.paciente_id, nombreDe(f.pac_apellido, f.pac_nombre)]
        : [f.pro_id, nombreDe(f.pro_apellido, f.pro_nombre)];
    let g = grupos.get(id);
    if (!g) grupos.set(id, (g = { id, nombre, ...cifrasAsistenciaVacias() }));
    sumarAsistencia(g, f.asistencia);
    sumarAsistencia(total, f.asistencia);
  }
  const lista = [...grupos.values()].sort(porNombre);
  lista.forEach(cerrarAsistencia);
  cerrarAsistencia(total);
  return { desde: q.desde, hasta: q.hasta, agrupar: q.agrupar, filas: lista, total };
}

// ---------------------------------------------------------------- RF-72 · ocupación

/** Cada día del período con su día de la semana (1 = lunes). */
function diasDelPeriodo(desde: string, hasta: string) {
  const n = diasEntre(desde, hasta);
  return Array.from({ length: n + 1 }, (_, i) => {
    const fecha = sumarDias(desde, i);
    return { fecha, dia: diaDeLaSemana(fecha) };
  });
}

function cerrarOcupacion(c: CifrasOcupacion) {
  c.porcentaje = porcentaje(c.minutosAgendados, c.minutosDisponibles);
}

/**
 * RF-72: minutos de turnos activos (programados, en curso, finalizados y ausentes: el horario estuvo
 * ocupado) contra lo disponible. Por profesional: su disponibilidad semanal menos los días de licencia.
 * Por consultorio: el horario de la sede (los lugares externos no tienen base y quedan sin porcentaje);
 * un turno grupal ocupa el consultorio una vez.
 */
export async function reporteOcupacion(
  db: Db,
  q: ReporteOcupacionQuery,
  alcance: AlcanceReporte,
): Promise<ReporteOcupacion> {
  const { inicio, fin } = rango(q.desde, q.hasta);
  const dias = diasDelPeriodo(q.desde, q.hasta);
  const turnos = await db
    .selectFrom('turno as t')
    .select(['t.id', 't.profesional_id', 't.consultorio_id', 't.inicio', 't.fin'])
    .where('t.inicio', '>=', inicio)
    .where('t.inicio', '<', fin)
    .where('t.estado', 'in', ['PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION', 'FINALIZADO', 'AUSENTE'])
    .$if(alcance !== null, (qb) =>
      qb.where(
        't.profesional_id',
        'in',
        alcance!.length ? alcance! : ['00000000-0000-0000-0000-000000000000'],
      ),
    )
    .execute();
  const duracion = (t: { inicio: Date; fin: Date }) =>
    Math.round((t.fin.getTime() - t.inicio.getTime()) / 60_000);

  const grupos = new Map<string, FilaOcupacion>();
  const fila = (id: string, nombre: string, minutosDisponibles: number | null) => {
    let g = grupos.get(id);
    if (!g)
      grupos.set(
        id,
        (g = { id, nombre, turnos: 0, minutosAgendados: 0, minutosDisponibles, porcentaje: null }),
      );
    return g;
  };

  if (q.agrupar === 'profesional') {
    const profesionales = await db
      .selectFrom('profesional as p')
      .innerJoin('persona as pe', 'pe.id', 'p.persona_id')
      .select(['p.persona_id as id', 'pe.nombre', 'pe.apellido', 'p.estado', 'p.tipo'])
      .$if(alcance !== null, (qb) =>
        qb.where(
          'p.persona_id',
          'in',
          alcance!.length ? alcance! : ['00000000-0000-0000-0000-000000000000'],
        ),
      )
      .execute();
    const ids = profesionales.map((p) => p.id);
    const [franjas, licencias] = ids.length
      ? await Promise.all([
          db.selectFrom('disponibilidad').selectAll().where('profesional_id', 'in', ids).execute(),
          // Las licencias son por días completos (fechas "AAAA-MM-DD", inclusive).
          db
            .selectFrom('licencia')
            .select(['profesional_id', 'desde', 'hasta'])
            .where('profesional_id', 'in', ids)
            .where('anulada_en', 'is', null)
            .where('desde', '<=', sql<Date>`${q.hasta}::date`)
            .where('hasta', '>=', sql<Date>`${q.desde}::date`)
            .execute(),
        ])
      : [[], []];
    const conTurnos = new Set(turnos.map((t) => t.profesional_id));
    for (const p of profesionales) {
      const propias = franjas.filter((f) => f.profesional_id === p.id);
      const deLicencia = (fecha: string) =>
        licencias.some(
          (l) => l.profesional_id === p.id && String(l.desde) <= fecha && fecha <= String(l.hasta),
        );
      let disponibles = 0;
      for (const d of dias) {
        if (deLicencia(d.fecha)) continue;
        for (const f of propias.filter((x) => x.dia_semana === d.dia))
          disponibles += f.minuto_hasta - f.minuto_desde;
      }
      // Profesionales inactivos o DAI solo aparecen si tuvieron turnos en el período.
      if (!conTurnos.has(p.id) && (p.estado !== 'ACTIVO' || !propias.length)) continue;
      fila(p.id, nombreDe(p.apellido, p.nombre), propias.length ? disponibles : null);
    }
    for (const t of turnos) {
      const g = grupos.get(t.profesional_id);
      if (!g) continue;
      g.turnos++;
      g.minutosAgendados += duracion(t);
    }
  } else {
    const consultorios = await db
      .selectFrom('consultorio as c')
      .innerJoin('lugar as l', 'l.id', 'c.lugar_id')
      .select(['c.id', 'c.nombre', 'c.estado', 'l.nombre as lugar', 'l.tipo'])
      .execute();
    const horario = await horarioDelCentro(db);
    let minutosSede = 0;
    for (const d of dias)
      for (const f of horario.filter((x) => x.dia === d.dia))
        minutosSede += minutosDeHora(f.hasta) - minutosDeHora(f.desde);
    const conTurnos = new Set(turnos.map((t) => t.consultorio_id).filter(Boolean));
    for (const c of consultorios) {
      if (c.estado !== 'ACTIVO' && !conTurnos.has(c.id)) continue;
      fila(c.id, `${c.nombre} (${c.lugar})`, c.tipo === 'SEDE' ? minutosSede : null);
    }
    for (const t of turnos) {
      if (!t.consultorio_id) continue;
      const g = grupos.get(t.consultorio_id);
      if (!g) continue;
      g.turnos++;
      g.minutosAgendados += duracion(t);
    }
  }

  const lista = [...grupos.values()].sort(porNombre);
  lista.forEach(cerrarOcupacion);
  const total: CifrasOcupacion = {
    turnos: lista.reduce((s, f) => s + f.turnos, 0),
    minutosAgendados: lista.reduce((s, f) => s + f.minutosAgendados, 0),
    minutosDisponibles: lista.some((f) => f.minutosDisponibles !== null)
      ? lista.reduce((s, f) => s + (f.minutosDisponibles ?? 0), 0)
      : null,
    porcentaje: null,
  };
  // El total compara solo lo que tiene base: los minutos sin disponibilidad no inflan el porcentaje.
  total.porcentaje = porcentaje(
    lista.filter((f) => f.minutosDisponibles !== null).reduce((s, f) => s + f.minutosAgendados, 0),
    total.minutosDisponibles,
  );
  return { desde: q.desde, hasta: q.hasta, agrupar: q.agrupar, filas: lista, total };
}

// ---------------------------------------------------------------- RF-73 · movimientos

/**
 * RF-73: ingresos, altas, bajas y derivaciones del período según los cambios de estado de las
 * admisiones. Una baja es "por abandono" si se hizo desde una alerta (RF-56: misma transacción, mismo
 * instante). Sin motivos: pueden tener datos sensibles. Con alcance "propio", los pacientes que alguna
 * vez estuvieron asignados a esos profesionales.
 */
export async function reporteMovimientos(
  db: Db,
  q: ReporteMovimientosQuery,
  alcance: AlcanceReporte,
): Promise<ReporteMovimientos> {
  const { inicio, fin } = rango(q.desde, q.hasta);
  const filas = await db
    .selectFrom('cambio_estado_admision as c')
    .innerJoin('admision as a', 'a.id', 'c.admision_id')
    .innerJoin('persona as pe', 'pe.id', 'a.paciente_id')
    .select((eb) => [
      'c.fecha',
      'c.estado',
      'a.paciente_id',
      'pe.nombre',
      'pe.apellido',
      eb
        .exists(
          eb
            .selectFrom('alerta as al')
            .select('al.id')
            .whereRef('al.paciente_id', '=', 'a.paciente_id')
            .whereRef('al.cerrada_en', '=', 'c.fecha')
            .where('al.cierre', '=', 'BAJA_POR_ABANDONO'),
        )
        .as('abandono'),
    ])
    .where('c.estado', 'in', ['INGRESO', 'ALTA', 'BAJA', 'DERIVACION'])
    .where('c.fecha', '>=', inicio)
    .where('c.fecha', '<', fin)
    .$if(alcance !== null, (qb) =>
      qb.where((eb) =>
        eb.exists(
          eb
            .selectFrom('asignacion_paciente as s')
            .select('s.id')
            .whereRef('s.paciente_id', '=', 'a.paciente_id')
            .where(
              's.profesional_id',
              'in',
              alcance!.length ? alcance! : ['00000000-0000-0000-0000-000000000000'],
            ),
        ),
      ),
    )
    .orderBy('c.fecha')
    .execute();

  const totales = Object.fromEntries(MOVIMIENTOS.map((m) => [m, 0])) as Record<Movimiento, number>;
  const lista: FilaMovimiento[] = filas.map((f) => {
    const movimiento = (f.estado === 'BAJA' && f.abandono ? 'ABANDONO' : f.estado) as Movimiento;
    totales[movimiento]++;
    return {
      fecha: f.fecha.toISOString(),
      pacienteId: f.paciente_id,
      paciente: nombreDe(f.apellido, f.nombre),
      movimiento,
    };
  });
  return { desde: q.desde, hasta: q.hasta, totales, filas: lista };
}
