import {
  actualizarFinanciadorSchema,
  crearFinanciadorSchema,
  PORTALES,
  RECURSOS,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { validar } from '../../core/http/errores';
import { autenticar, exigirCsrf, exigirPermiso } from '../../core/http/middleware';
import {
  actualizarFinanciador,
  cambiarEstadoFinanciador,
  crearFinanciador,
  listarFinanciadores,
  obtenerFinanciador,
} from './financiadores.service';

const idSchema = z.uuid('Identificador inválido');

/** Catálogo de financiadores (A5). */
export function rutasFinanciadores(deps: Deps): Router {
  const router = Router();
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.FINANCIADORES, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);

  router.use(autenticar(deps), exigirCsrf);

  router.get('/', puede('ver'), async (req, res) => {
    res.json(await listarFinanciadores(deps.db, { soloActivos: req.query.todos !== '1' }));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    res.json(await obtenerFinanciador(deps.db, validar(idSchema, req.params.id)));
  });

  router.post('/', puede('crear'), async (req, res) => {
    res
      .status(201)
      .json(await crearFinanciador(deps.db, validar(crearFinanciadorSchema, req.body), actor(req)));
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(
      await actualizarFinanciador(
        deps.db,
        id,
        validar(actualizarFinanciadorSchema, req.body),
        actor(req),
      ),
    );
  });

  router.post('/:id/desactivar', puede('archivar'), async (req, res) => {
    res.json(
      await cambiarEstadoFinanciador(deps.db, validar(idSchema, req.params.id), false, actor(req)),
    );
  });

  router.post('/:id/reactivar', puede('archivar'), async (req, res) => {
    res.json(
      await cambiarEstadoFinanciador(deps.db, validar(idSchema, req.params.id), true, actor(req)),
    );
  });

  return router;
}
