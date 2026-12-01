import type { SesionActual } from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import { hashearPassword, verificarFicticio, verificarPassword } from '../../core/auth/passwords';
import { crearSesion, revocarSesionesDeUsuario } from '../../core/auth/sesiones';
import { ErrorApp } from '../../core/http/errores';
import type { Deps } from '../../core/http/deps';
import { cargarPortalesDelUsuario } from '../../core/permissions/permisos';
import { registrarFalloDeCredencial } from './bloqueo';
import { estadoPendiente, requisitoSegundoFactor } from './segundo-factor.service';
import { consumirToken, emitirToken } from './tokens';

/** Mensaje único para correo inexistente, clave errónea, cuenta inactiva o bloqueada (no revela cuál). */
const credencialesInvalidas = () =>
  new ErrorApp(
    401,
    'CREDENCIALES_INVALIDAS',
    'Credenciales inválidas o cuenta bloqueada temporalmente. Si el problema continúa, recuperá tu contraseña o hablá con un administrador.',
  );

export async function iniciarSesion(
  deps: Deps,
  datos: { correo: string; password: string; ip?: string; userAgent?: string },
) {
  const { db, config } = deps;
  const actorAnonimo: Actor = { usuarioId: null, ip: datos.ip };
  const usuario = await db
    .selectFrom('usuario')
    .select([
      'id',
      'estado',
      'password_hash',
      sql<boolean>`bloqueado_hasta is not null and bloqueado_hasta > now()`.as('bloqueado'),
      sql<boolean>`bloqueado_hasta is not null and bloqueado_hasta <= now()`.as('bloqueoVencido'),
    ])
    .where('correo', '=', datos.correo)
    .executeTakeFirst();

  // Se audita el motivo real, pero nunca el correo ingresado (puede ser una contraseña mal tipeada, RNF-04).
  const fallido = (motivo: string, extra: Record<string, unknown> = {}) =>
    auditar(db, {
      accion: 'LOGIN_FALLIDO',
      actor: { ...actorAnonimo, usuarioId: usuario?.id ?? null },
      resultado: 'FALLIDO',
      detalle: { motivo, ...extra },
    });

  if (!usuario || usuario.estado !== 'ACTIVO' || !usuario.password_hash || usuario.bloqueado) {
    await verificarFicticio(datos.password);
    await fallido(
      !usuario ? 'CUENTA_INEXISTENTE' : usuario.bloqueado ? 'CUENTA_BLOQUEADA' : 'CUENTA_NO_ACTIVA',
    );
    throw credencialesInvalidas();
  }

  // Un bloqueo vencido vuelve a dar todos los intentos (RF-02).
  if (usuario.bloqueoVencido) {
    await db
      .updateTable('usuario')
      .set({ intentos_fallidos: 0, bloqueado_hasta: null })
      .where('id', '=', usuario.id)
      .execute();
  }

  const correcta = await verificarPassword(usuario.password_hash, datos.password);
  if (!correcta) {
    const bloqueada = await registrarFalloDeCredencial(db, usuario.id, config.login);
    await fallido('PASSWORD_INCORRECTA', { bloqueada });
    throw credencialesInvalidas();
  }

  await db
    .updateTable('usuario')
    .set({ intentos_fallidos: 0, bloqueado_hasta: null, ultimo_ingreso_en: sql<Date>`now()` })
    .where('id', '=', usuario.id)
    .execute();

  // A10: con segundo factor exigido (o activado) la sesión nace a medias y solo puede completarlo.
  const { requerido, enrolado } = await requisitoSegundoFactor(db, usuario.id);
  const necesitaSegundoFactor = requerido || enrolado;
  const sesion = await crearSesion(
    db,
    {
      usuarioId: usuario.id,
      ip: datos.ip,
      userAgent: datos.userAgent,
      segundoFactorCompleto: !necesitaSegundoFactor,
    },
    config.sesion,
  );
  await auditar(db, {
    accion: 'LOGIN_OK',
    actor: { ...actorAnonimo, usuarioId: usuario.id },
    detalle: { segundoFactorPendiente: necesitaSegundoFactor },
  });
  return {
    usuarioId: usuario.id,
    token: sesion.token,
    csrfToken: sesion.csrfToken,
    segundoFactorPendiente: necesitaSegundoFactor,
  };
}

/** Sesión actual. Con el segundo factor pendiente no se revelan los portales ni los permisos (A10). */
export async function armarSesionActual(
  deps: Deps,
  usuario: SesionActual['usuario'],
  csrfToken: string,
  segundoFactorPendiente: boolean,
): Promise<SesionActual> {
  if (segundoFactorPendiente) {
    return {
      usuario,
      portales: [],
      csrfToken,
      segundoFactor: await estadoPendiente(deps.db, usuario.id),
    };
  }
  const portales = await cargarPortalesDelUsuario(deps.db, usuario.id);
  return { usuario, portales, csrfToken, segundoFactor: null };
}

export function enlaceDeToken(deps: Deps, token: string): string {
  return `${deps.config.appUrl.replace(/\/$/, '')}/restablecer?token=${encodeURIComponent(token)}`;
}

/** RF-01: recuperar la contraseña por correo. Siempre responde igual, exista o no la cuenta. */
export async function solicitarRecuperacion(
  deps: Deps,
  correo: string,
  ip?: string,
): Promise<void> {
  const usuario = await deps.db
    .selectFrom('usuario')
    .select(['id', 'correo', 'nombre', 'estado'])
    .where('correo', '=', correo)
    .executeTakeFirst();
  if (!usuario || usuario.estado === 'INACTIVO') return;

  const tipo = usuario.estado === 'PENDIENTE' ? 'INVITACION' : 'RECUPERACION';
  const token = await emitirToken(deps.db, usuario.id, tipo);
  await auditar(deps.db, {
    accion: 'PASSWORD_RECUPERACION_SOLICITADA',
    actor: { usuarioId: null, ip },
    recurso: 'usuarios',
    recursoId: usuario.id,
  });
  try {
    await deps.mailer.enviar({
      para: usuario.correo,
      asunto: 'CIEP · Definí tu contraseña',
      texto: [
        `Hola ${usuario.nombre},`,
        '',
        'Para definir una contraseña nueva ingresá a este enlace:',
        enlaceDeToken(deps, token),
        '',
        tipo === 'INVITACION'
          ? 'El enlace vence en 72 horas y se puede usar una sola vez.'
          : 'El enlace vence en 60 minutos y se puede usar una sola vez.',
        'Si no lo pediste, ignorá este mensaje: tu contraseña actual sigue funcionando.',
      ].join('\n'),
    });
  } catch (err) {
    deps.logger.error(
      { err: { message: (err as Error).message } },
      'no se pudo enviar el correo de recuperación',
    );
  }
}

/** Define la contraseña con un token de un solo uso; cierra todas las sesiones abiertas. */
export async function restablecerPassword(
  deps: Deps,
  token: string,
  password: string,
  ip?: string,
): Promise<void> {
  const hash = await hashearPassword(password);
  await deps.db.transaction().execute(async (trx) => {
    const consumido = await consumirToken(trx, token);
    const usuario = consumido
      ? await trx
          .selectFrom('usuario')
          .select(['id', 'correo', 'estado'])
          .where('id', '=', consumido.usuarioId)
          .forUpdate()
          .executeTakeFirst()
      : undefined;
    if (!usuario || usuario.estado === 'INACTIVO') {
      throw new ErrorApp(
        400,
        'TOKEN_INVALIDO',
        'El enlace no es válido o ya venció. Pedí uno nuevo.',
      );
    }
    if (password.toLowerCase() === usuario.correo.toLowerCase()) {
      throw new ErrorApp(400, 'VALIDACION', 'La contraseña no puede ser igual al correo', {
        password: 'La contraseña no puede ser igual al correo',
      });
    }
    await trx
      .updateTable('usuario')
      .set({
        password_hash: hash,
        estado: 'ACTIVO',
        intentos_fallidos: 0,
        bloqueado_hasta: null,
        actualizado_en: sql<Date>`now()`,
      })
      .where('id', '=', usuario.id)
      .execute();
    await revocarSesionesDeUsuario(trx, usuario.id);
    await auditar(trx, {
      accion: 'PASSWORD_DEFINIDA',
      actor: { usuarioId: usuario.id, ip },
    });
  });
}
