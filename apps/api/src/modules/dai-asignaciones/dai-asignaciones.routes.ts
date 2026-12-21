import {
  actualizarSolicitudSchema,
  buscarPacientesDaiQuerySchema,
  cambiarCronogramaSchema,
  cancelarSolicitudSchema,
  cerrarAsignacionSchema,
  crearAsignacionSchema,
  crearSolicitudSchema,
  listarAsignacionesQuerySchema,
  listarSolicitudesQuerySchema,
  PORTALES,
  RECURSOS,
  reemplazarDaiSchema,
  sugerenciasQuerySchema,
  validarAsignacionSchema,
  type Accion,
} from '@ciep/shared';
import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import { actorDe, auditar } from '../../core/audit/auditoria';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import type { Deps } from '../../core/http/deps';
import { prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirAlgunPermiso,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { profesionalesDelAlcance } from '../profesionales/profesionales.service';
import {
  actualizarSolicitud,
  advertenciasDe,
  asignacionVisible,
  buscarPacientesParaSolicitud,
  cambiarCronograma,
  cancelarSolicitud,
  cerrarAsignacion,
  crearAsignacion,
  crearSolicitud,
  historialDai,
  listarAsignaciones,
  listarSinCubrir,
  listarSolicitudes,
  obtenerAsignacion,
  obtenerSolicitud,
  pacienteDeSolicitud,
  profesionalEnAlcance,
  reemplazarDai,
  sugerencias,
  type AlcanceAsignaciones,
} from './dai-asignaciones.service';

const idSchema = z.uuid('Identificador inválido');
const sinCache: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

/** Alcance del usuario sobre un recurso del portal DAI, traducido a asignaciones visibles. */
async function alcanceAsignaciones(
  deps: Deps,
  req: Request,
  recurso: string,
  accion: Accion,
): Promise<AlcanceAsignaciones> {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.DAI);
  const a = portal ? alcanceDe(portal, recurso, accion) : null;
  if (a === 'todos') return 'todos';
  if (a === 'propio') return profesionalesDelAlcance(deps.db, req.auth!.usuario.id);
  throw prohibido();
}

async function tieneAlcance(deps: Deps, req: Request, recurso: string, accion: Accion) {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.DAI);
  return portal ? alcanceDe(portal, recurso, accion) : null;
}

/** Fase 2 · D2. Solicitudes de acompañamiento (RF-D20, RF-D21, RF-D26; RN-D06, RN-D17). */
export function rutasSolicitudesDai(deps: Deps): Router {
  const router = Router();
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const puede = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_SOLICITUDES, accion);

  router.use(autenticar(deps), exigirCsrf, sinCache);

  router.get('/', puede('ver'), async (req, res) => {
    res.json(await listarSolicitudes(deps.db, validar(listarSolicitudesQuerySchema, req.query)));
  });

  /** RN-D17: lo que espera un DAI, por prioridad y antigüedad. */
  router.get('/sin-cubrir', puede('ver'), async (_req, res) => {
    res.json(await listarSinCubrir(deps.db));
  });

  /** Búsqueda mínima de pacientes para registrar una solicitud. */
  router.get('/pacientes', puede('crear'), async (req, res) => {
    const { q } = validar(buscarPacientesDaiQuerySchema, req.query);
    res.json(await buscarPacientesParaSolicitud(deps.db, q));
  });

  router.post('/', puede('crear'), async (req, res) => {
    const datos = validar(crearSolicitudSchema, req.body);
    const id = await crearSolicitud(deps.db, cifrador, datos, actor(req));
    res.status(201).json({ id });
  });

  /** La necesidad puede tener datos clínicos: se descifra y su lectura se audita antes de responder. */
  router.get('/:id', puede('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const solicitud = await obtenerSolicitud(deps.db, cifrador, id);
    await auditar(deps.db, {
      accion: 'LECTURA_CLINICA',
      actor: actor(req),
      recurso: RECURSOS.DAI_SOLICITUDES,
      recursoId: id,
      pacienteId: await pacienteDeSolicitud(deps.db, id),
      detalle: { metodo: req.method },
    });
    res.json(solicitud);
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await actualizarSolicitud(
      deps.db,
      cifrador,
      id,
      validar(actualizarSolicitudSchema, req.body),
      actor(req),
    );
    res.status(204).end();
  });

  router.post('/:id/cancelar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const { motivo } = validar(cancelarSolicitudSchema, req.body);
    await cancelarSolicitud(deps.db, id, motivo, actor(req));
    res.status(204).end();
  });

  /** RF-D21 · RN-D06: DAI sugeridos, con el motivo de cada uno. El Líder ve solo los de sus equipos. */
  router.get(
    '/:id/sugerencias',
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_ASIGNACIONES, 'crear'),
    async (req, res) => {
      const id = validar(idSchema, req.params.id);
      const { franjas } = validar(sugerenciasQuerySchema, req.query);
      const alc = await alcanceAsignaciones(deps, req, RECURSOS.DAI_ASIGNACIONES, 'crear');
      res.json(await sugerencias(deps.db, id, franjas, alc));
    },
  );

  return router;
}

/** Fase 2 · D2. Asignaciones, tramos y cronograma (RF-D22 a RF-D25, RF-D27, RF-D30). */
export function rutasAsignacionesDai(deps: Deps): Router {
  const router = Router();
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const puede = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_ASIGNACIONES, accion);
  const alcance = (req: Request, accion: Accion, recurso: string = RECURSOS.DAI_ASIGNACIONES) =>
    alcanceAsignaciones(deps, req, recurso, accion);

  /** Puede hacer `accion` sobre esta asignación (con alcance propio, si es de su ámbito). */
  async function puedeSobre(req: Request, id: string, recurso: string, accion: Accion) {
    if (!(await tieneAlcance(deps, req, recurso, accion))) return false;
    try {
      await asignacionVisible(deps.db, id, await alcance(req, accion, recurso));
      return true;
    } catch {
      return false;
    }
  }

  router.use(autenticar(deps), exigirCsrf, sinCache);

  router.get('/', puede('ver'), async (req, res) => {
    const filtros = validar(listarAsignacionesQuerySchema, req.query);
    res.json(await listarAsignaciones(deps.db, filtros, await alcance(req, 'ver')));
  });

  /** RF-D23: advertencias de un DAI con un cronograma, sin guardar nada. */
  router.post(
    '/validar',
    exigirAlgunPermiso(deps, PORTALES.DAI, [
      [RECURSOS.DAI_ASIGNACIONES, 'crear'],
      [RECURSOS.DAI_ASIGNACIONES, 'editar'],
      [RECURSOS.DAI_CRONOGRAMA, 'editar'],
    ]),
    async (req, res) => {
      const datos = validar(validarAsignacionSchema, req.body);
      res.json({ advertencias: await advertenciasDe(deps.db, datos) });
    },
  );

  /** RF-D07: tramos de un DAI. Con alcance propio, el suyo o el de los integrantes de sus equipos. */
  router.get('/historial/:profesionalId', puede('ver'), async (req, res) => {
    const profesionalId = validar(idSchema, req.params.profesionalId);
    const alc = await alcance(req, 'ver');
    if (!profesionalEnAlcance(alc, profesionalId)) throw prohibido();
    res.json(await historialDai(deps.db, profesionalId, alc));
  });

  router.post('/', puede('crear'), async (req, res) => {
    const datos = validar(crearAsignacionSchema, req.body);
    const id = await crearAsignacion(deps.db, datos, actor(req), await alcance(req, 'crear'));
    res.status(201).json({ id });
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const alc = await alcance(req, 'ver');
    await asignacionVisible(deps.db, id, alc);
    const [puedeEditar, puedeCerrar, puedeCambiarCronograma] = await Promise.all([
      puedeSobre(req, id, RECURSOS.DAI_ASIGNACIONES, 'editar'),
      puedeSobre(req, id, RECURSOS.DAI_ASIGNACIONES, 'archivar'),
      puedeSobre(req, id, RECURSOS.DAI_CRONOGRAMA, 'editar'),
    ]);
    res.json(
      await obtenerAsignacion(deps.db, id, alc, {
        puedeEditar,
        puedeCerrar,
        puedeCambiarCronograma,
      }),
    );
  });

  /** RF-D24 · RN-D10: reemplazar = editar. */
  router.post('/:id/reemplazar', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const alc = await alcance(req, 'editar');
    await asignacionVisible(deps.db, id, alc);
    await reemplazarDai(deps.db, id, validar(reemplazarDaiSchema, req.body), actor(req), alc);
    res.status(204).end();
  });

  /** RF-D25 · RN-D11: cerrar = archivar. */
  router.post('/:id/cerrar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await asignacionVisible(deps.db, id, await alcance(req, 'archivar'));
    await cerrarAsignacion(deps.db, id, validar(cerrarAsignacionSchema, req.body), actor(req));
    res.status(204).end();
  });

  /** RF-D30: el cronograma se cambia con `dai_cronograma.editar`. */
  router.put(
    '/:id/cronograma',
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_CRONOGRAMA, 'editar'),
    async (req, res) => {
      const id = validar(idSchema, req.params.id);
      await asignacionVisible(deps.db, id, await alcance(req, 'editar', RECURSOS.DAI_CRONOGRAMA));
      await cambiarCronograma(deps.db, id, validar(cambiarCronogramaSchema, req.body), actor(req));
      res.status(204).end();
    },
  );

  return router;
}
