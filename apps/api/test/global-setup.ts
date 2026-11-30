import { runner } from 'node-pg-migrate';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));

export const URL_BASE_DE_PRUEBA =
  process.env.TEST_DATABASE_URL ?? 'postgres://ciep:ciep_test@localhost:5433/ciep_test';

/** Aplica las migraciones a la base de pruebas (docker compose up -d db_test) antes de correr los tests. */
export default async function setup() {
  await runner({
    databaseUrl: URL_BASE_DE_PRUEBA,
    dir: path.resolve(aqui, '../../../db/migrations'),
    direction: 'up',
    migrationsTable: 'pgmigrations',
    log: () => undefined,
  });
}
