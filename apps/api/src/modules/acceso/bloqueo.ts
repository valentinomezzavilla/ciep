import { sql } from 'kysely';
import type { Config } from '../../config/env';
import type { Db } from '../../core/db';

/**
 * RF-02: suma un fallo de credencial (contraseña o segundo factor) y bloquea la cuenta al llegar al máximo.
 * Devuelve si la cuenta quedó bloqueada.
 */
export async function registrarFalloDeCredencial(
  db: Db,
  usuarioId: string,
  login: Config['login'],
): Promise<boolean> {
  const fila = await db
    .updateTable('usuario')
    .set({
      intentos_fallidos: sql<number>`intentos_fallidos + 1`,
      bloqueado_hasta: sql<Date | null>`case when intentos_fallidos + 1 >= ${login.maxIntentos}
        then now() + make_interval(mins => ${login.bloqueoMin}) else bloqueado_hasta end`,
    })
    .where('id', '=', usuarioId)
    .returning(
      sql<boolean>`bloqueado_hasta is not null and bloqueado_hasta > now()`.as('bloqueado'),
    )
    .executeTakeFirst();
  return fila?.bloqueado ?? false;
}
