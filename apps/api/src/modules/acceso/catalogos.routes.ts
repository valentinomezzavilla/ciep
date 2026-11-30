import {
  PORTALES,
  RECURSOS,
  type PortalCatalogo,
  type RolCatalogo,
  type SesionListada,
} from '@ciep/shared';
import { sql } from 'kysely';
import { Router } from 'express';
import { z } from 'zod';
import { revocarSesion } from '../../core/auth/sesiones';
import type { Deps } from '../../core/http/deps';
import { noEncontrado, prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  exigirPortal,
  portalesDelRequest,
} from '../../core/http/middleware';
import { tienePermiso } from '../../core/permissions/permisos';

/** Portales del usuario, sesiones propias y catálogos para asignar accesos (RF-03, RF-05). */
export function rutasCatalogos(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf);

  // El frontend lo usa antes de entrar a /centro o /dai; el servidor valida igual en cada recurso (AD-04).
  router.get('/portales/:codigo/acceso', (req, res, next) => {
    const codigo = String(req.params.codigo).toUpperCase();
    return exigirPortal(deps, codigo)(req, res, (err?: unknown) => {
      if (err) next(err);
      else res.status(204).end();
    });
  });

  router.get(
    '/portales',
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver'),
    async (_req, res) => {
      const filas = await deps.db
        .selectFrom('portal')
        .select(['codigo', 'nombre', 'disponible'])
        .orderBy('orden')
        .execute();
      const portales: PortalCatalogo[] = filas;
      res.json(portales);
    },
  );

  router.get(
    '/roles',
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver'),
    async (_req, res) => {
      const filas = await deps.db
        .selectFrom('rol')
        .select(['id', 'codigo', 'nombre'])
        .orderBy('nombre')
        .execute();
      const roles: RolCatalogo[] = filas;
      res.json(roles);
    },
  );

  // Sesiones propias (RNF-02: cierre remoto).
  router.get('/sesiones', async (req, res) => {
    const { inactividadMin } = deps.config.sesion;
    const filas = await deps.db
      .selectFrom('sesion')
      .select(['id', 'creada_en', 'ultima_actividad_en', 'ip', 'user_agent'])
      .where('usuario_id', '=', req.auth!.usuario.id)
      .where('revocada_en', 'is', null)
      .where(sql<boolean>`expira_absoluta_en > now()`)
      .where(sql<boolean>`ultima_actividad_en > now() - make_interval(mins => ${inactividadMin})`)
      .orderBy('ultima_actividad_en', 'desc')
      .execute();
    const sesiones: SesionListada[] = filas.map((s) => ({
      id: s.id,
      creadaEn: s.creada_en.toISOString(),
      ultimaActividadEn: s.ultima_actividad_en.toISOString(),
      ip: s.ip,
      userAgent: s.user_agent,
      esActual: s.id === req.auth!.sesionId,
    }));
    res.json(sesiones);
  });

  // Una sesión propia siempre se puede cerrar; la de otro usuario exige "editar usuarios".
  router.delete('/sesiones/:id', async (req, res) => {
    const id = validar(z.uuid(), req.params.id);
    const sesion = await deps.db
      .selectFrom('sesion')
      .select(['id', 'usuario_id'])
      .where('id', '=', id)
      .executeTakeFirst();
    if (!sesion) throw noEncontrado('No se encontró la sesión');
    if (sesion.usuario_id !== req.auth!.usuario.id) {
      const portal = (await portalesDelRequest(deps, req)).find(
        (p) => p.codigo === PORTALES.CENTRO,
      );
      if (!portal || !tienePermiso(portal, RECURSOS.USUARIOS, 'editar')) throw prohibido();
    }
    await revocarSesion(deps.db, id);
    res.status(204).end();
  });

  return router;
}
