/**
 * Seed de la Etapa 6: historial clínico FICTICIO de Tomás De Prueba (A.7: nunca datos reales).
 * Idempotente: si Tomás ya tiene entradas, no hace nada. Las entradas y el plan pasan por los
 * servicios de la API, así que quedan cifrados con CLINICAL_ENCRYPTION_KEY y cumplen RN-07.
 */
import { sql } from 'kysely';
import { hoyCordoba, instanteCordoba, sumarDias } from '../../../apps/api/src/core/time';
import { crearCifradorClinico } from '../../../apps/api/src/core/crypto/clinico';
import type { Db } from '../../../apps/api/src/core/db';
import {
  crearEntrada,
  guardarPlan,
} from '../../../apps/api/src/modules/historial/historial.service';

export async function sembrarEtapa6(db: Db): Promise<string> {
  const clave = Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64');
  if (clave.length !== 32) return 'historial sin datos (falta CLINICAL_ENCRYPTION_KEY)';
  const cifrador = crearCifradorClinico(clave);

  const persona = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).id;
  const [pablo, tomas] = await Promise.all(['90000001', '90100003'].map(persona));
  if (
    await db
      .selectFrom('entrada_clinica')
      .select('id')
      .where('paciente_id', '=', tomas!)
      .executeTakeFirst()
  )
    return 'historial (ya tenía entradas)';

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
  const actor = { usuarioId: profesional!, portal: 'CENTRO' };
  const individual = (
    await db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;
  const especialidad = await db
    .selectFrom('profesional_especialidad')
    .select('especialidad_id')
    .where('profesional_id', '=', pablo!)
    .executeTakeFirst();

  // Sesiones pasadas y realizadas (la agenda no crea turnos en el pasado): se cargan directo.
  const hoy = hoyCordoba();
  const sesiones: string[] = [];
  for (const dias of [21, 14, 7]) {
    const inicio = instanteCordoba(sumarDias(hoy, -dias), '10:00');
    const fin = new Date(inicio.getTime() + 45 * 60_000);
    const t = await db
      .insertInto('turno')
      .values({
        tipo_turno_id: individual,
        profesional_id: pablo!,
        especialidad_id: especialidad?.especialidad_id ?? null,
        modalidad: 'VIRTUAL',
        inicio,
        fin,
        estado: 'FINALIZADO',
        iniciado_en: inicio,
        finalizado_en: fin,
        creado_por: admin!,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('turno_participante')
      .values({
        turno_id: t.id,
        paciente_id: tomas!,
        agregado_por: admin!,
        rango: sql<string>`tstzrange(${inicio}, ${fin})`,
        vigente: true,
        asistencia: 'PRESENTE',
        asistencia_en: fin,
        asistencia_por: profesional!,
      })
      .execute();
    sesiones.push(t.id);
  }

  await guardarPlan(
    db,
    cifrador,
    tomas!,
    {
      resumen:
        'Plan ficticio de demostración: acompañar la adaptación escolar con sesiones semanales.',
      objetivos: [
        {
          descripcion: 'Objetivo ficticio: sostener la atención en tareas breves',
          estado: 'EN_CURSO',
        },
        { descripcion: 'Objetivo ficticio: reconocer y nombrar emociones', estado: 'PENDIENTE' },
      ],
      fechaRevision: sumarDias(hoy, 60),
      motivo: undefined,
    },
    actor,
  );
  // Las dos primeras sesiones tienen evolutiva; la última queda pendiente para la demostración.
  for (const [i, turnoId] of sesiones.slice(0, 2).entries())
    await crearEntrada(
      db,
      cifrador,
      tomas!,
      {
        tipo: 'EVOLUTIVA',
        turnoId,
        texto: `Evolutiva ficticia ${i + 1}: texto de ejemplo para la demostración. No corresponde a ninguna persona real.`,
      },
      actor,
    );
  await crearEntrada(
    db,
    cifrador,
    tomas!,
    {
      tipo: 'INFORME',
      titulo: 'Informe ficticio de seguimiento',
      texto: 'Informe de ejemplo para la demostración. No corresponde a ninguna persona real.',
      fecha: sumarDias(hoy, -3),
    },
    actor,
  );
  return 'historial ficticio de Tomás (3 sesiones, 2 evolutivas, 1 informe y plan)';
}
