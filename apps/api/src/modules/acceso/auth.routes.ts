import { loginSchema, recuperarSchema, restablecerSchema } from '@ciep/shared';
import { Router, type CookieOptions } from 'express';
import { rateLimit } from 'express-rate-limit';
import { COOKIE_SESION, revocarSesion } from '../../core/auth/sesiones';
import type { Deps } from '../../core/http/deps';
import { validar } from '../../core/http/errores';
import { autenticar, exigirCsrf } from '../../core/http/middleware';
import {
  armarSesionActual,
  iniciarSesion,
  restablecerPassword,
  solicitarRecuperacion,
} from './auth.service';

const MENSAJE_LIMITE = {
  error: {
    code: 'DEMASIADOS_INTENTOS',
    message: 'Demasiados intentos. Esperá un minuto y probá de nuevo.',
  },
};

export function rutasAuth(deps: Deps): Router {
  const router = Router();

  const cookie: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: deps.config.entorno === 'production',
    path: '/',
  };

  const limitar = (limit: number) =>
    deps.config.limitarIntentos
      ? rateLimit({
          windowMs: 60_000,
          limit,
          standardHeaders: 'draft-8',
          legacyHeaders: false,
          message: MENSAJE_LIMITE,
        })
      : (_req: unknown, _res: unknown, next: () => void) => next();

  // RF-01 · RF-02 · RF-03
  router.post('/login', limitar(10), async (req, res) => {
    const datos = validar(loginSchema, req.body);
    const resultado = await iniciarSesion(deps, {
      ...datos,
      ip: req.ip,
      userAgent: req.get('user-agent'),
    });
    res.cookie(COOKIE_SESION, resultado.token, cookie);
    const usuario = await deps.db
      .selectFrom('usuario')
      .select(['id', 'correo', 'nombre', 'apellido'])
      .where('id', '=', resultado.usuarioId)
      .executeTakeFirstOrThrow();
    res.json(await armarSesionActual(deps, usuario, resultado.csrfToken));
  });

  router.post('/recuperar', limitar(5), async (req, res) => {
    const { correo } = validar(recuperarSchema, req.body);
    await solicitarRecuperacion(deps, correo);
    res.status(204).end();
  });

  router.post('/restablecer', limitar(10), async (req, res) => {
    const { token, password } = validar(restablecerSchema, req.body);
    await restablecerPassword(deps, token, password);
    res.status(204).end();
  });

  router.post('/logout', autenticar(deps), exigirCsrf, async (req, res) => {
    await revocarSesion(deps.db, req.auth!.sesionId);
    res.clearCookie(COOKIE_SESION, cookie);
    res.status(204).end();
  });

  router.get('/me', autenticar(deps), async (req, res) => {
    const { usuario, csrfToken } = req.auth!;
    res.json(await armarSesionActual(deps, usuario, csrfToken));
  });

  return router;
}
