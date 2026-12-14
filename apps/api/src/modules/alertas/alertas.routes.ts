import {
  cerrarAlertaSchema,
  crearReglaAlertaSchema,
  editarReglaAlertaSchema,
  listarAlertasQuerySchema,
  PORTALES,
  RECURSOS,
  registrarGestionSchema,
  type Accion,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import type { Deps } from '../../core/http/deps';
import { noEncontrado, prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { idsDePacientesPropios } from '../pacientes/alcance';
import {
  cerrarAlerta,
  crearRegla,
  detalleAlerta,
  editarRegla,
  listarAlertas,
  listarReglas,
  registrarGestion,
  resumenAsistencia,
  type FiltroPacientes,
} from './alertas.service';

const idSchema = z.uuid('Identificador inválido');

async function alcance(deps: Deps, req: Request, recurso: string, accion: Accion) {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
  return portal ? alcanceDe(portal, recurso, accion) : null;
}

/** Alcance "propio" de alertas y asistencia: el caseload y los pacientes de los equipos que lidera (RN-15). */
async function filtro(
  deps: Deps,
  req: Request,
  recurso: string,
  accion: Accion,
): Promise<FiltroPacientes> {
  const a = await alcance(deps, req, recurso, accion);
  if (a === 'todos') return null;
  if (a === 'propio') return idsDePacientesPropios(deps.db, req.auth!.usuario.id);
  throw prohibido();
}

async function puedeSobre(
  deps: Deps,
  req: Request,
  recurso: string,
  accion: Accion,
  pacienteId: string,
) {
  const a = await alcance(deps, req, recurso, accion);
  if (a === 'todos') return true;
  if (a !== 'propio') return false;
  return (await idsDePacientesPropios(deps.db, req.auth!.usuario.id)).includes(pacienteId);
}

/** RF-53 a RF-56: panel de alertas, gestiones y cierre. */
export function rutasAlertas(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf);
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const permiso = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.ALERTAS, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);

  router.get('/', permiso('ver'), async (req, res) => {
    const opciones = validar(listarAlertasQuerySchema, req.query);
    res.json(
      await listarAlertas(deps.db, await filtro(deps, req, RECURSOS.ALERTAS, 'ver'), opciones),
    );
  });

  router.get('/:id', permiso('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const paciente = await deps.db
      .selectFrom('alerta')
      .select('paciente_id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!paciente) throw noEncontrado('No se encontró la alerta');
    const p = paciente.paciente_id;
    const puede = {
      gestionar: await puedeSobre(deps, req, RECURSOS.ALERTAS, 'crear', p),
      cerrar: await puedeSobre(deps, req, RECURSOS.ALERTAS, 'editar', p),
      darDeBaja:
        (await puedeSobre(deps, req, RECURSOS.ALERTAS, 'editar', p)) &&
        (await puedeSobre(deps, req, RECURSOS.ADMISIONES, 'editar', p)),
    };
    res.json(
      await detalleAlerta(
        deps.db,
        cifrador,
        id,
        await filtro(deps, req, RECURSOS.ALERTAS, 'ver'),
        actor(req),
        puede,
      ),
    );
  });

  router.post('/:id/gestiones', permiso('crear'), async (req, res) => {
    const datos = validar(registrarGestionSchema, req.body);
    res
      .status(201)
      .json(
        await registrarGestion(
          deps.db,
          cifrador,
          validar(idSchema, req.params.id),
          datos,
          await filtro(deps, req, RECURSOS.ALERTAS, 'crear'),
          actor(req),
        ),
      );
  });

  router.post('/:id/cerrar', permiso('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const datos = validar(cerrarAlertaSchema, req.body);
    const filtroEditar = await filtro(deps, req, RECURSOS.ALERTAS, 'editar');
    if (datos.cierre === 'BAJA_POR_ABANDONO') {
      // La baja cambia la admisión: además hace falta poder editarla para ese paciente.
      const fila = await deps.db
        .selectFrom('alerta')
        .select('paciente_id')
        .where('id', '=', id)
        .executeTakeFirst();
      if (!fila || (filtroEditar && !filtroEditar.includes(fila.paciente_id)))
        throw noEncontrado('No se encontró la alerta');
      if (!(await puedeSobre(deps, req, RECURSOS.ADMISIONES, 'editar', fila.paciente_id)))
        throw prohibido();
    }
    await cerrarAlerta(deps.db, id, datos, filtroEditar, actor(req));
    res.status(204).end();
  });

  return router;
}

/** RF-52 / CU-15: reglas de alerta configurables desde la interfaz. */
export function rutasReglasAlerta(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf);
  const permiso = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.REGLAS_ALERTA, accion);

  router.get('/', permiso('ver'), async (_req, res) => {
    res.json(await listarReglas(deps.db));
  });

  router.post('/', permiso('crear'), async (req, res) => {
    const datos = validar(crearReglaAlertaSchema, req.body);
    res.status(201).json(await crearRegla(deps.db, datos, actorDe(req, PORTALES.CENTRO)));
  });

  router.put('/:id', permiso('editar'), async (req, res) => {
    const datos = validar(editarReglaAlertaSchema, req.body);
    res.json(
      await editarRegla(
        deps.db,
        validar(idSchema, req.params.id),
        datos,
        actorDe(req, PORTALES.CENTRO),
      ),
    );
  });

  return router;
}

/** RF-51: porcentaje de asistencia, racha de faltas y alertas del paciente (panel del paciente, D-046 #2). */
export function rutasAsistenciaPaciente(deps: Deps): Router {
  const router = Router({ mergeParams: true });
  router.use(autenticar(deps), exigirCsrf);

  router.get(
    '/',
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.ASISTENCIA, 'ver'),
    async (req: Request<{ pacienteId: string }>, res) => {
      const pacienteId = validar(idSchema, req.params.pacienteId);
      const permitidos = await filtro(deps, req, RECURSOS.ASISTENCIA, 'ver');
      if (permitidos && !permitidos.includes(pacienteId))
        throw noEncontrado('No se encontró el paciente');
      const conAlertas = await puedeSobre(deps, req, RECURSOS.ALERTAS, 'ver', pacienteId);
      res.json(await resumenAsistencia(deps.db, pacienteId, conAlertas));
    },
  );

  return router;
}
