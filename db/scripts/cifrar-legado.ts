/**
 * Etapa 6 (D-048): cifra lo clínico que quedó en claro de etapas anteriores. Es idempotente y se
 * corre con el usuario de migraciones, después de `db:migrate`:
 *
 *   npm run db:cifrar-legado     (usa MIGRATION_DATABASE_URL y CLINICAL_ENCRYPTION_KEY)
 *
 * - Adjuntos con `cifrado = false`: se cifran en el lugar (texto y archivo).
 * - Planes iniciales de admisión (Etapa 4): pasan a ser una versión cifrada del plan terapéutico del
 *   paciente, con su admisión, autor y fecha; la fila original queda sin contenido y marcada.
 *
 * No escribe contenido clínico en la salida: solo cuántas filas convirtió.
 */
import { fileURLToPath } from 'node:url';
import type { Db } from '../../apps/api/src/core/db';
import { crearDb } from '../../apps/api/src/core/db';
import { crearCifradorClinico, type CifradorClinico } from '../../apps/api/src/core/crypto/clinico';
import { cifrarAdjuntoLegado } from '../../apps/api/src/modules/adjuntos/adjuntos.service';
import { migrarPlanInicialLegado } from '../../apps/api/src/modules/historial/historial.service';

const LOTE = 50;

export async function cifrarLegado(
  db: Db,
  cifrador: CifradorClinico,
): Promise<{ adjuntos: number; planes: number }> {
  let adjuntos = 0;
  for (;;) {
    const n = await db.transaction().execute(async (trx) => {
      const filas = await trx
        .selectFrom('adjunto')
        .select(['id', 'texto', 'contenido'])
        .where('cifrado', '=', false)
        .orderBy('id')
        .limit(LOTE)
        .forUpdate()
        .skipLocked()
        .execute();
      for (const f of filas) {
        const c = cifrarAdjuntoLegado(cifrador, f);
        await trx
          .updateTable('adjunto')
          .set({ texto: c.texto, contenido: c.contenido, cifrado: true })
          .where('id', '=', f.id)
          .execute();
      }
      return filas.length;
    });
    adjuntos += n;
    if (n < LOTE) break;
  }

  let planes = 0;
  for (;;) {
    const n = await db.transaction().execute(async (trx) => {
      const filas = await trx
        .selectFrom('plan_inicial_admision as p')
        .innerJoin('admision as a', 'a.id', 'p.admision_id')
        .select([
          'p.admision_id',
          'a.paciente_id',
          'p.contenido',
          'p.registrado_por',
          'p.registrado_en',
        ])
        .where('p.migrado_en', 'is', null)
        .orderBy('p.registrado_en')
        .limit(LOTE)
        .forUpdate()
        .execute();
      for (const f of filas) {
        await migrarPlanInicialLegado(trx, cifrador, {
          admisionId: f.admision_id,
          pacienteId: f.paciente_id,
          contenido: f.contenido ?? '',
          registradoPor: f.registrado_por,
          registradoEn: f.registrado_en,
        });
        await trx
          .updateTable('plan_inicial_admision')
          .set({ contenido: null, migrado_en: new Date() })
          .where('admision_id', '=', f.admision_id)
          .execute();
      }
      return filas.length;
    });
    planes += n;
    if (n < LOTE) break;
  }
  return { adjuntos, planes };
}

function claveDelEntorno(): Buffer {
  const clave = Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64');
  if (clave.length !== 32)
    throw new Error('CLINICAL_ENCRYPTION_KEY tiene que ser una clave de 32 bytes en base64');
  return clave;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error('Falta MIGRATION_DATABASE_URL');
  const db = crearDb(url);
  cifrarLegado(db, crearCifradorClinico(claveDelEntorno()))
    .then((r) =>
      console.log(
        `Cifrado de legado: ${r.adjuntos} adjuntos y ${r.planes} planes iniciales convertidos.`,
      ),
    )
    .catch((err: unknown) => {
      console.error('No se pudo cifrar el legado:', (err as Error).message);
      process.exitCode = 1;
    })
    .finally(() => void db.destroy());
}
