/**
 * Seed de la Etapa 7: tres faltas seguidas FICTICIAS de Tomás De Prueba después de su última sesión, para
 * que la regla inicial "Tres faltas seguidas" abra una alerta y avise en la app a Pablo y al Líder de su
 * equipo (A.7: nunca datos reales). Pasa por los servicios de la API, como un registro real de asistencia.
 * Idempotente: si Tomás ya tiene alertas, no hace nada.
 */
import { sql } from 'kysely';
import { hoyCordoba, instanteCordoba, sumarDias } from '../../../apps/api/src/core/time';
import { crearCifradorClinico } from '../../../apps/api/src/core/crypto/clinico';
import type { Db } from '../../../apps/api/src/core/db';
import { registrarGestion } from '../../../apps/api/src/modules/alertas/alertas.service';
import { evaluarPaciente } from '../../../apps/api/src/modules/alertas/evaluacion';

export async function sembrarEtapa7(db: Db): Promise<string> {
  const tomas = (
    await db
      .selectFrom('persona')
      .select('id')
      .where('documento_numero', '=', '90100003')
      .executeTakeFirstOrThrow()
  ).id;
  if (
    await db.selectFrom('alerta').select('id').where('paciente_id', '=', tomas).executeTakeFirst()
  )
    return 'alertas (ya había)';
  const pablo = (
    await db
      .selectFrom('persona')
      .select('id')
      .where('documento_numero', '=', '90000001')
      .executeTakeFirstOrThrow()
  ).id;
  const usuario = async (correo: string) =>
    (
      await db
        .selectFrom('usuario')
        .select('id')
        .where('correo', '=', correo)
        .executeTakeFirstOrThrow()
    ).id;
  const [admin, profesional] = await Promise.all(
    ['admin@ciep.example', 'profesional@ciep.example'].map(usuario),
  );
  const individual = (
    await db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;

  const hoy = hoyCordoba();
  // Si las faltas ficticias ya están (por ejemplo, tras rehacer las tablas de alertas), solo se evalúa.
  const yaTieneFaltas = await db
    .selectFrom('turno_participante')
    .select('turno_id')
    .where('paciente_id', '=', tomas)
    .where('asistencia', '=', 'AUSENTE_SIN_AVISO')
    .executeTakeFirst();
  const resultado = await db.transaction().execute(async (trx) => {
    for (const dias of yaTieneFaltas ? [] : [5, 3, 1]) {
      const inicio = instanteCordoba(sumarDias(hoy, -dias), '11:00');
      const fin = new Date(inicio.getTime() + 45 * 60_000);
      const t = await trx
        .insertInto('turno')
        .values({
          tipo_turno_id: individual,
          profesional_id: pablo,
          modalidad: 'VIRTUAL',
          inicio,
          fin,
          estado: 'AUSENTE',
          cambio_por: profesional!,
          cambio_en: fin,
          creado_por: admin!,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('turno_participante')
        .values({
          turno_id: t.id,
          paciente_id: tomas,
          agregado_por: admin!,
          rango: sql<string>`tstzrange(${inicio}, ${fin})`,
          vigente: true,
          asistencia: 'AUSENTE_SIN_AVISO',
          asistencia_en: fin,
          asistencia_por: profesional!,
        })
        .execute();
    }
    return evaluarPaciente(trx, tomas, 'asistencia');
  });

  const clave = Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64');
  const alerta = await db
    .selectFrom('alerta')
    .select('id')
    .where('paciente_id', '=', tomas)
    .where('estado', '=', 'ABIERTA')
    .executeTakeFirst();
  if (alerta && clave.length === 32)
    await registrarGestion(
      db,
      crearCifradorClinico(clave),
      alerta.id,
      {
        medio: 'LLAMADO',
        resultado: 'Llamado ficticio de demostración: no atendió, se deja mensaje.',
        fecha: hoy,
        hora: '00:00',
      },
      null,
      { usuarioId: profesional!, portal: 'CENTRO' },
    );
  return `${resultado.abiertas} alerta de asistencia de Tomás con su aviso en la app`;
}
