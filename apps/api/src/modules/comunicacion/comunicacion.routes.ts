import {
  abrirConversacionSchema,
  crearAvisoSchema,
  enviarMensajeSchema,
  listarAvisosQuerySchema,
  listarMensajesQuerySchema,
  PORTALES,
  RECURSOS,
  type Accion,
} from '@ciep/shared';
import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import type { Deps } from '../../core/http/deps';
import { prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { equiposDelUsuario, lideraEquipo } from '../equipos/equipos.service';
import {
  abrirConversacion,
  archivarAviso,
  contactos,
  conversacionesDe,
  enviarMensaje,
  leerConversacion,
  listarAvisos,
  publicarAviso,
  totalNoLeidos,
} from './comunicacion.service';

const idSchema = z.uuid('Identificador inválido');
const sinCache: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** RF-64: mensajes por equipo y directos, montado en /mensajes. */
export function rutasMensajes(deps: Deps) {
  const r = Router();
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const puede = (accion: Accion) => exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.MENSAJES, accion);
  const yo = (req: Request) => req.auth!.usuario.id;
  r.use(autenticar(deps), exigirCsrf, sinCache);

  r.get('/conversaciones', puede('ver'), async (req, res) => {
    res.json(await conversacionesDe(deps.db, yo(req)));
  });
  r.get('/no-leidos', puede('ver'), async (req, res) => {
    res.json({ total: await totalNoLeidos(deps.db, yo(req)) });
  });
  r.get('/contactos', puede('crear'), async (req, res) => {
    res.json(await contactos(deps.db, yo(req)));
  });
  r.post('/conversaciones', puede('crear'), async (req, res) => {
    res.json(await abrirConversacion(deps.db, yo(req), validar(abrirConversacionSchema, req.body)));
  });
  r.get('/conversaciones/:id', puede('ver'), async (req, res) => {
    const { antesDe } = validar(listarMensajesQuerySchema, req.query);
    res.json(
      await leerConversacion(deps.db, cifrador, validar(idSchema, req.params.id), yo(req), antesDe),
    );
  });
  r.post('/conversaciones/:id/mensajes', puede('crear'), async (req, res) => {
    const { texto } = validar(enviarMensajeSchema, req.body);
    res
      .status(201)
      .json(
        await enviarMensaje(
          deps.db,
          cifrador,
          validar(idSchema, req.params.id),
          texto,
          actorDe(req, PORTALES.CENTRO),
        ),
      );
  });
  return r;
}

/** RF-65: avisos generales al centro o a un equipo, montado en /avisos. */
export function rutasAvisos(deps: Deps) {
  const r = Router();
  const puede = (accion: Accion) => exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.MENSAJES, accion);
  async function alcance(req: Request, recurso: string, accion: Accion) {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
    return portal ? alcanceDe(portal, recurso, accion) : null;
  }
  const modera = async (req: Request) => !!(await alcance(req, RECURSOS.MENSAJES, 'archivar'));
  r.use(autenticar(deps), exigirCsrf, sinCache);

  r.get('/', puede('ver'), async (req, res) => {
    const { archivados } = validar(listarAvisosQuerySchema, req.query);
    res.json(
      await listarAvisos(deps.db, req.auth!.usuario.id, {
        archivados: archivados === '1',
        modera: await modera(req),
      }),
    );
  });

  /** Al centro: quien tiene mensajes → crear (matriz). A un equipo: sus integrantes, su Líder o quien edita todos los equipos. */
  r.post('/', puede('crear'), async (req, res) => {
    const datos = validar(crearAvisoSchema, req.body);
    if (datos.equipoId) {
      const usuarioId = req.auth!.usuario.id;
      const ok =
        (await alcance(req, RECURSOS.EQUIPOS, 'editar')) === 'todos' ||
        (await equiposDelUsuario(deps.db, usuarioId)).includes(datos.equipoId) ||
        (await lideraEquipo(deps.db, usuarioId, datos.equipoId));
      if (!ok) throw prohibido();
    }
    res.status(201).json(await publicarAviso(deps.db, datos, actorDe(req, PORTALES.CENTRO)));
  });

  r.post('/:id/archivar', puede('ver'), async (req, res) => {
    await archivarAviso(
      deps.db,
      validar(idSchema, req.params.id),
      actorDe(req, PORTALES.CENTRO),
      await modera(req),
    );
    res.status(204).end();
  });
  return r;
}
