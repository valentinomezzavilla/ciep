import { Router, type Request } from 'express';
import { z } from 'zod';
import {
  asignarPacienteSchema,
  cambiarAdmisionSchema,
  crearAdmisionSchema,
  PORTALES,
} from '@ciep/shared';
import { sql } from 'kysely';
import { actorDe, auditar } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { ErrorApp, noEncontrado, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import { agregarVersionPlan, planInicialDeAdmision } from '../historial/historial.service';
import { idsDePacientesPropios } from '../pacientes/alcance';
import {
  bloquearPaciente,
  cambiarEstado,
  crearAdmision,
  detalleAdmision,
  listarAdmisiones,
} from './admisiones.service';

export function rutasAdmisiones(deps: Deps) {
  const r = Router();
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const id = (v: unknown) => validar(z.uuid(), v);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  const puede = (recurso: string, accion: 'ver' | 'crear' | 'editar') =>
    exigirPermiso(deps, PORTALES.CENTRO, recurso, accion);
  async function propios(req: Request, recurso: string, accion: string) {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO)!;
    return alcanceDe(portal, recurso, accion) === 'todos'
      ? null
      : idsDePacientesPropios(deps.db, req.auth!.usuario.id);
  }
  async function autorizarPaciente(
    req: Request,
    pacienteId: string,
    recurso: string,
    accion: string,
  ) {
    const filtro = await propios(req, recurso, accion);
    if (filtro && !filtro.includes(pacienteId)) throw noEncontrado('No se encontró el paciente');
  }
  async function admision(req: Request, accion: string, recurso = 'admisiones') {
    const admisionId = id(req.params.id);
    const fila = await deps.db
      .selectFrom('admision')
      .select('paciente_id')
      .where('id', '=', admisionId)
      .executeTakeFirst();
    if (!fila) throw noEncontrado('No se encontró la admisión');
    await autorizarPaciente(req, fila.paciente_id, recurso, accion);
    return { admisionId, pacienteId: fila.paciente_id };
  }
  r.use(autenticar(deps), exigirCsrf);
  r.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  r.get('/caseload/:profesionalId', puede('admisiones', 'ver'), async (req, res) => {
    const filtro = await propios(req, 'admisiones', 'ver');
    let q = deps.db
      .selectFrom('asignacion_paciente as a')
      .innerJoin('persona as p', 'p.id', 'a.paciente_id')
      .select([
        'a.id',
        'a.paciente_id as pacienteId',
        'p.nombre',
        'p.apellido',
        'a.desde',
        'a.hasta',
        'a.equipo_id as equipoId',
      ])
      .where('a.profesional_id', '=', id(req.params.profesionalId));
    if (filtro?.length === 0) {
      res.json([]);
      return;
    }
    if (filtro) q = q.where('a.paciente_id', 'in', filtro);
    res.json(await q.orderBy('a.desde', 'desc').limit(200).execute());
  });
  r.get('/equipos', puede('admisiones', 'ver'), async (_req, res) => {
    res.json(
      await deps.db.selectFrom('equipo').select(['id', 'nombre']).orderBy('nombre').execute(),
    );
  });
  r.post('/equipos', puede('equipos', 'crear'), async (req, res) => {
    // RF-27: composición inicial; la administración completa del equipo queda para la Etapa 8.
    const d = validar(
      z
        .object({
          nombre: z.string().trim().min(2).max(100),
          profesionalIds: z
            .array(z.uuid())
            .min(1)
            .max(50)
            .refine((ids) => new Set(ids).size === ids.length),
          /** D-045: integrante que coordina el equipo (amplía su alcance "propio" al equipo). */
          liderId: z.uuid().optional(),
        })
        .refine((e) => !e.liderId || e.profesionalIds.includes(e.liderId), {
          message: 'El líder tiene que ser integrante del equipo',
          path: ['liderId'],
        }),
      req.body,
    );
    const equipo = await deps.db.transaction().execute(async (trx) => {
      const profesionales = await trx
        .selectFrom('profesional')
        .select('persona_id')
        .where('persona_id', 'in', d.profesionalIds)
        .where('estado', '=', 'ACTIVO')
        .where('tipo', '!=', 'DAI')
        .execute();
      if (profesionales.length !== d.profesionalIds.length)
        throw new ErrorApp(
          409,
          'EQUIPO_INVALIDO',
          'Todos los integrantes deben ser profesionales activos de Centro',
        );
      const e = await trx
        .insertInto('equipo')
        .values({ nombre: d.nombre, creado_por: actor(req).usuarioId! })
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('integrante_equipo')
        .values(
          d.profesionalIds.map((profesional_id) => ({
            equipo_id: e.id,
            profesional_id,
            es_lider: profesional_id === d.liderId,
          })),
        )
        .execute();
      await auditar(trx, {
        accion: 'ASIGNACION_CREADA',
        actor: actor(req),
        recurso: 'equipos',
        recursoId: e.id,
        detalle: { profesionalIds: d.profesionalIds, liderId: d.liderId ?? null },
      });
      return e;
    });
    res.status(201).json(equipo);
  });
  r.get('/', puede('admisiones', 'ver'), async (req, res) => {
    const { espera } = validar(z.object({ espera: z.enum(['0', '1']).default('0') }), req.query);
    res.json(
      await listarAdmisiones(deps.db, await propios(req, 'admisiones', 'ver'), espera === '1'),
    );
  });
  r.post('/', puede('admisiones', 'crear'), async (req, res) => {
    const d = validar(crearAdmisionSchema, req.body);
    await autorizarPaciente(req, d.pacienteId, 'admisiones', 'crear');
    res.status(201).json(await crearAdmision(deps.db, d.pacienteId, d.motivo, actor(req)));
  });
  r.get('/:id', puede('admisiones', 'ver'), async (req, res) => {
    const a = await admision(req, 'ver');
    await auditar(deps.db, {
      accion: 'ADMISION_CONSULTADA',
      actor: actor(req),
      recurso: 'admisiones',
      recursoId: a.admisionId,
      pacienteId: a.pacienteId,
    });
    res.json(await detalleAdmision(deps.db, a.admisionId));
  });
  r.post('/:id/estado', puede('admisiones', 'editar'), async (req, res) => {
    const a = await admision(req, 'editar');
    await cambiarEstado(
      deps.db,
      a.admisionId,
      validar(cambiarAdmisionSchema, req.body),
      actor(req),
    );
    res.status(204).end();
  });
  r.patch('/:id/prioridad', puede('admisiones', 'editar'), async (req, res) => {
    const a = await admision(req, 'editar');
    const { prioridad } = validar(
      z.object({ prioridad: z.number().int().min(1).max(5) }),
      req.body,
    );
    await deps.db.transaction().execute(async (trx) => {
      await bloquearPaciente(trx, a.pacienteId);
      const cambio = await trx
        .updateTable('admision')
        .set({ prioridad })
        .where('id', '=', a.admisionId)
        .where('estado', '=', 'LISTA_ESPERA')
        .returning('id')
        .executeTakeFirst();
      if (!cambio) throw new ErrorApp(409, 'ESTADO_INVALIDO', 'La admisión no está en espera');
      await auditar(trx, {
        accion: 'ADMISION_ESTADO',
        actor: actor(req),
        recurso: 'admisiones',
        recursoId: a.admisionId,
        pacienteId: a.pacienteId,
        detalle: { campos: ['prioridad'] },
      });
    });
    res.status(204).end();
  });
  r.post('/:id/asignaciones', puede('admisiones', 'editar'), async (req, res) => {
    const a = await admision(req, 'editar');
    const d = validar(asignarPacienteSchema, req.body);
    const resultado = await deps.db.transaction().execute(async (trx) => {
      await bloquearPaciente(trx, a.pacienteId);
      const actual = await trx
        .selectFrom('admision')
        .select('estado')
        .where('id', '=', a.admisionId)
        .executeTakeFirstOrThrow();
      if (['ALTA', 'BAJA', 'DERIVACION'].includes(actual.estado))
        throw new ErrorApp(409, 'ADMISION_CERRADA', 'La admisión está cerrada');
      const profesional = await trx
        .selectFrom('profesional')
        .select('tipo')
        .where('persona_id', '=', d.profesionalId)
        .where('estado', '=', 'ACTIVO')
        .executeTakeFirst();
      if (!profesional || profesional.tipo === 'DAI')
        throw new ErrorApp(409, 'PROFESIONAL_INVALIDO', 'Elegí un profesional activo de Centro');
      const duplicada = await trx
        .selectFrom('asignacion_paciente')
        .select('id')
        .where('paciente_id', '=', a.pacienteId)
        .where('profesional_id', '=', d.profesionalId)
        .where('hasta', 'is', null)
        .executeTakeFirst();
      if (duplicada)
        throw new ErrorApp(409, 'ASIGNACION_DUPLICADA', 'Ese profesional ya está asignado');
      const nueva = await trx
        .insertInto('asignacion_paciente')
        .values({
          paciente_id: a.pacienteId,
          profesional_id: d.profesionalId,
          responsable_id: actor(req).usuarioId!,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'ASIGNACION_CREADA',
        actor: actor(req),
        recurso: 'admisiones',
        recursoId: nueva.id,
        pacienteId: a.pacienteId,
        detalle: { profesionalId: d.profesionalId },
      });
      return nueva;
    });
    res.status(201).json(resultado);
  });
  r.post('/:id/asignar-equipo', puede('admisiones', 'editar'), async (req, res) => {
    const a = await admision(req, 'editar');
    const { equipoId } = validar(z.object({ equipoId: z.uuid() }), req.body);
    await deps.db.transaction().execute(async (trx) => {
      await bloquearPaciente(trx, a.pacienteId);
      const actual = await trx
        .selectFrom('admision')
        .select('estado')
        .where('id', '=', a.admisionId)
        .executeTakeFirstOrThrow();
      if (['ALTA', 'BAJA', 'DERIVACION'].includes(actual.estado))
        throw new ErrorApp(409, 'ADMISION_CERRADA', 'La admisión está cerrada');
      const miembros = await trx
        .selectFrom('integrante_equipo as i')
        .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
        .select(['i.profesional_id', 'p.estado', 'p.tipo'])
        .where('i.equipo_id', '=', equipoId)
        .execute();
      if (!miembros.length || miembros.some((p) => p.estado !== 'ACTIVO' || p.tipo === 'DAI'))
        throw new ErrorApp(
          409,
          'EQUIPO_INVALIDO',
          'El equipo debe tener integrantes activos de Centro',
        );
      for (const p of miembros) {
        const existente = await trx
          .selectFrom('asignacion_paciente')
          .select('id')
          .where('paciente_id', '=', a.pacienteId)
          .where('profesional_id', '=', p.profesional_id)
          .where('hasta', 'is', null)
          .executeTakeFirst();
        if (existente)
          throw new ErrorApp(
            409,
            'ASIGNACION_DUPLICADA',
            'Un integrante ya está asignado; finalizá esa asignación antes de asignar el equipo',
          );
      }
      await trx
        .insertInto('asignacion_paciente')
        .values(
          miembros.map((p) => ({
            paciente_id: a.pacienteId,
            profesional_id: p.profesional_id,
            equipo_id: equipoId,
            responsable_id: actor(req).usuarioId!,
          })),
        )
        .execute();
      await auditar(trx, {
        accion: 'ASIGNACION_CREADA',
        actor: actor(req),
        recurso: 'admisiones',
        recursoId: a.admisionId,
        pacienteId: a.pacienteId,
        detalle: { equipoId },
      });
    });
    res.status(204).end();
  });
  r.post(
    '/:id/asignaciones/:asignacionId/finalizar',
    puede('admisiones', 'editar'),
    async (req, res) => {
      const a = await admision(req, 'editar');
      const asignacionId = id(req.params.asignacionId);
      await deps.db.transaction().execute(async (trx) => {
        await bloquearPaciente(trx, a.pacienteId);
        const fila = await trx
          .updateTable('asignacion_paciente')
          .set({ hasta: sql<Date>`now()` })
          .where('id', '=', asignacionId)
          .where('paciente_id', '=', a.pacienteId)
          .where('hasta', 'is', null)
          .returning('id')
          .executeTakeFirst();
        if (!fila) throw noEncontrado('No se encontró la asignación vigente');
        await auditar(trx, {
          accion: 'ASIGNACION_FINALIZADA',
          actor: actor(req),
          recurso: 'admisiones',
          recursoId: asignacionId,
          pacienteId: a.pacienteId,
        });
      });
      res.status(204).end();
    },
  );
  // Etapa 4 (A7) con D-048: el plan inicial es la versión del plan terapéutico que registra la admisión.
  r.post('/:id/plan-inicial', puede('plan_terapeutico', 'crear'), async (req, res) => {
    const a = await admision(req, 'crear', 'plan_terapeutico');
    const d = validar(z.object({ contenido: z.string().trim().min(3).max(4000) }), req.body);
    await deps.db.transaction().execute(async (trx) => {
      await bloquearPaciente(trx, a.pacienteId);
      const existe = await trx
        .selectFrom('version_plan')
        .select('admision_id')
        .where('admision_id', '=', a.admisionId)
        .executeTakeFirst();
      if (existe)
        throw new ErrorApp(
          409,
          'PLAN_EXISTENTE',
          'El plan inicial ya está registrado: los cambios se hacen en el plan terapéutico del historial',
        );
      await agregarVersionPlan(trx, cifrador, {
        pacienteId: a.pacienteId,
        contenido: { resumen: d.contenido, objetivos: [] },
        fechaRevision: null,
        motivo: 'Plan inicial de la admisión',
        admisionId: a.admisionId,
        actor: actor(req),
      });
      await auditar(trx, {
        accion: 'PLAN_INICIAL_CREADO',
        actor: actor(req),
        recurso: 'plan_terapeutico',
        recursoId: a.admisionId,
        pacienteId: a.pacienteId,
      });
    });
    res.status(204).end();
  });
  r.get('/:id/plan-inicial', puede('plan_terapeutico', 'ver'), async (req, res) => {
    const a = await admision(req, 'ver', 'plan_terapeutico');
    const plan = await planInicialDeAdmision(deps.db, cifrador, a.admisionId);
    await auditar(deps.db, {
      accion: 'LECTURA_CLINICA',
      actor: actor(req),
      recurso: 'plan_terapeutico',
      recursoId: a.admisionId,
      pacienteId: a.pacienteId,
    });
    res.json(plan);
  });
  return r;
}
