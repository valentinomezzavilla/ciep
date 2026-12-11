/**
 * Seed de la Etapa 5: lugares, consultorios y turnos FICTICIOS (A.7: nunca datos reales).
 * Idempotente: los lugares y consultorios se crean si faltan; los turnos, solo si la agenda está vacía.
 * Los turnos pasan por el servicio de la API, así que cumplen las mismas reglas (RN-01 a RN-04, A6, A7).
 */
import { diaDeLaSemana, hoyCordoba, sumarDias } from '../../../apps/api/src/core/time';
import type { Db } from '../../../apps/api/src/core/db';
import { crearTurnos } from '../../../apps/api/src/modules/agenda/turnos.service';

const LUGARES = [
  {
    nombre: 'Sede CIEP (ficticia)',
    tipo: 'SEDE',
    direccion: 'Calle Inventada 123, Córdoba',
    consultorios: [
      { nombre: 'Consultorio 1', tipo: 'CONSULTORIO', capacidad: 3 },
      { nombre: 'Consultorio 2', tipo: 'CONSULTORIO', capacidad: 3 },
      { nombre: 'Consultorio 3', tipo: 'CONSULTORIO', capacidad: 2 },
      { nombre: 'Sala de talleres', tipo: 'SALA', capacidad: 12 },
    ],
  },
  {
    nombre: 'Club Barrial de Prueba',
    tipo: 'EXTERNO',
    direccion: 'Avenida Ficticia 456, Córdoba',
    consultorios: [{ nombre: 'Salón del club', tipo: 'SALA', capacidad: 20 }],
  },
] as const;

export async function sembrarEtapa5(db: Db): Promise<string> {
  const consultorio = new Map<string, string>();
  for (const l of LUGARES) {
    const lugarId =
      (await db.selectFrom('lugar').select('id').where('nombre', '=', l.nombre).executeTakeFirst())
        ?.id ??
      (
        await db
          .insertInto('lugar')
          .values({ nombre: l.nombre, tipo: l.tipo, direccion: l.direccion })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    for (const c of l.consultorios) {
      const id =
        (
          await db
            .selectFrom('consultorio')
            .select('id')
            .where('lugar_id', '=', lugarId)
            .where('nombre', '=', c.nombre)
            .executeTakeFirst()
        )?.id ??
        (
          await db
            .insertInto('consultorio')
            .values({ lugar_id: lugarId, ...c })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;
      consultorio.set(c.nombre, id);
    }
  }

  if (await db.selectFrom('turno').select('id').limit(1).executeTakeFirst())
    return 'lugares y consultorios (la agenda ya tenía turnos)';

  const admin = await db
    .selectFrom('usuario')
    .select('id')
    .where('correo', '=', 'admin@ciep.example')
    .executeTakeFirstOrThrow();
  const actor = { usuarioId: admin.id, portal: 'CENTRO' };
  const persona = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).id;
  const [pablo, lucia, facundo] = await Promise.all(
    ['90000001', '90000005', '90000004'].map(persona),
  );
  const [lucas, tomas, carla] = await Promise.all(
    ['90100001', '90100003', '90100004'].map(persona),
  );
  const tipo = async (codigo: string) =>
    (
      await db
        .selectFrom('tipo_turno')
        .select('id')
        .where('codigo', '=', codigo)
        .executeTakeFirstOrThrow()
    ).id;

  // Tomás y Carla quedan ingresados (sin simular consentimientos) y en el caseload de Pablo y Lucía.
  for (const [paciente, profesional] of [
    [tomas!, pablo!],
    [carla!, lucia!],
  ] as const) {
    if (
      await db
        .selectFrom('admision')
        .select('id')
        .where('paciente_id', '=', paciente)
        .executeTakeFirst()
    )
      continue;
    const a = await db
      .insertInto('admision')
      .values({ paciente_id: paciente, estado: 'INGRESO' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db
      .insertInto('cambio_estado_admision')
      .values({
        admision_id: a.id,
        estado: 'INGRESO',
        motivo: 'Ingreso ficticio para demostración',
        responsable_id: admin.id,
      })
      .execute();
    await db
      .insertInto('asignacion_paciente')
      .values({ paciente_id: paciente, profesional_id: profesional, responsable_id: admin.id })
      .execute();
  }

  // El próximo lunes y los días siguientes: siempre en el futuro, dentro de la disponibilidad (9-13 y 15-19).
  const hoy = hoyCordoba();
  const lunes = sumarDias(hoy, 8 - diaDeLaSemana(hoy));
  const todos = { profesionales: null, pacientes: null };
  const [individual, taller, evaluacion] = await Promise.all(
    ['SESION_INDIVIDUAL', 'TALLER', 'EVALUACION_ADMISION'].map(tipo),
  );

  await crearTurnos(
    db,
    {
      tipoTurnoId: individual!,
      profesionalId: pablo!,
      pacienteIds: [tomas!],
      modalidad: 'PRESENCIAL',
      consultorioId: consultorio.get('Consultorio 1')!,
      fecha: lunes,
      hora: '10:00',
      recurrencia: { frecuenciaSemanas: 1, hasta: sumarDias(lunes, 49) },
      omitirConflictos: false,
    },
    actor,
    todos,
  );
  await crearTurnos(
    db,
    {
      tipoTurnoId: individual!,
      profesionalId: lucia!,
      pacienteIds: [carla!],
      modalidad: 'VIRTUAL',
      enlace: 'https://meet.google.com/abc-defg-hij',
      fecha: sumarDias(lunes, 1),
      hora: '16:00',
      omitirConflictos: false,
    },
    actor,
    todos,
  );
  await crearTurnos(
    db,
    {
      tipoTurnoId: taller!,
      profesionalId: facundo!,
      pacienteIds: [tomas!, carla!],
      modalidad: 'PRESENCIAL',
      consultorioId: consultorio.get('Salón del club')!,
      fecha: sumarDias(lunes, 2),
      hora: '17:00',
      observaciones: 'Taller ficticio de comunicación',
      omitirConflictos: false,
    },
    actor,
    todos,
  );
  const admisionLucas = await db
    .selectFrom('admision')
    .select('id')
    .where('paciente_id', '=', lucas!)
    .where('estado', '=', 'CONSULTA_INICIAL')
    .executeTakeFirst();
  if (admisionLucas)
    await crearTurnos(
      db,
      {
        tipoTurnoId: evaluacion!,
        profesionalId: lucia!,
        pacienteIds: [lucas!],
        modalidad: 'PRESENCIAL',
        consultorioId: consultorio.get('Consultorio 2')!,
        fecha: sumarDias(lunes, 3),
        hora: '09:30',
        admisionId: admisionLucas.id,
        omitirConflictos: false,
      },
      actor,
      todos,
    );
  return 'lugares, consultorios y turnos ficticios desde el próximo lunes';
}
