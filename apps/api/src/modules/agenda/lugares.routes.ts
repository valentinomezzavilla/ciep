import {
  crearConsultorioSchema,
  crearLugarSchema,
  editarConsultorioSchema,
  editarLugarSchema,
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
  cambiarEstadoConsultorio,
  crearConsultorio,
  crearLugar,
  editarConsultorio,
  editarLugar,
  listarLugares,
} from './lugares.service';

const idSchema = z.uuid('Identificador inválido');

/** RF-45: lugares, consultorios y salas (recurso "consultorios"). */
export function rutasLugares(deps: Deps): Router {
  const router = Router();
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.CONSULTORIOS, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);

  router.use(autenticar(deps), exigirCsrf);

  router.get('/lugares', puede('ver'), async (req, res) => {
    res.json(await listarLugares(deps.db, req.query.todos !== '1'));
  });

  router.post('/lugares', puede('crear'), async (req, res) => {
    const id = await crearLugar(deps.db, validar(crearLugarSchema, req.body), actor(req));
    res.status(201).json({ id });
  });

  router.patch('/lugares/:id', puede('editar'), async (req, res) => {
    const datos = validar(editarLugarSchema, req.body);
    // Desactivar o reactivar un lugar es "archivar".
    if (datos.activo !== undefined)
      await new Promise<void>((resolver, rechazar) =>
        puede('archivar')(req, res, (err?: unknown) => (err ? rechazar(err) : resolver())),
      );
    await editarLugar(deps.db, validar(idSchema, req.params.id), datos, actor(req));
    res.status(204).end();
  });

  router.post('/consultorios', puede('crear'), async (req, res) => {
    const id = await crearConsultorio(
      deps.db,
      validar(crearConsultorioSchema, req.body),
      actor(req),
    );
    res.status(201).json({ id });
  });

  router.patch('/consultorios/:id', puede('editar'), async (req, res) => {
    await editarConsultorio(
      deps.db,
      validar(idSchema, req.params.id),
      validar(editarConsultorioSchema, req.body),
      actor(req),
    );
    res.status(204).end();
  });

  router.post('/consultorios/:id/desactivar', puede('archivar'), async (req, res) => {
    await cambiarEstadoConsultorio(deps.db, validar(idSchema, req.params.id), false, actor(req));
    res.status(204).end();
  });

  router.post('/consultorios/:id/reactivar', puede('archivar'), async (req, res) => {
    await cambiarEstadoConsultorio(deps.db, validar(idSchema, req.params.id), true, actor(req));
    res.status(204).end();
  });

  return router;
}
