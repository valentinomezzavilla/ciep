import type { Db } from '../../../apps/api/src/core/db';
import {
  cambiarEstado,
  crearAdmision,
} from '../../../apps/api/src/modules/admisiones/admisiones.service';

/** RF-23/RF-25: dos consultas ficticias; idempotente y sin simular consentimientos reales. */
export async function sembrarEtapa4(db: Db) {
  const usuario = await db
    .selectFrom('usuario')
    .select('id')
    .where('correo', '=', 'lider@ciep.example')
    .executeTakeFirstOrThrow();
  const pacientes = await db
    .selectFrom('paciente as p')
    .innerJoin('persona as pe', 'pe.id', 'p.persona_id')
    .select('p.persona_id')
    .where('pe.documento_numero', 'like', '9010000%')
    .orderBy('pe.documento_numero')
    .limit(2)
    .execute();
  for (const [indice, p] of pacientes.entries()) {
    if (
      await db
        .selectFrom('admision')
        .select('id')
        .where('paciente_id', '=', p.persona_id)
        .executeTakeFirst()
    )
      continue;
    const actor = { usuarioId: usuario.id, portal: 'CENTRO' };
    const a = await crearAdmision(
      db,
      p.persona_id,
      'Consulta inicial ficticia para demostración',
      actor,
    );
    if (indice === 1)
      await cambiarEstado(
        db,
        a.id,
        { estado: 'LISTA_ESPERA', motivo: 'Sin cupo ficticio para demostración', prioridad: 2 },
        actor,
      );
  }
  await sembrarEquipoDelLider(db, usuario.id);
  return 'admisiones ficticias de la Etapa 4 y equipo del Profesional Líder';
}

/** D-045: equipo ficticio que lidera Lucía Líder, con Pablo y Facundo como integrantes. */
async function sembrarEquipoDelLider(db: Db, usuarioId: string) {
  const NOMBRE = 'Equipo infanto-juvenil (ficticio)';
  if (await db.selectFrom('equipo').select('id').where('nombre', '=', NOMBRE).executeTakeFirst())
    return;
  const idPorDoc = async (doc: string) =>
    (
      await db
        .selectFrom('profesional as pr')
        .innerJoin('persona as pe', 'pe.id', 'pr.persona_id')
        .select('pr.persona_id')
        .where('pe.documento_numero', '=', doc)
        .executeTakeFirstOrThrow()
    ).persona_id;
  const [lider, pablo, facundo] = await Promise.all(
    ['90000005', '90000001', '90000004'].map(idPorDoc),
  );
  const equipo = await db
    .insertInto('equipo')
    .values({ nombre: NOMBRE, creado_por: usuarioId })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('integrante_equipo')
    .values([
      { equipo_id: equipo.id, profesional_id: lider!, es_lider: true },
      { equipo_id: equipo.id, profesional_id: pablo!, es_lider: false },
      { equipo_id: equipo.id, profesional_id: facundo!, es_lider: false },
    ])
    .execute();
}
