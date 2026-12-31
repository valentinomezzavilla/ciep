import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { hoyCordoba } from '../../core/time';
import {
  extenderHorizonte,
  reevaluarCobertura,
  registrarSinCubrirTerminadas,
} from '../dai-acompanamientos/generacion';
import { avisarDocumentosPorVencer } from './dai-directorio.service';

/**
 * Tarea diaria del portal DAI. Corre una vez por día de Córdoba aunque haya varias instancias
 * (`tarea_diaria`, como la evaluación de alertas). D1: avisos de documentación por vencer (RN-D16).
 * D3: extiende el horizonte de los acompañamientos (RF-D31), vuelve a cubrir las jornadas que ya pueden
 * cubrirse y registra como "DAI ausente con aviso" las que terminaron sin cubrir (plan §4.3).
 * Devuelve solo cantidades, para el log.
 */
export async function tareaDiariaDai(db: Db, hoy = hoyCordoba()) {
  const turno = await db
    .insertInto('tarea_diaria')
    .values({ tarea: 'dai_diaria', fecha: hoy })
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
  const avisosDocumentos = await avisarDocumentosPorVencer(db);
  const sinCubrirRegistradas = await registrarSinCubrirTerminadas(db);
  const recubiertas = await reevaluarCobertura(db);
  const horizonte = await extenderHorizonte(db, hoy);
  await db
    .updateTable('tarea_diaria')
    .set({ terminada_en: sql<Date>`now()` })
    .where('tarea', '=', 'dai_diaria')
    .where(sql<boolean>`fecha = ${hoy}::date`)
    .execute();
  return { avisosDocumentos, sinCubrirRegistradas, recubiertas, ...horizonte };
}
