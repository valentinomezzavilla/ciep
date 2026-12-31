import { RECURSOS } from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { hoyCordoba, sumarDias } from '../../core/time';
import { leerParametro } from '../configuracion/configuracion.service';
import { notificar } from '../notificaciones/notificaciones.service';

/**
 * Fase 2 · D3. Generación de los acompañamientos desde el cronograma (RF-D31, RN-D07) y su cobertura
 * (RN-D02). La función de la base `generar_acompanamientos` hace el trabajo: nunca genera fuera de la
 * asignación ni duplica, y si el titular no puede, la jornada nace sin cobertura con su motivo.
 * La usan las asignaciones (al crear, reemplazar, cerrar y cambiar el cronograma), las licencias del
 * Centro y la tarea diaria. No importa servicios que dependan de este (sin ciclos).
 */

/** Último día que se genera: hoy + el horizonte configurable (RF-D31). */
export async function horizonteHasta(db: Db, hoy = hoyCordoba()): Promise<string> {
  const semanas = Number(await leerParametro(db, 'dai_horizonte_semanas', 4)) || 4;
  return sumarDias(hoy, semanas * 7 - 1);
}

/** Genera las jornadas de la asignación desde `desde` hasta el horizonte. Devuelve cuántas creó. */
export async function generarDesde(db: Db, asignacionId: string, desde: string): Promise<number> {
  const hasta = await horizonteHasta(db);
  if (desde > hasta) return 0;
  const r = await sql<{ n: number }>`SELECT generar_acompanamientos(
    ${asignacionId}::uuid, ${desde}::date, ${hasta}::date) AS n`.execute(db);
  return Number(r.rows[0]?.n ?? 0);
}

/**
 * Cancela, con motivo, lo programado desde una fecha (reemplazo, cierre o cambio de cronograma). Lo ya
 * registrado queda como está (RN-D11: nada se borra).
 */
export async function cancelarProgramadosDesde(
  db: Db,
  asignacionId: string,
  desde: string,
  motivo: string,
  usuarioId: string | null,
): Promise<number> {
  const r = await db
    .updateTable('acompanamiento')
    .set({
      estado: 'CANCELADO',
      motivo_cancelacion: motivo,
      cancelado_por: usuarioId,
      cancelado_en: sql<Date>`now()`,
    })
    .where('asignacion_id', '=', asignacionId)
    .where('estado', '=', 'PROGRAMADO')
    .where(sql<boolean>`fecha >= ${desde}::date`)
    .executeTakeFirst();
  return Number(r.numUpdatedRows);
}

/**
 * Motivo por el que el titular no puede cubrir la jornada `a` (o null): licencia, turno del Centro u
 * otro acompañamiento. La propia jornada no cuenta (se excluye su fila de ocupación).
 */
export const motivoTitularSql = sql<string | null>`CASE
  WHEN EXISTS (SELECT 1 FROM licencia l
    WHERE l.profesional_id = a.profesional_id AND l.anulada_en IS NULL
      AND a.fecha BETWEEN l.desde AND l.hasta) THEN 'LICENCIA'
  WHEN EXISTS (SELECT 1 FROM ocupacion_profesional o
    WHERE o.profesional_id = a.profesional_id AND o.origen = 'TURNO'
      AND o.rango && tstzrange(a.inicio, a.fin)) THEN 'CONFLICTO_TURNO'
  WHEN EXISTS (SELECT 1 FROM ocupacion_profesional o
    WHERE o.profesional_id = a.profesional_id AND o.origen = 'ACOMPANAMIENTO'
      AND o.origen_id <> a.id AND o.rango && tstzrange(a.inicio, a.fin)) THEN 'CONFLICTO_ACOMPANAMIENTO'
END`;

/** Usuarios de los Líderes de los equipos vigentes del profesional (a quienes se avisa, D-045). */
export async function lideresDe(db: Db, profesionalId: string): Promise<string[]> {
  const filas = await db
    .selectFrom('integrante_equipo as yo')
    .innerJoin('equipo as e', 'e.id', 'yo.equipo_id')
    .innerJoin('integrante_equipo as l', 'l.equipo_id', 'yo.equipo_id')
    .innerJoin('profesional as pl', 'pl.persona_id', 'l.profesional_id')
    .select('pl.usuario_id')
    .distinct()
    .where('yo.profesional_id', '=', profesionalId)
    .where('yo.hasta', 'is', null)
    .where('e.estado', '=', 'ACTIVO')
    .where('l.es_lider', '=', true)
    .where('l.hasta', 'is', null)
    .where('pl.estado', '=', 'ACTIVO')
    .where('l.profesional_id', '<>', profesionalId)
    .execute();
  return filas.map((f) => f.usuario_id).filter((u): u is string => !!u);
}

/** Aviso a los Líderes, sin datos del paciente (A3/A4). */
async function avisarSinCobertura(db: Db, profesionalId: string, cantidad: number, clave: string) {
  if (!cantidad) return;
  await notificar(db, {
    usuarioIds: await lideresDe(db, profesionalId),
    tipo: 'DAI_SIN_COBERTURA',
    titulo:
      cantidad === 1
        ? 'Un acompañamiento quedó sin cobertura'
        : `${cantidad} acompañamientos quedaron sin cobertura`,
    cuerpo: 'Asigná un suplente desde la agenda del portal DAI.',
    enlace: '/dai/agenda?vista=sin-cobertura',
    recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
    recursoId: profesionalId,
    clave,
  });
}

/**
 * Plan §6.3: al cargar una licencia, las jornadas futuras de esos días quedan sin cobertura. Si el
 * profesional era suplente, se lo quita (y la jornada vuelve al titular si puede). Avisa a los Líderes.
 */
export async function alRegistrarLicencia(
  trx: Db,
  profesionalId: string,
  licenciaId: string,
  desde: string,
  hasta: string,
): Promise<number> {
  const enRango = sql<boolean>`a.fecha BETWEEN ${desde}::date AND ${hasta}::date
    AND a.estado = 'PROGRAMADO' AND a.inicio > now()`;
  const comoSuplente = await sql`UPDATE acompanamiento a
    SET suplente_id = NULL, suplente_por = NULL, suplente_en = NULL,
        sin_cobertura_motivo = ${motivoTitularSql}
    WHERE a.suplente_id = ${profesionalId} AND ${enRango}`.execute(trx);
  const comoTitular = await sql`UPDATE acompanamiento a SET sin_cobertura_motivo = 'LICENCIA'
    WHERE a.profesional_id = ${profesionalId} AND a.suplente_id IS NULL
      AND a.sin_cobertura_motivo IS DISTINCT FROM 'LICENCIA' AND ${enRango}`.execute(trx);
  const total =
    Number(comoSuplente.numAffectedRows ?? 0) + Number(comoTitular.numAffectedRows ?? 0);
  if (Number(comoTitular.numAffectedRows ?? 0))
    await avisarSinCobertura(
      trx,
      profesionalId,
      Number(comoTitular.numAffectedRows),
      `dai-licencia:${licenciaId}`,
    );
  return total;
}

/**
 * Vuelve a mirar las jornadas futuras sin cobertura y sin suplente: si el titular ya puede (se anuló la
 * licencia, se canceló el turno), la jornada vuelve a estar cubierta. Una por una, para que cada una vea
 * la ocupación que dejó la anterior.
 */
export async function reevaluarCobertura(db: Db, profesionalId?: string): Promise<number> {
  let q = db
    .selectFrom('acompanamiento')
    .select('id')
    .where('estado', '=', 'PROGRAMADO')
    .where('sin_cobertura_motivo', 'is not', null)
    .where('suplente_id', 'is', null)
    .where(sql<boolean>`inicio > now()`)
    .orderBy('inicio');
  if (profesionalId) q = q.where('profesional_id', '=', profesionalId);
  let cubiertas = 0;
  for (const { id } of await q.execute()) {
    try {
      const r = await sql<{ motivo: string | null }>`UPDATE acompanamiento a
        SET sin_cobertura_motivo = ${motivoTitularSql}
        WHERE a.id = ${id} RETURNING a.sin_cobertura_motivo AS motivo`.execute(db);
      if (r.rows[0] && r.rows[0].motivo === null) cubiertas++;
    } catch (err) {
      // Otra operación ocupó el horario entre la consulta y el cambio: la jornada sigue sin cobertura.
      if ((err as { code?: string }).code !== '23P01') throw err;
    }
  }
  return cubiertas;
}

/**
 * Plan §4.3: una jornada que terminó sin cubrir (sin cobertura y sin suplente) se registra sola como
 * "DAI ausente con aviso".
 */
export async function registrarSinCubrirTerminadas(db: Db): Promise<number> {
  const r = await db
    .updateTable('acompanamiento')
    .set({
      estado: 'REGISTRADO',
      resultado: 'DAI_AUSENTE_CON_AVISO',
      registro_automatico: true,
      registrado_en: sql<Date>`now()`,
    })
    .where('estado', '=', 'PROGRAMADO')
    .where('sin_cobertura_motivo', 'is not', null)
    .where('suplente_id', 'is', null)
    .where(sql<boolean>`fin < now()`)
    .executeTakeFirst();
  return Number(r.numUpdatedRows);
}

/** RF-D31: la tarea diaria extiende el horizonte de cada asignación vigente. */
export async function extenderHorizonte(db: Db, hoy = hoyCordoba()) {
  const asignaciones = await db
    .selectFrom('asignacion_dai')
    .select('id')
    .where('estado', '=', 'ACTIVA')
    .execute();
  let generados = 0;
  let fallidas = 0;
  for (const { id } of asignaciones) {
    try {
      generados += await db.transaction().execute((trx) => generarDesde(trx, id, hoy));
    } catch (err) {
      // Una carrera con la agenda no frena al resto; mañana se vuelve a intentar.
      if ((err as { code?: string }).code !== '23P01') throw err;
      fallidas++;
    }
  }
  return { generados, fallidas };
}
