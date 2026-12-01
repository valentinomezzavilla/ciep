import { sql } from 'kysely';
import type { Db } from '../db';
import { sha256, tokenAleatorio } from './passwords';

export const COOKIE_SESION = 'ciep_sid';

export interface OpcionesSesion {
  inactividadMin: number;
  absolutaHoras: number;
}

export interface SesionValida {
  sesionId: string;
  csrfToken: string;
  usuario: { id: string; correo: string; nombre: string; apellido: string };
  /** A10: la contraseña ya se verificó pero falta el segundo factor. */
  segundoFactorPendiente: boolean;
}

/** Crea una sesión en servidor. El token solo se guarda con hash (D-003). */
export async function crearSesion(
  db: Db,
  datos: {
    usuarioId: string;
    ip?: string;
    userAgent?: string;
    /** false = la sesión queda a medias hasta completar el segundo factor (A10). */
    segundoFactorCompleto: boolean;
  },
  opciones: OpcionesSesion,
): Promise<{ token: string; csrfToken: string; sesionId: string }> {
  const token = tokenAleatorio(32);
  const csrfToken = tokenAleatorio(24);
  const fila = await db
    .insertInto('sesion')
    .values({
      usuario_id: datos.usuarioId,
      token_hash: sha256(token),
      csrf_token: csrfToken,
      ip: datos.ip ?? null,
      user_agent: datos.userAgent?.slice(0, 300) ?? null,
      expira_absoluta_en: sql<Date>`now() + make_interval(hours => ${opciones.absolutaHoras})`,
      segundo_factor_en: datos.segundoFactorCompleto ? sql<Date>`now()` : null,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { token, csrfToken, sesionId: fila.id };
}

/**
 * Valida el token y renueva la actividad. La sesión vence a los N minutos sin actividad (RNF-02)
 * o al llegar al máximo absoluto; el usuario debe seguir activo. Todo se compara con la hora de la base.
 */
export async function validarSesion(
  db: Db,
  token: string,
  opciones: OpcionesSesion,
): Promise<SesionValida | null> {
  const fila = await db
    .selectFrom('sesion')
    .innerJoin('usuario', 'usuario.id', 'sesion.usuario_id')
    .select([
      'sesion.id as sesionId',
      'sesion.csrf_token as csrfToken',
      'sesion.segundo_factor_en as segundoFactorEn',
      'usuario.id as usuarioId',
      'usuario.correo',
      'usuario.nombre',
      'usuario.apellido',
    ])
    .where('sesion.token_hash', '=', sha256(token))
    .where('sesion.revocada_en', 'is', null)
    .where('usuario.estado', '=', 'ACTIVO')
    .where(sql<boolean>`sesion.expira_absoluta_en > now()`)
    .where(
      sql<boolean>`sesion.ultima_actividad_en > now() - make_interval(mins => ${opciones.inactividadMin})`,
    )
    .executeTakeFirst();
  if (!fila) return null;

  // Renueva la actividad como máximo una vez cada 30 s para no escribir en cada petición.
  await db
    .updateTable('sesion')
    .set({ ultima_actividad_en: sql<Date>`now()` })
    .where('id', '=', fila.sesionId)
    .where(sql<boolean>`ultima_actividad_en < now() - interval '30 seconds'`)
    .execute();

  return {
    sesionId: fila.sesionId,
    csrfToken: fila.csrfToken,
    segundoFactorPendiente: fila.segundoFactorEn === null,
    usuario: {
      id: fila.usuarioId,
      correo: fila.correo,
      nombre: fila.nombre,
      apellido: fila.apellido,
    },
  };
}

export async function revocarSesion(db: Db, sesionId: string): Promise<void> {
  await db
    .updateTable('sesion')
    .set({ revocada_en: sql<Date>`now()` })
    .where('id', '=', sesionId)
    .where('revocada_en', 'is', null)
    .execute();
}

/** Cierre remoto: revoca todas las sesiones de un usuario (opcionalmente menos una). */
export async function revocarSesionesDeUsuario(
  db: Db,
  usuarioId: string,
  exceptoSesionId?: string,
): Promise<number> {
  let consulta = db
    .updateTable('sesion')
    .set({ revocada_en: sql<Date>`now()` })
    .where('usuario_id', '=', usuarioId)
    .where('revocada_en', 'is', null);
  if (exceptoSesionId) consulta = consulta.where('id', '<>', exceptoSesionId);
  const resultado = await consulta.executeTakeFirst();
  return Number(resultado.numUpdatedRows);
}
