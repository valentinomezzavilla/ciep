import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { sha256, tokenAleatorio } from '../../core/auth/passwords';

export type TipoToken = 'RECUPERACION' | 'INVITACION';

export const VIGENCIA_TOKEN_MIN: Record<TipoToken, number> = {
  RECUPERACION: 60,
  INVITACION: 72 * 60,
};

/** Emite un token de un solo uso (se guarda con hash) e invalida los anteriores sin usar del usuario. */
export async function emitirToken(db: Db, usuarioId: string, tipo: TipoToken): Promise<string> {
  const token = tokenAleatorio(32);
  await db
    .updateTable('codigo_recuperacion')
    .set({ usado_en: sql<Date>`now()` })
    .where('usuario_id', '=', usuarioId)
    .where('usado_en', 'is', null)
    .execute();
  await db
    .insertInto('codigo_recuperacion')
    .values({
      usuario_id: usuarioId,
      tipo,
      token_hash: sha256(token),
      expira_en: sql<Date>`now() + make_interval(mins => ${VIGENCIA_TOKEN_MIN[tipo]})`,
    })
    .execute();
  return token;
}

/** Marca el token como usado y devuelve el usuario. Debe llamarse dentro de una transacción. */
export async function consumirToken(db: Db, token: string): Promise<{ usuarioId: string } | null> {
  const fila = await db
    .selectFrom('codigo_recuperacion')
    .select(['id', 'usuario_id'])
    .where('token_hash', '=', sha256(token))
    .where('usado_en', 'is', null)
    .where(sql<boolean>`expira_en > now()`)
    .forUpdate()
    .executeTakeFirst();
  if (!fila) return null;
  await db
    .updateTable('codigo_recuperacion')
    .set({ usado_en: sql<Date>`now()` })
    .where('id', '=', fila.id)
    .execute();
  return { usuarioId: fila.usuario_id };
}
