import {
  agregarParticipanteSchema,
  ausenteSchema,
  cancelarTurnoSchema,
  crearTurnoSchema,
  editarTurnoSchema,
  finalizarTurnoSchema,
  horariosLibresQuerySchema,
  listarTurnosQuerySchema,
  llegadaSchema,
  PORTALES,
  quitarParticipanteSchema,
  RECURSOS,
  reprogramarTurnoSchema,
  type Accion,
  type ParametrosAgenda,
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
  horarioDelCentro,
  intervaloDeAgenda,
  listarTiposTurno,
} from '../configuracion/configuracion.service';
import { subordinadosCon } from '../equipos/equipos.service';
import { idsDePacientesPropios } from '../pacientes/alcance';
import { profesionalesDelAlcance } from '../profesionales/profesionales.service';
import { listarLugares } from './lugares.service';
import { horariosLibres } from './reglas.service';
import {
  agregarParticipante,
  cancelarTurno,
  crearTurnos,
  detalleTurno,
  editarTurno,
  finalizarTurno,
  iniciarAtencion,
  listarTurnos,
  quitarParticipante,
  registrarAusencia,
  registrarLlegada,
  reprogramarTurno,
  type FiltroProfesionales,
} from './turnos.service';

const idSchema = z.uuid('Identificador inválido');

/**
 * Alcance por profesional: "todos" o "propio" (su agenda y, si lidera equipos, la de sus integrantes; D-045;
 * para ver, también la de quienes le reportan, RF-62).
 * El permiso en sí ya lo validó `exigirPermiso`.
 */
async function filtroProfesionales(
  deps: Deps,
  req: Request,
  recurso: string,
  accion: Accion,
): Promise<FiltroProfesionales> {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
  const alcance = portal ? alcanceDe(portal, recurso, accion) : null;
  if (alcance === 'todos') return null;
  if (alcance !== 'propio') throw prohibido();
  const { propio, equipo } = await profesionalesDelAlcance(deps.db, req.auth!.usuario.id);
  // RF-62: un superior ve la agenda de quienes le reportan si el equipo lo permite (RN-20: con agenda.ver).
  const supervisados =
    accion === 'ver'
      ? (await subordinadosCon(deps.db, req.auth!.usuario.id, 'VER_AGENDA')).map(
          (s) => s.profesionalId,
        )
      : [];
  return [...new Set([...(propio ? [propio] : []), ...equipo, ...supervisados])];
}

async function alcanceDeAlta(deps: Deps, req: Request, accion: Accion) {
  const profesionales = await filtroProfesionales(deps, req, RECURSOS.AGENDA, accion);
  return {
    profesionales,
    pacientes: profesionales ? await idsDePacientesPropios(deps.db, req.auth!.usuario.id) : null,
  };
}

/** Parámetros de la agenda y horarios libres (CU-07). */
export function rutasAgenda(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf);
  const ver = exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.AGENDA, 'ver');

  router.get('/parametros', ver, async (_req, res) => {
    const [horarioCentro, intervaloMinutos, tipos, lugares] = await Promise.all([
      horarioDelCentro(deps.db),
      intervaloDeAgenda(deps.db),
      listarTiposTurno(deps.db, true),
      listarLugares(deps.db, true),
    ]);
    const parametros: ParametrosAgenda = {
      horarioCentro,
      intervaloMinutos,
      tiposTurno: tipos.map((t) => ({
        id: t.id,
        nombre: t.nombre,
        grupal: t.grupal,
        esEvaluacion: t.esEvaluacion,
        duracionMinutos: t.duracionMinutos,
        cupoMaximo: t.cupoMaximo,
      })),
      lugares,
    };
    res.json(parametros);
  });

  router.get('/horarios-libres', ver, async (req, res) => {
    const q = validar(horariosLibresQuerySchema, req.query);
    const filtro = await filtroProfesionales(deps, req, RECURSOS.AGENDA, 'ver');
    if (filtro && !filtro.includes(q.profesionalId)) throw prohibido();
    res.json(
      await horariosLibres(deps.db, {
        ...q,
        excluir: q.excluirTurnoId ? [q.excluirTurnoId] : [],
      }),
    );
  });

  return router;
}

/** RF-40 a RF-49: turnos, series, cambios y check-in. */
export function rutasTurnos(deps: Deps): Router {
  const router = Router();
  const agenda = (accion: Accion) => exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.AGENDA, accion);
  const asistencia = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.ASISTENCIA, accion);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  const filtro = (req: Request, recurso: string, accion: Accion) =>
    filtroProfesionales(deps, req, recurso, accion);

  router.use(autenticar(deps), exigirCsrf);

  router.get('/', agenda('ver'), async (req, res) => {
    const q = validar(listarTurnosQuerySchema, req.query);
    res.json(await listarTurnos(deps.db, q, await filtro(req, RECURSOS.AGENDA, 'ver')));
  });

  router.get('/:id', agenda('ver'), async (req, res) => {
    res.json(
      await detalleTurno(
        deps.db,
        validar(idSchema, req.params.id),
        await filtro(req, RECURSOS.AGENDA, 'ver'),
      ),
    );
  });

  router.post('/', agenda('crear'), async (req, res) => {
    const datos = validar(crearTurnoSchema, req.body);
    res
      .status(201)
      .json(await crearTurnos(deps.db, datos, actor(req), await alcanceDeAlta(deps, req, 'crear')));
  });

  router.patch('/:id', agenda('editar'), async (req, res) => {
    const cantidad = await editarTurno(
      deps.db,
      validar(idSchema, req.params.id),
      validar(editarTurnoSchema, req.body),
      actor(req),
      await filtro(req, RECURSOS.AGENDA, 'editar'),
    );
    res.json({ cantidad });
  });

  router.post('/:id/reprogramar', agenda('editar'), async (req, res) => {
    const ids = await reprogramarTurno(
      deps.db,
      validar(idSchema, req.params.id),
      validar(reprogramarTurnoSchema, req.body),
      actor(req),
      await filtro(req, RECURSOS.AGENDA, 'editar'),
    );
    res.json({ ids });
  });

  router.post('/:id/cancelar', agenda('archivar'), async (req, res) => {
    const cantidad = await cancelarTurno(
      deps.db,
      validar(idSchema, req.params.id),
      validar(cancelarTurnoSchema, req.body),
      actor(req),
      await filtro(req, RECURSOS.AGENDA, 'archivar'),
    );
    res.json({ cantidad });
  });

  router.post('/:id/participantes', agenda('editar'), async (req, res) => {
    const datos = validar(agregarParticipanteSchema, req.body);
    await agregarParticipante(
      deps.db,
      validar(idSchema, req.params.id),
      datos.pacienteId,
      datos.coberturaId,
      actor(req),
      await alcanceDeAlta(deps, req, 'editar'),
    );
    res.status(204).end();
  });

  router.post('/:id/participantes/:pacienteId/quitar', agenda('editar'), async (req, res) => {
    await quitarParticipante(
      deps.db,
      validar(idSchema, req.params.id),
      validar(idSchema, req.params.pacienteId),
      validar(quitarParticipanteSchema, req.body).motivo,
      actor(req),
      await filtro(req, RECURSOS.AGENDA, 'editar'),
    );
    res.status(204).end();
  });

  router.post('/:id/llegada', asistencia('crear'), async (req, res) => {
    await registrarLlegada(
      deps.db,
      validar(idSchema, req.params.id),
      validar(llegadaSchema, req.body ?? {}).pacienteId,
      actor(req),
      await filtro(req, RECURSOS.ASISTENCIA, 'crear'),
    );
    res.status(204).end();
  });

  router.post('/:id/iniciar', asistencia('editar'), async (req, res) => {
    await iniciarAtencion(
      deps.db,
      validar(idSchema, req.params.id),
      actor(req),
      await filtro(req, RECURSOS.ASISTENCIA, 'editar'),
    );
    res.status(204).end();
  });

  router.post('/:id/finalizar', asistencia('editar'), async (req, res) => {
    await finalizarTurno(
      deps.db,
      validar(idSchema, req.params.id),
      validar(finalizarTurnoSchema, req.body ?? {}),
      actor(req),
      await filtro(req, RECURSOS.ASISTENCIA, 'editar'),
    );
    res.status(204).end();
  });

  router.post('/:id/ausente', asistencia('editar'), async (req, res) => {
    await registrarAusencia(
      deps.db,
      validar(idSchema, req.params.id),
      validar(ausenteSchema, req.body).conAviso,
      actor(req),
      await filtro(req, RECURSOS.ASISTENCIA, 'editar'),
    );
    res.status(204).end();
  });

  return router;
}
