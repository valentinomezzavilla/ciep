import {
  actualizarEspecialidadSchema,
  actualizarProfesionalSchema,
  crearEspecialidadSchema,
  crearLicenciaSchema,
  crearProfesionalSchema,
  listarProfesionalesQuerySchema,
  PORTALES,
  RECURSOS,
  reemplazarDisponibilidadSchema,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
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
import { subordinadosCon } from '../equipos/equipos.service';
import {
  actualizarEspecialidad,
  actualizarProfesional,
  anularLicencia,
  cambiarEstadoProfesional,
  crearEspecialidad,
  crearLicencia,
  crearProfesional,
  profesionalesDelAlcance,
  listarEspecialidades,
  listarLicencias,
  listarProfesionales,
  obtenerDisponibilidad,
  obtenerProfesional,
  reemplazarDisponibilidad,
} from './profesionales.service';

const idSchema = z.uuid('Identificador inválido');

/**
 * Profesionales (RF-10 a RF-13). Quien tiene `profesionales.ver` ve la ficha completa; quien solo tiene
 * `profesionales_datos_basicos.ver` (Administrativo) ve nombre, tipo, estado y especialidades.
 */
export function rutasProfesionales(deps: Deps): Router {
  const router = Router();
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.PROFESIONALES, accion);
  const verCompletoOBasico = exigirAlgunPermiso(deps, PORTALES.CENTRO, [
    [RECURSOS.PROFESIONALES, 'ver'],
    [RECURSOS.PROFESIONALES_DATOS_BASICOS, 'ver'],
  ]);

  async function portalDe(req: Request) {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
    if (!portal) throw prohibido('PORTAL_NO_HABILITADO', 'No tenés acceso a este portal');
    return portal;
  }
  /**
   * D-045: con alcance "todos" se ve y edita cualquier ficha. Con "propio", la ficha propia se ve
   * completa y solo se edita el contacto; las de los integrantes de los equipos que lidera, completas.
   */
  async function sobreFicha(req: Request, id?: string) {
    const portal = await portalDe(req);
    const ver = alcanceDe(portal, RECURSOS.PROFESIONALES, 'ver');
    const editar = alcanceDe(portal, RECURSOS.PROFESIONALES, 'editar');
    const alcance =
      (ver === 'propio' || editar === 'propio') && id
        ? await profesionalesDelAlcance(deps.db, req.auth!.usuario.id)
        : { propio: null, equipo: [] as string[] };
    const enEquipo = !!id && alcance.equipo.includes(id);
    const esPropia = !!id && alcance.propio === id;
    const completo = ver === 'todos' || (ver === 'propio' && (enEquipo || esPropia));
    const edicion: 'TOTAL' | 'CONTACTO' | null =
      editar === 'todos' || (editar === 'propio' && enEquipo)
        ? 'TOTAL'
        : editar === 'propio' && esPropia
          ? 'CONTACTO'
          : null;
    return { completo, edicion };
  }
  async function veCompleto(req: Request) {
    return alcanceDe(await portalDe(req), RECURSOS.PROFESIONALES, 'ver') === 'todos';
  }
  /** Disponibilidad, licencias y catálogo exigen edición total sobre esa ficha (o alcance "todos"). */
  async function exigirEdicionTotal(req: Request, id?: string) {
    if ((await sobreFicha(req, id)).edicion !== 'TOTAL') throw prohibido();
  }
  /**
   * Licencias (RF-12): con edición total o, por RF-62, como superior del integrante en un equipo con
   * "registrar su licencia" permitido. RN-20: siempre con permiso de editar profesionales en el rol.
   */
  async function puedeLicencias(req: Request, id: string) {
    if ((await sobreFicha(req, id)).edicion === 'TOTAL') return true;
    if (!alcanceDe(await portalDe(req), RECURSOS.PROFESIONALES, 'editar')) return false;
    const subs = await subordinadosCon(deps.db, req.auth!.usuario.id, 'APROBAR_LICENCIA');
    return subs.some((s) => s.profesionalId === id);
  }
  async function exigirLicencias(req: Request, id: string) {
    if (!(await puedeLicencias(req, id))) throw prohibido();
  }
  async function detalle(req: Request, id: string) {
    const permisos = await sobreFicha(req, id);
    return {
      ...(await obtenerProfesional(deps.db, id, permisos.completo)),
      edicion: permisos.edicion,
      licencias: await puedeLicencias(req, id),
    };
  }

  router.use(autenticar(deps), exigirCsrf);

  // ---- especialidades (catálogo)
  router.get('/especialidades', verCompletoOBasico, async (req, res) => {
    res.json(await listarEspecialidades(deps.db, { soloActivas: req.query.todas !== '1' }));
  });
  router.post('/especialidades', puede('crear'), async (req, res) => {
    const { nombre } = validar(crearEspecialidadSchema, req.body);
    res.status(201).json(await crearEspecialidad(deps.db, nombre, actor(req)));
  });
  router.patch('/especialidades/:id', puede('editar'), async (req, res) => {
    await exigirEdicionTotal(req);
    const id = validar(idSchema, req.params.id);
    res.json(
      await actualizarEspecialidad(
        deps.db,
        id,
        validar(actualizarEspecialidadSchema, req.body),
        actor(req),
      ),
    );
  });

  // ---- fichas
  router.get('/', verCompletoOBasico, async (req, res) => {
    const filtros = validar(listarProfesionalesQuerySchema, req.query);
    res.json(await listarProfesionales(deps.db, filtros, await veCompleto(req)));
  });

  router.get('/:id', verCompletoOBasico, async (req, res) => {
    res.json(await detalle(req, validar(idSchema, req.params.id)));
  });

  router.post('/', puede('crear'), async (req, res) => {
    res
      .status(201)
      .json(await crearProfesional(deps.db, validar(crearProfesionalSchema, req.body), actor(req)));
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const cambios = validar(actualizarProfesionalSchema, req.body);
    const { edicion } = await sobreFicha(req, id);
    if (!edicion) throw prohibido();
    // El líder edita la ficha de su equipo, pero el vínculo con usuarios queda para quien tiene "todos".
    if (
      cambios.usuarioId !== undefined &&
      alcanceDe(await portalDe(req), RECURSOS.PROFESIONALES, 'editar') !== 'todos'
    )
      throw prohibido();
    await actualizarProfesional(deps.db, id, cambios, actor(req), {
      soloContacto: edicion === 'CONTACTO',
    });
    res.json(await detalle(req, id));
  });

  router.post('/:id/archivar', puede('archivar'), async (req, res) => {
    res.json(
      await cambiarEstadoProfesional(
        deps.db,
        validar(idSchema, req.params.id),
        false,
        actor(req),
      ).then((p) => detalle(req, p.id)),
    );
  });
  router.post('/:id/reactivar', puede('archivar'), async (req, res) => {
    res.json(
      await cambiarEstadoProfesional(
        deps.db,
        validar(idSchema, req.params.id),
        true,
        actor(req),
      ).then((p) => detalle(req, p.id)),
    );
  });

  // ---- disponibilidad semanal (RF-11)
  router.get('/:id/disponibilidad', verCompletoOBasico, async (req, res) => {
    res.json(await obtenerDisponibilidad(deps.db, validar(idSchema, req.params.id)));
  });
  router.put('/:id/disponibilidad', puede('editar'), async (req, res) => {
    await exigirEdicionTotal(req, validar(idSchema, req.params.id));
    const id = validar(idSchema, req.params.id);
    const { franjas } = validar(reemplazarDisponibilidadSchema, req.body);
    res.json(await reemplazarDisponibilidad(deps.db, id, franjas, actor(req)));
  });

  // ---- licencias y excepciones (RF-12)
  router.get('/:id/licencias', verCompletoOBasico, async (req, res) => {
    res.json(
      await listarLicencias(deps.db, validar(idSchema, req.params.id), {
        incluirAnuladas: req.query.anuladas === '1',
      }),
    );
  });
  router.post('/:id/licencias', puede('editar'), async (req, res) => {
    await exigirLicencias(req, validar(idSchema, req.params.id));
    const id = validar(idSchema, req.params.id);
    res
      .status(201)
      .json(await crearLicencia(deps.db, id, validar(crearLicenciaSchema, req.body), actor(req)));
  });
  router.post('/:id/licencias/:licenciaId/anular', puede('editar'), async (req, res) => {
    await exigirLicencias(req, validar(idSchema, req.params.id));
    await anularLicencia(
      deps.db,
      validar(idSchema, req.params.id),
      validar(idSchema, req.params.licenciaId),
      actor(req),
    );
    res.status(204).end();
  });

  return router;
}
