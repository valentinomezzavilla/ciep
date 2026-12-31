/**
 * Seed de la Etapa 8 (A.7: todo ficticio). Al equipo de Lucía Líder le suma jerarquía (Pablo es
 * referente y Facundo le reporta), un paciente asignado a Facundo para ver la supervisión de Pablo, un
 * segundo equipo sin Líder, mensajes del equipo y directos, y dos avisos. Pasa por los servicios de la
 * API. Idempotente: si ya hay avisos, no hace nada.
 */
import type { Db } from '../../../apps/api/src/core/db';
import { crearCifradorClinico } from '../../../apps/api/src/core/crypto/clinico';
import {
  abrirConversacion,
  enviarMensaje,
  publicarAviso,
} from '../../../apps/api/src/modules/comunicacion/comunicacion.service';
import { crearEquipo } from '../../../apps/api/src/modules/equipos/equipos.service';

export async function sembrarEtapa8(db: Db): Promise<string> {
  if (await db.selectFrom('aviso').select('id').executeTakeFirst())
    return 'comunicación (ya había)';
  const clave = Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64');
  const cifrador = crearCifradorClinico(clave);
  const usuario = async (correo: string) =>
    (
      await db
        .selectFrom('usuario')
        .select('id')
        .where('correo', '=', correo)
        .executeTakeFirstOrThrow()
    ).id;
  const persona = async (doc: string) =>
    (
      await db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).id;
  const [admin, lider, profesional, recepcion] = (await Promise.all(
    [
      'admin@ciep.example',
      'lider@ciep.example',
      'profesional@ciep.example',
      'recepcion@ciep.example',
    ].map(usuario),
  )) as [string, string, string, string];
  const [lucia, pablo, facundo, marta, lucas] = (await Promise.all(
    ['90000005', '90000001', '90000004', '90000003', '90100001'].map(persona),
  )) as [string, string, string, string, string];
  const equipo = await db
    .selectFrom('equipo')
    .select('id')
    .where('nombre', '=', 'Equipo infanto-juvenil (ficticio)')
    .executeTakeFirstOrThrow();

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('equipo')
      .set({ tipo: 'AREA', descripcion: 'Niñez y adolescencia (ficticio)' })
      .where('id', '=', equipo.id)
      .execute();
    const integrante = (profesionalId: string, cambios: { cargo: string; superior_id?: string }) =>
      trx
        .updateTable('integrante_equipo')
        .set(cambios)
        .where('equipo_id', '=', equipo.id)
        .where('profesional_id', '=', profesionalId)
        .execute();
    await integrante(lucia, { cargo: 'Coordinación' });
    await integrante(pablo, { cargo: 'Referente', superior_id: lucia });
    await integrante(facundo, { cargo: 'Fonoaudiología', superior_id: pablo });
    const asignado = await trx
      .selectFrom('asignacion_paciente')
      .select('id')
      .where('paciente_id', '=', lucas)
      .where('hasta', 'is', null)
      .executeTakeFirst();
    if (!asignado)
      await trx
        .insertInto('asignacion_paciente')
        .values({ paciente_id: lucas, profesional_id: facundo, responsable_id: lider })
        .execute();
  });

  if (
    !(await db
      .selectFrom('equipo')
      .select('id')
      .where('nombre', '=', 'Equipo de adultos (ficticio)')
      .executeTakeFirst())
  )
    await crearEquipo(
      db,
      {
        nombre: 'Equipo de adultos (ficticio)',
        tipo: 'ESPECIALIDAD',
        descripcion: 'Psicopedagogía de adultos (ficticio)',
        liderId: null,
        integrantes: [{ profesionalId: marta, cargo: null, superiorId: null }],
        acciones: {},
      },
      { usuarioId: admin },
    );

  const deEquipo = await abrirConversacion(db, lider, { equipoId: equipo.id });
  await enviarMensaje(
    db,
    cifrador,
    deEquipo.id,
    'Hola, equipo: el jueves revisamos juntos los casos nuevos (mensaje ficticio).',
    { usuarioId: lider },
  );
  await enviarMensaje(
    db,
    cifrador,
    deEquipo.id,
    'Perfecto, llevo las novedades de la semana (mensaje ficticio).',
    { usuarioId: profesional },
  );
  const directa = await abrirConversacion(db, recepcion, { usuarioId: profesional });
  await enviarMensaje(
    db,
    cifrador,
    directa.id,
    'Pablo, ¿te puedo pasar un turno del jueves a las 11? (mensaje ficticio)',
    { usuarioId: recepcion },
  );

  await publicarAviso(
    db,
    {
      titulo: 'Bienvenida al sistema CIEP',
      cuerpo:
        'Desde hoy los mensajes y avisos internos se manejan desde acá. Este aviso es ficticio.',
      equipoId: null,
    },
    { usuarioId: admin },
  );
  await publicarAviso(
    db,
    {
      titulo: 'Reunión de equipo',
      cuerpo: 'Jueves a las 9 h en la sala de reuniones (aviso ficticio).',
      equipoId: equipo.id,
    },
    { usuarioId: lider },
  );
  return 'equipos con jerarquía, mensajes y avisos ficticios de la Etapa 8';
}
