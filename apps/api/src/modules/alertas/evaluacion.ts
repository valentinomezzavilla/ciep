import type { TipoReglaAlerta } from '@ciep/shared';
import { sql } from 'kysely';
import { auditar } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { diasEntre, enCordoba, hoyCordoba } from '../../core/time';
import { leerParametro } from '../configuracion/configuracion.service';
import { notificar, usuariosConPermiso } from '../notificaciones/notificaciones.service';
import { responsablesDelPaciente } from '../pacientes/alcance';

/** Un registro de asistencia del paciente (por turno), del más nuevo al más viejo. */
export interface RegistroAsistencia {
  turnoId: string;
  inicio: Date;
  profesionalId: string;
  asistencia: string;
  asistenciaEn: Date | null;
}

export interface Licencia {
  profesionalId: string;
  desde: string;
  hasta: string;
}

const enLicencia = (r: RegistroAsistencia, licencias: Licencia[]) => {
  const fecha = enCordoba(r.inicio).fecha;
  return licencias.some(
    (l) => l.profesionalId === r.profesionalId && l.desde <= fecha && fecha <= l.hasta,
  );
};

/**
 * RN-13: faltas consecutivas desde la última asistencia. Las cancelaciones del centro y las ausencias en
 * días de licencia del profesional no suman ni cortan la racha; las ausencias con aviso suman según la regla.
 */
export function rachaDeFaltas(
  registros: RegistroAsistencia[],
  licencias: Licencia[],
  cuentaConAviso: boolean,
): number {
  let racha = 0;
  for (const r of registros) {
    if (r.asistencia === 'PRESENTE') break;
    if (r.asistencia === 'CANCELADO_CENTRO' || enLicencia(r, licencias)) continue;
    if (r.asistencia === 'AUSENTE_CON_AVISO' && !cuentaConAviso) continue;
    racha++;
  }
  return racha;
}

/** Fecha (Córdoba) de la última sesión con el paciente presente. */
export const ultimaAsistencia = (registros: RegistroAsistencia[]): string | null => {
  const r = registros.find((x) => x.asistencia === 'PRESENTE');
  return r ? enCordoba(r.inicio).fecha : null;
};

/** Días sin asistir, contados desde la última asistencia o, si no hubo, desde el ingreso. */
export function diasSinAsistir(
  registros: RegistroAsistencia[],
  ingreso: string | null,
  hoy: string,
): number | null {
  const ultima = ultimaAsistencia(registros);
  const desde = ultima && (!ingreso || ultima > ingreso) ? ultima : ingreso;
  return desde ? Math.max(0, diasEntre(desde, hoy)) : null;
}

export interface ReglaEvaluable {
  id: string;
  nombre: string;
  tipo: TipoReglaAlerta;
  umbral: number;
  cuenta_ausencias_con_aviso: boolean;
}

export function valorDeRegla(
  regla: ReglaEvaluable,
  registros: RegistroAsistencia[],
  licencias: Licencia[],
  ingreso: string | null,
  hoy: string,
): number | null {
  return regla.tipo === 'FALTAS_CONSECUTIVAS'
    ? rachaDeFaltas(registros, licencias, regla.cuenta_ausencias_con_aviso)
    : diasSinAsistir(registros, ingreso, hoy);
}

/** Registros de asistencia ya ocurridos (una cancelación futura del paciente todavía no es falta). */
export async function registrosDeAsistencia(
  db: Db,
  pacienteId: string,
  limite = 200,
): Promise<RegistroAsistencia[]> {
  const filas = await db
    .selectFrom('turno_participante as tp')
    .innerJoin('turno as t', 't.id', 'tp.turno_id')
    .select(['t.id', 't.inicio', 't.profesional_id', 'tp.asistencia', 'tp.asistencia_en'])
    .where('tp.paciente_id', '=', pacienteId)
    .where('tp.asistencia', 'is not', null)
    .where('t.estado', '!=', 'REPROGRAMADO')
    .where('t.inicio', '<=', sql<Date>`now()`)
    .orderBy('t.inicio', 'desc')
    .limit(limite)
    .execute();
  return filas.map((f) => ({
    turnoId: f.id,
    inicio: f.inicio,
    profesionalId: f.profesional_id,
    asistencia: f.asistencia!,
    asistenciaEn: f.asistencia_en,
  }));
}

export async function licenciasDe(db: Db, profesionales: string[]): Promise<Licencia[]> {
  if (!profesionales.length) return [];
  const filas = await db
    .selectFrom('licencia')
    .select(['profesional_id', 'desde', 'hasta'])
    .where('profesional_id', 'in', [...new Set(profesionales)])
    .where('anulada_en', 'is', null)
    .execute();
  return filas.map((l) => ({
    profesionalId: l.profesional_id,
    desde: String(l.desde),
    hasta: String(l.hasta),
  }));
}

/** Fecha (Córdoba) del ingreso de la admisión en curso; `undefined` si el paciente no está en tratamiento. */
async function ingresoEnCurso(db: Db, pacienteId: string): Promise<string | null | undefined> {
  const fila = await db
    .selectFrom('admision as a')
    .innerJoin('paciente as p', 'p.persona_id', 'a.paciente_id')
    .leftJoin('cambio_estado_admision as c', (j) =>
      j.onRef('c.admision_id', '=', 'a.id').on('c.estado', '=', 'INGRESO'),
    )
    .select(sql<Date | null>`max(c.fecha)`.as('ingreso'))
    .where('a.paciente_id', '=', pacienteId)
    .where('a.estado', '=', 'INGRESO')
    .where('p.archivado_en', 'is', null)
    .groupBy('a.id')
    .executeTakeFirst();
  if (!fila) return undefined;
  return fila.ingreso ? enCordoba(fila.ingreso).fecha : null;
}

const UNIDAD: Record<TipoReglaAlerta, [string, string]> = {
  FALTAS_CONSECUTIVAS: ['falta seguida', 'faltas seguidas'],
  DIAS_SIN_ASISTIR: ['día sin asistir', 'días sin asistir'],
};
export const describirValor = (tipo: TipoReglaAlerta, valor: number) =>
  `${valor} ${UNIDAD[tipo][valor === 1 ? 0 : 1]}`;

export type OrigenEvaluacion = 'asistencia' | 'diaria' | 'regla';

/**
 * RN-13 / RN-14 / RF-53 / RF-54 / RF-56. Evalúa las reglas activas para un paciente dentro de la transacción
 * del hecho que la dispara: abre las alertas que corresponden (una por regla mientras siga abierta; lo
 * garantiza un índice único), las audita y avisa en la app a sus profesionales y Líderes; cierra las que el
 * paciente resolvió volviendo a asistir. Si el paciente ya no está en tratamiento, sus alertas se cierran
 * sin efecto.
 */
export async function evaluarPaciente(
  trx: Db,
  pacienteId: string,
  origen: OrigenEvaluacion,
  hoy = hoyCordoba(),
): Promise<{ abiertas: number; cerradas: number }> {
  let abiertas = 0;
  let cerradas = 0;
  const cerrar = async (id: string, cierre: string, motivo: string | null, reglaId: string) => {
    const r = await trx
      .updateTable('alerta')
      .set({ estado: 'CERRADA', cierre, motivo_cierre: motivo, cerrada_en: sql<Date>`now()` })
      .where('id', '=', id)
      .where('estado', '=', 'ABIERTA')
      .executeTakeFirst();
    if (!r.numUpdatedRows) return;
    cerradas++;
    await auditar(trx, {
      accion: 'ALERTA_CERRADA',
      actor: { usuarioId: null },
      recurso: 'alertas',
      recursoId: id,
      pacienteId,
      detalle: { cierre, reglaId, origen },
    });
  };

  const abiertasAntes = await trx
    .selectFrom('alerta as a')
    .innerJoin('regla_alerta as r', 'r.id', 'a.regla_id')
    .select([
      'a.id',
      'a.abierta_en',
      'r.id as regla_id',
      'r.nombre',
      'r.tipo',
      'r.umbral',
      'r.cuenta_ausencias_con_aviso',
    ])
    .where('a.paciente_id', '=', pacienteId)
    .where('a.estado', '=', 'ABIERTA')
    .execute();

  const ingreso = await ingresoEnCurso(trx, pacienteId);
  if (ingreso === undefined) {
    for (const a of abiertasAntes)
      await cerrar(a.id, 'SIN_EFECTO', 'El paciente ya no está en tratamiento', a.regla_id);
    return { abiertas, cerradas };
  }

  const registros = await registrosDeAsistencia(trx, pacienteId);
  const licencias = await licenciasDe(
    trx,
    registros.map((r) => r.profesionalId),
  );

  // Cierre automático: el paciente volvió a asistir después de abrirse la alerta y ya no cumple la regla.
  for (const a of abiertasAntes) {
    const regla = { ...a, id: a.regla_id, tipo: a.tipo as TipoReglaAlerta };
    const valor = valorDeRegla(regla, registros, licencias, ingreso, hoy);
    const volvio = registros.some(
      (r) => r.asistencia === 'PRESENTE' && r.asistenciaEn && r.asistenciaEn > a.abierta_en,
    );
    if (volvio && (valor === null || valor < a.umbral))
      await cerrar(a.id, 'RETOMO_ASISTENCIA', null, a.regla_id);
  }

  const reglas = (await trx
    .selectFrom('regla_alerta')
    .select(['id', 'nombre', 'tipo', 'umbral', 'cuenta_ausencias_con_aviso'])
    .where('activa', '=', true)
    .execute()) as ReglaEvaluable[];
  let avisar: boolean | null = null;
  for (const regla of reglas) {
    const valor = valorDeRegla(regla, registros, licencias, ingreso, hoy);
    if (valor === null || valor < regla.umbral) continue;
    const nueva = await trx
      .insertInto('alerta')
      .values({ paciente_id: pacienteId, regla_id: regla.id, valor: Math.min(valor, 32_767) })
      .onConflict((oc) =>
        oc.columns(['paciente_id', 'regla_id']).where('estado', '=', 'ABIERTA').doNothing(),
      )
      .returning('id')
      .executeTakeFirst();
    if (!nueva) continue; // RN-14: ya había una abierta para esta regla.
    abiertas++;
    await auditar(trx, {
      accion: 'ALERTA_ABIERTA',
      actor: { usuarioId: null },
      recurso: 'alertas',
      recursoId: nueva.id,
      pacienteId,
      detalle: { reglaId: regla.id, valor, origen },
    });
    avisar ??= (await leerParametro(trx, 'alertas_notificar', true)) as boolean;
    if (!avisar) continue;
    const { profesionales, lideres } = await responsablesDelPaciente(trx, pacienteId);
    await notificar(trx, {
      usuarioIds: await usuariosConPermiso(trx, 'alertas', 'ver', [...profesionales, ...lideres]),
      tipo: 'ALERTA_ABIERTA',
      titulo: 'Nueva alerta de asistencia',
      cuerpo: `${regla.nombre}: ${describirValor(regla.tipo, valor)}.`,
      enlace: `/centro/alertas/${nueva.id}`,
      pacienteId,
      recurso: 'alerta',
      recursoId: nueva.id,
      clave: `alerta:${nueva.id}`,
    });
  }
  return { abiertas, cerradas };
}

/** Evalúa a todos los pacientes en tratamiento y a los que tienen alertas abiertas, uno por transacción. */
export async function evaluarTodos(
  db: Db,
  origen: OrigenEvaluacion,
  hoy = hoyCordoba(),
): Promise<{ pacientes: number; abiertas: number; cerradas: number }> {
  const filas = await db
    .selectFrom('admision')
    .select('paciente_id')
    .where('estado', '=', 'INGRESO')
    .union(db.selectFrom('alerta').select('paciente_id').where('estado', '=', 'ABIERTA'))
    .execute();
  let abiertas = 0;
  let cerradas = 0;
  for (const { paciente_id } of filas) {
    const r = await db
      .transaction()
      .execute((trx) => evaluarPaciente(trx, paciente_id, origen, hoy));
    abiertas += r.abiertas;
    cerradas += r.cerradas;
  }
  return { pacientes: filas.length, abiertas, cerradas };
}

/**
 * RN-13: evaluación diaria. Corre una vez por día (Córdoba) aunque haya varias instancias de la API; si una
 * corrida quedó a medias más de una hora, la siguiente la retoma. Devuelve `null` si ya se hizo.
 */
export async function evaluacionDiaria(db: Db, hoy = hoyCordoba()) {
  const turno = await db
    .insertInto('tarea_diaria')
    .values({ tarea: 'evaluar_alertas', fecha: hoy })
    .onConflict((oc) =>
      oc
        .columns(['tarea', 'fecha'])
        .doUpdateSet({ iniciada_en: sql<Date>`now()` })
        .where('tarea_diaria.terminada_en', 'is', null)
        .where(sql<boolean>`tarea_diaria.iniciada_en < now() - interval '1 hour'`),
    )
    .returning('tarea')
    .executeTakeFirst();
  if (!turno) return null;
  const r = await evaluarTodos(db, 'diaria', hoy);
  await db
    .updateTable('tarea_diaria')
    .set({ terminada_en: sql<Date>`now()` })
    .where('tarea', '=', 'evaluar_alertas')
    .where(sql<boolean>`fecha = ${hoy}::date`)
    .execute();
  return r;
}
