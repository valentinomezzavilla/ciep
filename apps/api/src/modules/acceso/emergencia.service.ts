import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp } from '../../core/http/errores';

const MINUTOS_POR_DEFECTO = 120;
export const LARGO_MIN_MOTIVO = 10;

/** Duración configurable (`configuracion.acceso_emergencia_minutos`, D-011); si falta o es inválida, 2 horas. */
async function minutosDeAcceso(db: Db): Promise<number> {
  const fila = await db
    .selectFrom('configuracion')
    .select('valor')
    .where('clave', '=', 'acceso_emergencia_minutos')
    .executeTakeFirst();
  const minutos = Number(fila?.valor);
  return Number.isInteger(minutos) && minutos >= 1 && minutos <= 24 * 60
    ? minutos
    : MINUTOS_POR_DEFECTO;
}

/**
 * RF-07 / CU-13 / RN-15: concede lectura temporal del historial de un paciente fuera del caseload.
 * El motivo es obligatorio; el acceso vence solo y NUNCA habilita edición. Queda auditado con
 * usuario, paciente, fecha, hora e IP en la misma transacción.
 *
 * Etapas posteriores: la Etapa 6 lo expone en la API y verifica que el paciente esté fuera del caseload;
 * la Etapa 7 notifica al Profesional Líder por la bandeja de salida (A3/A4).
 */
export async function concederAccesoEmergencia(
  db: Db,
  datos: { pacienteId: string; motivo: string; actor: Actor },
): Promise<{ id: string; venceEn: Date }> {
  const motivo = datos.motivo.trim();
  if (motivo.length < LARGO_MIN_MOTIVO) {
    throw new ErrorApp(
      400,
      'MOTIVO_OBLIGATORIO',
      `Indicá el motivo del acceso de emergencia (mínimo ${LARGO_MIN_MOTIVO} caracteres)`,
      { motivo: 'Obligatorio' },
    );
  }
  if (!datos.actor.usuarioId)
    throw new ErrorApp(401, 'NO_AUTENTICADO', 'Iniciá sesión para continuar');
  const usuarioId = datos.actor.usuarioId;
  const minutos = await minutosDeAcceso(db);

  return db.transaction().execute(async (trx) => {
    const fila = await trx
      .insertInto('acceso_emergencia')
      .values({
        usuario_id: usuarioId,
        paciente_id: datos.pacienteId,
        motivo,
        expira_en: sql<Date>`now() + make_interval(mins => ${minutos})`,
        ip: datos.actor.ip ?? null,
      })
      .returning(['id', 'expira_en'])
      .executeTakeFirstOrThrow();
    // El motivo queda en acceso_emergencia (puede contener datos sensibles); la auditoría solo guarda el vínculo.
    await auditar(trx, {
      accion: 'ACCESO_EMERGENCIA',
      actor: datos.actor,
      recurso: 'acceso_emergencia',
      recursoId: fila.id,
      pacienteId: datos.pacienteId,
      detalle: { minutos },
    });
    return { id: fila.id, venceEn: fila.expira_en };
  });
}

/** ¿Tiene el usuario un acceso de emergencia vigente a ese paciente? Es solo de lectura. */
export async function tieneAccesoEmergenciaVigente(
  db: Db,
  usuarioId: string,
  pacienteId: string,
): Promise<boolean> {
  const fila = await db
    .selectFrom('acceso_emergencia')
    .select('id')
    .where('usuario_id', '=', usuarioId)
    .where('paciente_id', '=', pacienteId)
    .where(sql<boolean>`expira_en > now()`)
    .executeTakeFirst();
  return Boolean(fila);
}
