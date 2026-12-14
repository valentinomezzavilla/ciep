/**
 * Seed de la Etapa 9 (A.7: todo ficticio): dos turnos virtuales de hoy a la noche para Pablo, así el
 * panel de inicio (RF-70) muestra turnos del día. Se cargan directo (sin las reglas de agenda: pueden
 * caer fuera del horario de la sede). Idempotente: si Pablo ya tiene turnos hoy, no hace nada; si un
 * horario choca con otro turno, ese se saltea.
 */
import { hoyCordoba, instanteCordoba, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../../apps/api/src/core/db';

export async function sembrarEtapa9(db: Db): Promise<string> {
  const hoy = hoyCordoba();
  const persona = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).id;
  const [pablo, tomas, carla] = await Promise.all(
    ['90000001', '90100003', '90100004'].map(persona),
  );
  const yaHay = await db
    .selectFrom('turno')
    .select('id')
    .where('profesional_id', '=', pablo!)
    .where('inicio', '>=', instanteCordoba(hoy, '00:00'))
    .where('inicio', '<', instanteCordoba(sumarDias(hoy, 1), '00:00'))
    .executeTakeFirst();
  if (yaHay) return 'turnos de hoy (ya había)';
  const admin = (
    await db
      .selectFrom('usuario')
      .select('id')
      .where('correo', '=', 'admin@ciep.example')
      .executeTakeFirstOrThrow()
  ).id;
  const tipo = (
    await db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;
  let creados = 0;
  for (const [paciente, hora] of [
    [tomas!, '20:00'],
    [carla!, '21:00'],
  ] as const) {
    const inicio = instanteCordoba(hoy, hora);
    const fin = new Date(inicio.getTime() + 45 * 60_000);
    try {
      await db.transaction().execute(async (trx) => {
        const { id } = await trx
          .insertInto('turno')
          .values({
            tipo_turno_id: tipo,
            profesional_id: pablo!,
            modalidad: 'VIRTUAL',
            enlace: 'https://meet.google.com/aaa-bbbb-ccc',
            inicio,
            fin,
            creado_por: admin,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await trx
          .insertInto('turno_participante')
          .values({
            turno_id: id,
            paciente_id: paciente,
            agregado_por: admin,
            rango: sql<string>`tstzrange(${inicio}, ${fin})`,
            vigente: true,
          })
          .execute();
      });
      creados++;
    } catch {
      // Choca con otro turno del seed: se saltea.
    }
  }
  return `${creados} turnos de hoy para el panel`;
}
