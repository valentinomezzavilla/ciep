import {
  actualizarUsuarioSchema,
  crearUsuarioSchema,
  listarUsuariosQuerySchema,
  PORTALES,
  RECURSOS,
  reemplazarAccesosSchema,
} from '@ciep/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { Deps } from '../../core/http/deps';
import { validar } from '../../core/http/errores';
import { autenticar, exigirCsrf, exigirPermiso } from '../../core/http/middleware';
import {
  activarUsuario,
  actualizarUsuario,
  cerrarSesionesDeUsuario,
  crearUsuario,
  desactivarUsuario,
  listarUsuarios,
  obtenerUsuario,
  reemplazarAccesos,
  reenviarInvitacion,
} from './usuarios.service';

const idSchema = z.uuid('Identificador inválido');

/** Gestión de usuarios (RF-05). Vive en el portal CENTRO; los permisos salen de rol_permiso (D-009). */
export function rutasUsuarios(deps: Deps): Router {
  const router = Router();
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.USUARIOS, accion);

  router.use(autenticar(deps), exigirCsrf);

  router.get('/', puede('ver'), async (req, res) => {
    res.json(await listarUsuarios(deps.db, validar(listarUsuariosQuerySchema, req.query)));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    res.json(await obtenerUsuario(deps.db, validar(idSchema, req.params.id)));
  });

  router.post('/', puede('crear'), async (req, res) => {
    const resultado = await crearUsuario(deps, validar(crearUsuarioSchema, req.body));
    res.status(201).json(resultado);
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(await actualizarUsuario(deps.db, id, validar(actualizarUsuarioSchema, req.body)));
  });

  router.put('/:id/accesos', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const { accesos } = validar(reemplazarAccesosSchema, req.body);
    res.json(await reemplazarAccesos(deps.db, id, accesos, req.auth!.usuario.id));
  });

  router.post('/:id/desactivar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(await desactivarUsuario(deps.db, id, req.auth!.usuario.id));
  });

  router.post('/:id/activar', puede('editar'), async (req, res) => {
    res.json(await activarUsuario(deps.db, validar(idSchema, req.params.id)));
  });

  router.post('/:id/reenviar-invitacion', puede('editar'), async (req, res) => {
    res.json(await reenviarInvitacion(deps, validar(idSchema, req.params.id)));
  });

  router.post('/:id/cerrar-sesiones', puede('editar'), async (req, res) => {
    const cerradas = await cerrarSesionesDeUsuario(deps.db, validar(idSchema, req.params.id));
    res.json({ cerradas });
  });

  return router;
}
