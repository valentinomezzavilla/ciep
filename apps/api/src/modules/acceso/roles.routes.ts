import {
  actualizarRolSchema,
  CATALOGO_PERMISOS,
  crearRolSchema,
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
  actualizarRol,
  cambiarEstadoRol,
  crearRol,
  listarRoles,
  obtenerRol,
} from './roles.service';

const idSchema = z.uuid('Identificador inválido');

/**
 * Roles y permisos editables (RF-06). Comparten el recurso "usuarios" de la matriz ("Usuarios y roles"):
 * ver, crear, editar y archivar roles exigen la misma acción sobre usuarios.
 */
export function rutasRoles(deps: Deps): Router {
  const router = Router();
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.USUARIOS, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);

  router.use(autenticar(deps), exigirCsrf);

  // Catálogo de recursos y acciones para armar la matriz en la interfaz.
  router.get('/catalogo-permisos', puede('ver'), (_req, res) => {
    res.json(CATALOGO_PERMISOS);
  });

  router.get('/', puede('ver'), async (req, res) => {
    const soloActivos = req.query.todos !== '1';
    res.json(await listarRoles(deps.db, { soloActivos }));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    res.json(await obtenerRol(deps.db, validar(idSchema, req.params.id)));
  });

  router.post('/', puede('crear'), async (req, res) => {
    res.status(201).json(await crearRol(deps.db, validar(crearRolSchema, req.body), actor(req)));
  });

  router.put('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(await actualizarRol(deps.db, id, validar(actualizarRolSchema, req.body), actor(req)));
  });

  router.post('/:id/archivar', puede('archivar'), async (req, res) => {
    res.json(await cambiarEstadoRol(deps.db, validar(idSchema, req.params.id), false, actor(req)));
  });

  router.post('/:id/reactivar', puede('archivar'), async (req, res) => {
    res.json(await cambiarEstadoRol(deps.db, validar(idSchema, req.params.id), true, actor(req)));
  });

  return router;
}
