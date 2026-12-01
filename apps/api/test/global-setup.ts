import { runner } from 'node-pg-migrate';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearRolApp } from '../../../db/scripts/crear-rol-app';

const aqui = path.dirname(fileURLToPath(import.meta.url));

/** Usuario dueño de la base de pruebas: migra y prepara datos. La API de los tests NO usa este usuario. */
export const URL_BASE_DE_PRUEBA =
  process.env.TEST_DATABASE_URL ?? 'postgres://ciep:ciep_test@localhost:5433/ciep_test';

/** Usuario de la aplicación (D-019): sin permiso para modificar ni borrar la auditoría. */
export const PASSWORD_APP_DE_PRUEBA = 'ciep_test_app';
export const URL_APP_DE_PRUEBA =
  process.env.TEST_APP_DATABASE_URL ??
  `postgres://ciep_api:${PASSWORD_APP_DE_PRUEBA}@${new URL(URL_BASE_DE_PRUEBA).host}/${new URL(URL_BASE_DE_PRUEBA).pathname.slice(1)}`;

/** Aplica las migraciones a la base de pruebas (docker compose up -d db_test) antes de correr los tests. */
export default async function setup() {
  await runner({
    databaseUrl: URL_BASE_DE_PRUEBA,
    dir: path.resolve(aqui, '../../../db/migrations'),
    direction: 'up',
    migrationsTable: 'pgmigrations',
    log: () => undefined,
  });
  await crearRolApp(URL_BASE_DE_PRUEBA, 'ciep_api', PASSWORD_APP_DE_PRUEBA);
}
