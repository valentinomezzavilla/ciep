import type {
  ConfirmacionEnrolamiento2fa,
  Enrolamiento2fa,
  SegundoFactorPendiente,
} from '@ciep/shared';
import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import { sha256 } from '../../core/auth/passwords';
import { revocarSesionesDeUsuario } from '../../core/auth/sesiones';
import { nuevoSecretoTotp, uriTotp, verificarCodigoTotp } from '../../core/auth/totp';
import { cifrar, descifrar } from '../../core/crypto/secretos';
import type { Db } from '../../core/db';
import type { Deps } from '../../core/http/deps';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { registrarFalloDeCredencial } from './bloqueo';

const CANTIDAD_CODIGOS_RESPALDO = 10;
// Sin 0, O, 1, I ni L para que se puedan copiar a mano sin confundirlos.
const ALFABETO_RESPALDO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A10: el segundo factor se pide si algún rol del usuario lo exige o si ya lo activó por su cuenta. */
export async function requisitoSegundoFactor(db: Db, usuarioId: string) {
  const [exigido, enrolado] = await Promise.all([
    db
      .selectFrom('acceso_usuario as au')
      .innerJoin('rol as r', 'r.id', 'au.rol_id')
      .select('au.usuario_id')
      .where('au.usuario_id', '=', usuarioId)
      .where('r.requiere_2fa', '=', true)
      .where('r.activo', '=', true)
      .executeTakeFirst(),
    db
      .selectFrom('usuario_totp')
      .select('usuario_id')
      .where('usuario_id', '=', usuarioId)
      .where('confirmado_en', 'is not', null)
      .executeTakeFirst(),
  ]);
  return { requerido: Boolean(exigido), enrolado: Boolean(enrolado) };
}

export async function estadoPendiente(db: Db, usuarioId: string): Promise<SegundoFactorPendiente> {
  const { enrolado } = await requisitoSegundoFactor(db, usuarioId);
  return enrolado ? 'VERIFICAR' : 'ENROLAR';
}

const codigoInvalido = () =>
  new ErrorApp(
    401,
    'CODIGO_2FA_INVALIDO',
    'El código no es válido. Revisá el de tu app de autenticación.',
  );

/** Cuenta un fallo; si la cuenta queda bloqueada, corta todas sus sesiones (RF-02). */
async function fallo(deps: Deps, usuarioId: string, sesionId: string, actor: Actor) {
  const bloqueado = await registrarFalloDeCredencial(deps.db, usuarioId, deps.config.login);
  await deps.db
    .updateTable('sesion')
    .set({ intentos_2fa: sql<number>`intentos_2fa + 1` })
    .where('id', '=', sesionId)
    .execute();
  await auditar(deps.db, {
    accion: 'SEGUNDO_FACTOR_FALLIDO',
    actor,
    resultado: 'FALLIDO',
    detalle: { bloqueada: bloqueado },
  });
  if (bloqueado) await revocarSesionesDeUsuario(deps.db, usuarioId);
  return codigoInvalido();
}

/** Paso 1 del enrolamiento: genera el secreto (todavía sin confirmar) y devuelve lo necesario para el QR. */
export async function iniciarEnrolamiento(
  deps: Deps,
  usuario: { id: string; correo: string },
): Promise<Enrolamiento2fa> {
  const secreto = nuevoSecretoTotp();
  const guardado = await deps.db
    .insertInto('usuario_totp')
    .values({
      usuario_id: usuario.id,
      secreto_cifrado: cifrar(secreto, deps.config.totp.claveCifrado),
    })
    .onConflict((oc) =>
      oc
        .column('usuario_id')
        .doUpdateSet({
          secreto_cifrado: cifrar(secreto, deps.config.totp.claveCifrado),
          ultimo_paso: null,
        })
        .where('usuario_totp.confirmado_en', 'is', null),
    )
    .executeTakeFirst();
  if (Number(guardado.numInsertedOrUpdatedRows ?? 0) === 0) {
    throw new ErrorApp(409, 'SEGUNDO_FACTOR_YA_ACTIVO', 'El segundo factor ya está activado');
  }
  return { secreto, uri: uriTotp(secreto, usuario.correo, deps.config.totp.emisor) };
}

function generarCodigosRespaldo(): string[] {
  return Array.from({ length: CANTIDAD_CODIGOS_RESPALDO }, () => {
    const caracteres = Array.from(
      { length: 10 },
      () => ALFABETO_RESPALDO[randomInt(ALFABETO_RESPALDO.length)],
    ).join('');
    return `${caracteres.slice(0, 5)}-${caracteres.slice(5)}`;
  });
}

const normalizarCodigo = (codigo: string) => codigo.replace(/[\s-]/g, '').toUpperCase();
const hashCodigoRespaldo = (codigo: string) => sha256(`respaldo:${normalizarCodigo(codigo)}`);

/** Paso 2 del enrolamiento: confirma con un código de la app, activa el factor y entrega los códigos de respaldo. */
export async function confirmarEnrolamiento(
  deps: Deps,
  datos: { usuarioId: string; sesionId: string; codigo: string; actor: Actor },
): Promise<ConfirmacionEnrolamiento2fa> {
  const fila = await deps.db
    .selectFrom('usuario_totp')
    .select('secreto_cifrado')
    .where('usuario_id', '=', datos.usuarioId)
    .where('confirmado_en', 'is', null)
    .executeTakeFirst();
  if (!fila) {
    throw new ErrorApp(400, 'SEGUNDO_FACTOR_NO_INICIADO', 'Primero generá el código QR');
  }
  const secreto = descifrar(fila.secreto_cifrado, deps.config.totp.claveCifrado);
  const resultado = verificarCodigoTotp(secreto, normalizarCodigo(datos.codigo), deps.reloj());
  if (!resultado.valido) throw await fallo(deps, datos.usuarioId, datos.sesionId, datos.actor);

  const codigos = generarCodigosRespaldo();
  await deps.db.transaction().execute(async (trx) => {
    await trx
      .updateTable('usuario_totp')
      .set({ confirmado_en: sql<Date>`now()`, ultimo_paso: resultado.paso })
      .where('usuario_id', '=', datos.usuarioId)
      .execute();
    await trx.deleteFrom('codigo_respaldo_2fa').where('usuario_id', '=', datos.usuarioId).execute();
    await trx
      .insertInto('codigo_respaldo_2fa')
      .values(
        codigos.map((c) => ({ usuario_id: datos.usuarioId, codigo_hash: hashCodigoRespaldo(c) })),
      )
      .execute();
    await trx
      .updateTable('sesion')
      .set({ segundo_factor_en: sql<Date>`now()`, intentos_2fa: 0 })
      .where('id', '=', datos.sesionId)
      .execute();
    await trx
      .updateTable('usuario')
      .set({ intentos_fallidos: 0, bloqueado_hasta: null })
      .where('id', '=', datos.usuarioId)
      .execute();
    await auditar(trx, { accion: 'SEGUNDO_FACTOR_ENROLADO', actor: datos.actor });
  });
  return { codigosRespaldo: codigos };
}

/**
 * Segundo paso del login: acepta el código de 6 dígitos de la app o un código de respaldo (de un solo uso).
 * Cada código TOTP sirve una sola vez (anti repetición) y los fallos cuentan para el bloqueo (RF-02).
 */
export async function verificarSegundoFactor(
  deps: Deps,
  datos: { usuarioId: string; sesionId: string; codigo: string; actor: Actor },
): Promise<void> {
  const fila = await deps.db
    .selectFrom('usuario_totp')
    .select(['secreto_cifrado', 'ultimo_paso'])
    .where('usuario_id', '=', datos.usuarioId)
    .where('confirmado_en', 'is not', null)
    .executeTakeFirst();
  if (!fila) {
    throw new ErrorApp(
      400,
      'SEGUNDO_FACTOR_NO_CONFIGURADO',
      'Todavía no activaste el segundo factor',
    );
  }

  const codigo = normalizarCodigo(datos.codigo);
  let usoRespaldo = false;
  let valido = false;
  if (/^\d{6}$/.test(codigo)) {
    const secreto = descifrar(fila.secreto_cifrado, deps.config.totp.claveCifrado);
    const resultado = verificarCodigoTotp(
      secreto,
      codigo,
      deps.reloj(),
      fila.ultimo_paso === null ? null : Number(fila.ultimo_paso),
    );
    if (resultado.valido) {
      // Condición en la base: dos pedidos simultáneos con el mismo código no pasan los dos.
      const r = await deps.db
        .updateTable('usuario_totp')
        .set({ ultimo_paso: resultado.paso })
        .where('usuario_id', '=', datos.usuarioId)
        .where((eb) =>
          eb.or([eb('ultimo_paso', 'is', null), eb('ultimo_paso', '<', String(resultado.paso))]),
        )
        .executeTakeFirst();
      valido = Number(r.numUpdatedRows) === 1;
    }
  } else {
    const r = await deps.db
      .updateTable('codigo_respaldo_2fa')
      .set({ usado_en: sql<Date>`now()` })
      .where('usuario_id', '=', datos.usuarioId)
      .where('codigo_hash', '=', hashCodigoRespaldo(codigo))
      .where('usado_en', 'is', null)
      .executeTakeFirst();
    valido = Number(r.numUpdatedRows) === 1;
    usoRespaldo = valido;
  }
  if (!valido) throw await fallo(deps, datos.usuarioId, datos.sesionId, datos.actor);

  await deps.db.transaction().execute(async (trx) => {
    await trx
      .updateTable('sesion')
      .set({ segundo_factor_en: sql<Date>`now()`, intentos_2fa: 0 })
      .where('id', '=', datos.sesionId)
      .execute();
    await trx
      .updateTable('usuario')
      .set({ intentos_fallidos: 0, bloqueado_hasta: null })
      .where('id', '=', datos.usuarioId)
      .execute();
    await auditar(trx, {
      accion: usoRespaldo ? 'SEGUNDO_FACTOR_CODIGO_RESPALDO' : 'SEGUNDO_FACTOR_OK',
      actor: datos.actor,
    });
  });
}

/**
 * Reinicio por un administrador (dispositivo perdido): borra el secreto y los códigos de respaldo
 * y corta las sesiones. En el próximo ingreso la persona tiene que activarlo de nuevo.
 */
export async function reiniciarSegundoFactor(deps: Deps, usuarioId: string, actor: Actor) {
  await deps.db.transaction().execute(async (trx) => {
    const existe = await trx
      .selectFrom('usuario')
      .select('id')
      .where('id', '=', usuarioId)
      .executeTakeFirst();
    if (!existe) throw noEncontrado('No se encontró el usuario');
    await trx.deleteFrom('codigo_respaldo_2fa').where('usuario_id', '=', usuarioId).execute();
    await trx.deleteFrom('usuario_totp').where('usuario_id', '=', usuarioId).execute();
    await revocarSesionesDeUsuario(trx, usuarioId);
    await auditar(trx, {
      accion: 'SEGUNDO_FACTOR_REINICIADO',
      actor,
      recurso: 'usuarios',
      recursoId: usuarioId,
    });
  });
}
