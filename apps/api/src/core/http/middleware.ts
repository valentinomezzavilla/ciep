import type { Accion } from '@ciep/shared';
import type { Request, RequestHandler } from 'express';
import { COOKIE_SESION, validarSesion } from '../auth/sesiones';
import { igualesEnTiempoConstante } from '../auth/passwords';
import { actorDe, auditar } from '../audit/auditoria';
import { cargarPortalesDelUsuario, tienePermiso } from '../permissions/permisos';
import { noAutenticado, prohibido, ErrorApp } from './errores';
import type { Deps } from './deps';

/**
 * Defensa adicional contra CSRF: si el navegador envía Origin en una petición que modifica datos,
 * tiene que ser el del frontend. Las herramientas sin Origin (curl, tests) no se ven afectadas;
 * igualmente necesitan la cookie de sesión y el token CSRF.
 */
export const guardaOrigen = (deps: Deps): RequestHandler => {
  const permitido = new URL(deps.config.appUrl).origin;
  return (req, _res, next) => {
    const metodoSeguro = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const origen = req.get('origin');
    if (!metodoSeguro && origen && origen !== permitido) {
      next(prohibido('ORIGEN_NO_PERMITIDO', 'Origen no permitido'));
      return;
    }
    next();
  };
};

/**
 * Exige sesión válida (AD-04: el servidor decide). Responde 401 si no hay sesión o venció.
 * Una sesión con el segundo factor pendiente (A10) solo pasa en las rutas que lo permiten
 * expresamente (completar el segundo factor, ver la sesión, salir): en el resto responde 403.
 */
export const autenticar =
  (deps: Deps, opciones: { permitirSegundoFactorPendiente?: boolean } = {}): RequestHandler =>
  async (req, res, next) => {
    const token = req.cookies?.[COOKIE_SESION] as string | undefined;
    if (!token) throw noAutenticado();
    const sesion = await validarSesion(deps.db, token, deps.config.sesion);
    if (!sesion) {
      res.clearCookie(COOKIE_SESION, { path: '/' });
      throw noAutenticado('SESION_EXPIRADA', 'Tu sesión venció. Volvé a iniciar sesión.');
    }
    req.auth = {
      usuario: sesion.usuario,
      sesionId: sesion.sesionId,
      csrfToken: sesion.csrfToken,
      segundoFactorPendiente: sesion.segundoFactorPendiente,
    };
    if (sesion.segundoFactorPendiente && !opciones.permitirSegundoFactorPendiente) {
      throw prohibido(
        'SEGUNDO_FACTOR_REQUERIDO',
        'Completá la verificación en dos pasos para continuar',
      );
    }
    next();
  };

/** Exige el token CSRF de la sesión en toda petición que modifica datos. */
export const exigirCsrf: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const enviado = req.get('x-csrf-token');
  if (!req.auth || !enviado || !igualesEnTiempoConstante(enviado, req.auth.csrfToken)) {
    next(
      prohibido('CSRF_INVALIDO', 'Petición no autorizada. Recargá la página e intentá de nuevo.'),
    );
    return;
  }
  next();
};

async function portalesDe(deps: Deps, req: Request) {
  if (!req.auth) throw noAutenticado();
  req.auth.portales ??= await cargarPortalesDelUsuario(deps.db, req.auth.usuario.id);
  return req.auth.portales;
}

/** RN-21: sin rol asignado en el portal (o con el portal no disponible) no se ingresa a él. */
export const exigirPortal =
  (deps: Deps, codigoPortal: string): RequestHandler =>
  async (req, _res, next) => {
    const portal = (await portalesDe(deps, req)).find((p) => p.codigo === codigoPortal);
    if (!portal) throw prohibido('PORTAL_NO_HABILITADO', 'No tenés acceso a este portal');
    if (!portal.disponible) {
      throw new ErrorApp(403, 'PORTAL_NO_DISPONIBLE', 'Este portal todavía no está disponible');
    }
    next();
  };

/** Portal habilitado + permiso recurso.acción del rol del usuario en ese portal (D-009). */
export const exigirPermiso =
  (deps: Deps, codigoPortal: string, recurso: string, accion: Accion): RequestHandler =>
  async (req, _res, next) => {
    const portal = (await portalesDe(deps, req)).find((p) => p.codigo === codigoPortal);
    if (!portal) throw prohibido('PORTAL_NO_HABILITADO', 'No tenés acceso a este portal');
    if (!portal.disponible) {
      throw new ErrorApp(403, 'PORTAL_NO_DISPONIBLE', 'Este portal todavía no está disponible');
    }
    if (!tienePermiso(portal, recurso, accion)) {
      // Los intentos fuera de permiso quedan registrados (revisión de seguridad). Si el registro falla, igual se deniega.
      await auditar(deps.db, {
        accion: 'PERMISO_DENEGADO',
        actor: actorDe(req, codigoPortal),
        resultado: 'DENEGADO',
        recurso,
        detalle: { accion },
      }).catch((err: unknown) =>
        deps.logger.error(
          { err: { message: (err as Error).message } },
          'no se pudo auditar un acceso denegado',
        ),
      );
      throw prohibido();
    }
    next();
  };

/** Portal habilitado y al menos uno de los permisos [recurso, acción]. Sirve cuando un recurso tiene una versión completa y otra básica. */
export const exigirAlgunPermiso =
  (deps: Deps, codigoPortal: string, pares: [string, Accion][]): RequestHandler =>
  async (req, _res, next) => {
    const portal = (await portalesDe(deps, req)).find((p) => p.codigo === codigoPortal);
    if (!portal) throw prohibido('PORTAL_NO_HABILITADO', 'No tenés acceso a este portal');
    if (!portal.disponible) {
      throw new ErrorApp(403, 'PORTAL_NO_DISPONIBLE', 'Este portal todavía no está disponible');
    }
    if (!pares.some(([recurso, accion]) => tienePermiso(portal, recurso, accion))) {
      await auditar(deps.db, {
        accion: 'PERMISO_DENEGADO',
        actor: actorDe(req, codigoPortal),
        resultado: 'DENEGADO',
        recurso: pares[0]?.[0],
        detalle: { accion: pares[0]?.[1] },
      }).catch((err: unknown) =>
        deps.logger.error(
          { err: { message: (err as Error).message } },
          'no se pudo auditar un acceso denegado',
        ),
      );
      throw prohibido();
    }
    next();
  };

export const portalesDelRequest = portalesDe;
