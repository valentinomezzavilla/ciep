import {
  actualizarContactoInstitucionSchema,
  actualizarInstitucionSchema,
  actualizarZonaSchema,
  archivarConMotivoSchema,
  crearContactoInstitucionSchema,
  crearInstitucionRapidaSchema,
  crearInstitucionSchema,
  crearRequisitoInstitucionSchema,
  crearZonaSchema,
  listarInstitucionesQuerySchema,
  opcionesInstitucionQuerySchema,
  PORTALES,
  RECURSOS,
  type Accion,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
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
import {
  actualizarContacto,
  actualizarInstitucion,
  actualizarZona,
  archivarContacto,
  archivarInstitucion,
  archivarRequisito,
  crearContacto,
  crearInstitucion,
  crearRequisito,
  crearZona,
  listarInstituciones,
  listarZonas,
  obtenerInstitucion,
  opcionesDeInstitucion,
  vinculadosDeInstitucion,
} from './instituciones.service';

import {
  daiDeInstitucion,
  institucionesDelDai,
  pacientesDelDaiEnInstitucion,
} from '../dai-asignaciones/dai-asignaciones.service';
import { daiDelUsuario } from '../dai-directorio/dai-directorio.service';

const idSchema = z.uuid('Identificador inválido');

/**
 * Instituciones del alcance "propio" (RN-D14): las de las asignaciones en las que el DAI del usuario
 * tiene un tramo vigente o por empezar. Sin ficha DAI no hay ninguna (falla cerrado).
 */
export async function institucionesPropias(db: Db, usuarioId: string): Promise<string[]> {
  const dai = await daiDelUsuario(db, usuarioId);
  return dai ? institucionesDelDai(db, dai) : [];
}

/** Fase 2 · D1. Instituciones en el portal DAI (RF-D10 a RF-D14). */
export function rutasInstitucionesDai(deps: Deps): Router {
  const router = Router();
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const puede = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.INSTITUCIONES, accion);

  async function alcance(req: Request, accion: Accion) {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.DAI);
    return portal ? alcanceDe(portal, RECURSOS.INSTITUCIONES, accion) : null;
  }
  /** `null` = todas; un arreglo = solo esas. */
  async function filtro(req: Request, accion: Accion): Promise<string[] | null> {
    const a = await alcance(req, accion);
    if (a === 'todos') return null;
    if (a === 'propio') return institucionesPropias(deps.db, req.auth!.usuario.id);
    throw prohibido();
  }
  async function exigirEnAlcance(req: Request, id: string, accion: Accion) {
    const ids = await filtro(req, accion);
    if (ids && !ids.includes(id)) throw prohibido();
  }

  router.use(autenticar(deps), exigirCsrf);

  router.get('/', puede('ver'), async (req, res) => {
    const filtros = validar(listarInstitucionesQuerySchema, req.query);
    res.json(await listarInstituciones(deps.db, filtros, await filtro(req, 'ver')));
  });

  router.post('/', puede('crear'), async (req, res) => {
    const datos = validar(crearInstitucionSchema, req.body);
    res.status(201).json(await crearInstitucion(deps.db, datos, actor(req)));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'ver');
    res.json(await obtenerInstitucion(deps.db, id));
  });

  // RF-D13. Con alcance propio, el DAI ve solo los pacientes que acompaña ahí y a sí mismo (RN-D14).
  router.get('/:id/vinculados', puede('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    if ((await alcance(req, 'ver')) === 'todos') {
      const vinculados = await vinculadosDeInstitucion(deps.db, id);
      res.json({ ...vinculados, dai: await daiDeInstitucion(deps.db, id) });
      return;
    }
    await exigirEnAlcance(req, id, 'ver');
    const dai = (await daiDelUsuario(deps.db, req.auth!.usuario.id))!;
    res.json({
      pacientes: await pacientesDelDaiEnInstitucion(deps.db, dai, id),
      dai: (await daiDeInstitucion(deps.db, id)).filter((d) => d.id === dai),
    });
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'editar');
    const cambios = validar(actualizarInstitucionSchema, req.body);
    res.json(await actualizarInstitucion(deps.db, id, cambios, actor(req)));
  });

  router.post('/:id/archivar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'archivar');
    const { motivo } = validar(archivarConMotivoSchema, req.body);
    res.json(await archivarInstitucion(deps.db, id, motivo, actor(req)));
  });

  router.post('/:id/reactivar', puede('archivar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'archivar');
    res.json(await archivarInstitucion(deps.db, id, null, actor(req)));
  });

  // ---- contactos (RF-D11) y requisitos (RF-D12): parte de la edición de la institución
  router.post('/:id/contactos', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'editar');
    const datos = validar(crearContactoInstitucionSchema, req.body);
    res.status(201).json(await crearContacto(deps.db, id, datos, actor(req)));
  });
  router.patch('/:id/contactos/:contactoId', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'editar');
    const cambios = validar(actualizarContactoInstitucionSchema, req.body);
    res.json(
      await actualizarContacto(
        deps.db,
        id,
        validar(idSchema, req.params.contactoId),
        cambios,
        actor(req),
      ),
    );
  });
  router.post('/:id/contactos/:contactoId/archivar', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'editar');
    await archivarContacto(deps.db, id, validar(idSchema, req.params.contactoId), actor(req));
    res.status(204).end();
  });
  router.post('/:id/requisitos', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'editar');
    const { descripcion } = validar(crearRequisitoInstitucionSchema, req.body);
    res.status(201).json(await crearRequisito(deps.db, id, descripcion, actor(req)));
  });
  router.post('/:id/requisitos/:requisitoId/archivar', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    await exigirEnAlcance(req, id, 'editar');
    await archivarRequisito(deps.db, id, validar(idSchema, req.params.requisitoId), actor(req));
    res.status(204).end();
  });

  return router;
}

/** Catálogo de zonas en el portal DAI: lo leen el directorio y las instituciones; lo edita Configuración. */
export function rutasZonasDai(deps: Deps): Router {
  const router = Router();
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const editar = exigirPermiso(deps, PORTALES.DAI, RECURSOS.CONFIGURACION, 'editar');
  router.use(autenticar(deps), exigirCsrf);

  router.get(
    '/',
    exigirAlgunPermiso(deps, PORTALES.DAI, [
      [RECURSOS.DAI_DIRECTORIO, 'ver'],
      [RECURSOS.INSTITUCIONES, 'ver'],
      [RECURSOS.CONFIGURACION, 'ver'],
    ]),
    async (req, res) => {
      res.json(await listarZonas(deps.db, { soloActivas: req.query.todas !== '1' }));
    },
  );
  router.post('/', editar, async (req, res) => {
    const { nombre } = validar(crearZonaSchema, req.body);
    res.status(201).json(await crearZona(deps.db, nombre, actor(req)));
  });
  router.patch('/:id', editar, async (req, res) => {
    const id = validar(idSchema, req.params.id);
    res.json(
      await actualizarZona(deps.db, id, validar(actualizarZonaSchema, req.body), actor(req)),
    );
  });
  return router;
}

/**
 * Portal CENTRO: la ficha del paciente elige una institución registrada (ajuste de la Fase 2, AD-D08).
 * Las opciones las ve quien puede cargar o editar pacientes; el alta rápida (solo el nombre) exige
 * además `instituciones.crear`.
 */
export function rutasInstitucionesCentro(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf);

  router.get(
    '/opciones',
    exigirAlgunPermiso(deps, PORTALES.CENTRO, [
      [RECURSOS.PACIENTES, 'crear'],
      [RECURSOS.PACIENTES, 'editar'],
    ]),
    async (req, res) => {
      const { q } = validar(opcionesInstitucionQuerySchema, req.query);
      res.json(await opcionesDeInstitucion(deps.db, q));
    },
  );

  router.post(
    '/rapida',
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.INSTITUCIONES, 'crear'),
    async (req, res) => {
      const { nombre } = validar(crearInstitucionRapidaSchema, req.body);
      const i = await crearInstitucion(
        deps.db,
        { nombre, tipo: 'SIN_CLASIFICAR' },
        actorDe(req, PORTALES.CENTRO),
      );
      res.status(201).json({ id: i.id, nombre: i.nombre, tipo: i.tipo });
    },
  );

  return router;
}
