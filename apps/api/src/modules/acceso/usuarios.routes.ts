import {
  actualizarUsuarioSchema,
  crearUsuarioSchema,
  listarUsuariosQuerySchema,
  PORTALES,
  RECURSOS,
  reemplazarAccesosSchema,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { ErrorApp, validar } from '../../core/http/errores';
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
import { reiniciarSegundoFactor } from './segundo-factor.service';

const idSchema = z.uuid('Identificador inválido');

/** Gestión de usuarios (RF-05). Vive en el portal CENTRO; los permisos salen de rol_permiso (D-009). */
export function rutasUsuarios(deps: Deps): Router {
  const router = Router();
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.USUARIOS, accion);

  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);

  router.use(autenticar(deps), exigirCsrf);

  router.get('/', puede('ver'), async (req, res) => {
    res.json(await listarUsuarios(deps.db, validar(listarUsuariosQuerySchema, req.query)));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    res.json(await obtenerUsuario(deps.db, validar(idSchema, req.params.id)));
  });

  router.post('/', puede('crear'), async (req, res) => {
    const resultado = await crearUsuario(deps, validar(crearUsuarioSchema, req.body), actor(req));
    res.status(201).json(resultado);
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(
      await actualizarUsuario(deps.db, id, validar(actualizarUsuarioSchema, req.body), actor(req)),
    );
  });

  router.put('/:id/accesos', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const { accesos } = validar(reemplazarAccesosSchema, req.body);
    res.json(await reemplazarAccesos(deps.db, id, accesos, actor(req)));
  });

  router.post('/:id/desactivar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(await desactivarUsuario(deps.db, id, actor(req)));
  });

  router.post('/:id/activar', puede('editar'), async (req, res) => {
    res.json(await activarUsuario(deps.db, validar(idSchema, req.params.id), actor(req)));
  });

  router.post('/:id/reenviar-invitacion', puede('editar'), async (req, res) => {
    res.json(await reenviarInvitacion(deps, validar(idSchema, req.params.id), actor(req)));
  });

  router.post('/:id/cerrar-sesiones', puede('editar'), async (req, res) => {
    const cerradas = await cerrarSesionesDeUsuario(
      deps.db,
      validar(idSchema, req.params.id),
      actor(req),
    );
    res.json({ cerradas });
  });

  // A10: dispositivo perdido. Borra el segundo factor y corta las sesiones; la persona lo activa de nuevo al ingresar.
  router.post('/:id/reiniciar-2fa', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if (id === req.auth!.usuario.id) {
      throw new ErrorApp(400, 'NO_AUTOCAMBIO', 'No podés reiniciar tu propio segundo factor');
    }
    await reiniciarSegundoFactor(deps, id, actor(req));
    res.json(await obtenerUsuario(deps.db, id));
  });

  return router;
}
