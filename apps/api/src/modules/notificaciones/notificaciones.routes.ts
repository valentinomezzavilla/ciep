import { listarNotificacionesQuerySchema } from '@ciep/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../core/http/deps';
import { validar } from '../../core/http/errores';
import { autenticar, exigirCsrf } from '../../core/http/middleware';
import {
  contarNoLeidas,
  listarNotificaciones,
  marcarLeida,
  marcarTodasLeidas,
} from './notificaciones.service';

/** RF-66: cada usuario ve y marca solo sus propias notificaciones en la app. */
export function rutasNotificaciones(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf);
  const usuario = (req: { auth?: { usuario: { id: string } } }) => req.auth!.usuario.id;

  router.get('/', async (req, res) => {
    const filtros = validar(listarNotificacionesQuerySchema, req.query);
    res.json(await listarNotificaciones(deps.db, usuario(req), filtros));
  });

  router.get('/no-leidas', async (req, res) => {
    res.json({ cantidad: await contarNoLeidas(deps.db, usuario(req)) });
  });

  router.post('/leidas', async (req, res) => {
    res.json({ cantidad: await marcarTodasLeidas(deps.db, usuario(req)) });
  });

  router.post('/:id/leida', async (req, res) => {
    await marcarLeida(
      deps.db,
      usuario(req),
      validar(z.uuid('Identificador inválido'), req.params.id),
    );
    res.status(204).end();
  });

  return router;
}
