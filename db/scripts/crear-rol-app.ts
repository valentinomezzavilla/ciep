/**
 * Crea (o actualiza) el usuario de base de datos con el que corre la API (D-019, AD-05).
 * Es miembro del rol `ciep_app` (que crean las migraciones): puede leer y escribir las tablas del
 * sistema, pero no puede modificar ni borrar la auditoría, ni cambiar el esquema.
 * Se ejecuta con el usuario de migraciones, después de `db:migrate`. Es idempotente.
 *
 *   npm run db:rol-app     (usa MIGRATION_DATABASE_URL, APP_DB_USER y APP_DB_PASSWORD)
 */
import pg from 'pg';
import { fileURLToPath } from 'node:url';

export async function crearRolApp(urlMigracion: string, usuario: string, password: string) {
  if (!/^[a-z_][a-z0-9_]{1,40}$/.test(usuario)) throw new Error('APP_DB_USER inválido');
  if (password.length < 8) throw new Error('APP_DB_PASSWORD debe tener al menos 8 caracteres');
  const cliente = new pg.Client({ connectionString: urlMigracion });
  await cliente.connect();
  try {
    // format() con %I y %L arma el comando con identificador y literal bien escapados.
    const { rows } = await cliente.query<{ existe: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1) AS existe',
      [usuario],
    );
    const verbo = rows[0]?.existe ? 'ALTER ROLE' : 'CREATE ROLE';
    const { rows: comando } = await cliente.query<{ sql: string }>(
      `SELECT format('${verbo} %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE IN ROLE ciep_app', $1::text, $2::text) AS sql`,
      [usuario, password],
    );
    // ALTER ROLE no admite IN ROLE: se quita la cláusula y la pertenencia se asegura aparte.
    const sentencia =
      verbo === 'ALTER ROLE'
        ? (comando[0]?.sql ?? '').replace(' IN ROLE ciep_app', '')
        : (comando[0]?.sql ?? '');
    await cliente.query(sentencia);
    const { rows: miembro } = await cliente.query<{ sql: string }>(
      `SELECT format('GRANT ciep_app TO %I', $1::text) AS sql`,
      [usuario],
    );
    await cliente.query(miembro[0]?.sql ?? '');
  } finally {
    await cliente.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.MIGRATION_DATABASE_URL;
  const password = process.env.APP_DB_PASSWORD;
  if (!url) throw new Error('Falta MIGRATION_DATABASE_URL');
  if (!password) throw new Error('Falta APP_DB_PASSWORD');
  const usuario = process.env.APP_DB_USER ?? 'ciep_api';
  crearRolApp(url, usuario, password)
    .then(() =>
      console.log(`Usuario de base "${usuario}" listo (sin permisos sobre la auditoría).`),
    )
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
