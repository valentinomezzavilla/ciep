import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './tipos';

export type Db = Kysely<DB>;

/**
 * Las fechas se guardan en UTC (timestamptz) y salen como `Date`.
 * La conversión a America/Argentina/Cordoba se hace solo en pantalla (AD-09).
 */
/**
 * Las columnas `date` (fecha de nacimiento, vigencias) se leen como texto "AAAA-MM-DD", sin pasar por un
 * Date local que correría el día según la zona horaria del servidor. Ver `core/time`.
 */
pg.types.setTypeParser(1082, (valor) => valor);

export function crearDb(databaseUrl: string): Db {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
