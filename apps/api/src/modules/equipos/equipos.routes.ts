import {
  crearEquipoSchema,
  editarEquipoSchema,
  PORTALES,
  reasignarPacienteSchema,
  RECURSOS,
  type Accion,
  type EquipoDetalle,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import {
  archivarEquipo,
  crearEquipo,
  detalleEquipo,
  editarEquipo,
  lideraEquipo,
  listarEquipos,
  organigramaCentro,
  pacientesReasignables,
  pacientesSupervisados,
  reasignarPaciente,
} from './equipos.service';

const idSchema = z.uuid('Identificador inválido');

/** Equipos, jerarquía y organigrama (RF-60 a RF-63, RN-19, RN-20), montado en /equipos. */
export function rutasEquipos(deps: Deps) {
  const r = Router();
  const puede = (accion: Accion) => exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.EQUIPOS, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  async function alcance(req: Request, recurso: string, accion: Accion) {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
    return portal ? alcanceDe(portal, recurso, accion) : null;
  }
  r.use(autenticar(deps), exigirCsrf);

  r.get('/', puede('ver'), async (req, res) => {
    const { archivados } = validar(
      z.object({ archivados: z.enum(['0', '1']).default('0') }),
      req.query,
    );
    res.json(await listarEquipos(deps.db, req.auth!.usuario.id, archivados === '1'));
  });

  r.get('/organigrama', puede('ver'), async (_req, res) => {
    res.json(await organigramaCentro(deps.db));
  });

  /** RF-62: pacientes de quienes le reportan al usuario, según las acciones y su rol (RN-20). */
  r.get('/supervision', puede('ver'), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(
      await pacientesSupervisados(deps.db, req.auth!.usuario.id, {
        verHistorial: !!(await alcance(req, RECURSOS.HISTORIAL_CLINICO, 'ver')),
        reasignar: !!(await alcance(req, RECURSOS.ADMISIONES, 'editar')),
      }),
    );
  });

  r.get('/:id', puede('ver'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const usuarioId = req.auth!.usuario.id;
    const detalle = await detalleEquipo(deps.db, id, usuarioId);
    const editar = await alcance(req, RECURSOS.EQUIPOS, 'editar');
    const admisiones = await alcance(req, RECURSOS.ADMISIONES, 'editar');
    const lider = await lideraEquipo(deps.db, usuarioId, id);
    const activo = detalle.estado === 'ACTIVO';
    const puede: EquipoDetalle['puede'] = {
      editarTodo: activo && editar === 'todos',
      editarJerarquia: activo && (editar === 'todos' || (editar === 'propio' && lider)),
      archivar: activo && !!(await alcance(req, RECURSOS.EQUIPOS, 'archivar')),
      reasignar: activo && (admisiones === 'todos' || (!!admisiones && lider)),
    };
    res.json({ ...detalle, puede } satisfies EquipoDetalle);
  });

  /** Pacientes de los integrantes para reasignar (datos mínimos). RN-20: exige editar admisiones. */
  r.get(
    '/:id/pacientes',
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.ADMISIONES, 'editar'),
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const a = await alcance(req, RECURSOS.ADMISIONES, 'editar');
      res.json(
        await pacientesReasignables(
          deps.db,
          validar(idSchema, req.params.id),
          req.auth!.usuario.id,
          a === 'todos' ? 'todos' : 'propio',
        ),
      );
    },
  );

  r.post('/', puede('crear'), async (req, res) => {
    res
      .status(201)
      .json(await crearEquipo(deps.db, validar(crearEquipoSchema, req.body), actor(req)));
  });

  /** Con alcance "propio", solo el Líder del equipo y solo la jerarquía (D-050). */
  r.put('/:id', puede('editar'), async (req, res) => {
    const id = validar(idSchema, req.params.id);
    const editar = await alcance(req, RECURSOS.EQUIPOS, 'editar');
    const soloJerarquia = editar !== 'todos';
    if (soloJerarquia && !(await lideraEquipo(deps.db, req.auth!.usuario.id, id)))
      throw prohibido();
    await editarEquipo(
      deps.db,
      id,
      validar(editarEquipoSchema, req.body),
      actor(req),
      soloJerarquia,
    );
    res.status(204).end();
  });

  r.post('/:id/archivar', puede('archivar'), async (req, res) => {
    await archivarEquipo(deps.db, validar(idSchema, req.params.id), actor(req));
    res.status(204).end();
  });

  /** RF-62: reasignar un paciente entre integrantes. RN-20: exige editar admisiones en el rol. */
  r.post(
    '/:id/reasignar',
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.ADMISIONES, 'editar'),
    async (req, res) => {
      const id = validar(idSchema, req.params.id);
      const a = await alcance(req, RECURSOS.ADMISIONES, 'editar');
      res
        .status(201)
        .json(
          await reasignarPaciente(
            deps.db,
            id,
            validar(reasignarPacienteSchema, req.body),
            actor(req),
            a === 'todos' ? 'todos' : 'propio',
          ),
        );
    },
  );

  return r;
}
