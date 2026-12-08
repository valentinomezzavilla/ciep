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
    .where('correo', '=', 'coordinacion@ciep.example')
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
  return 'admisiones ficticias de la Etapa 4';
}
