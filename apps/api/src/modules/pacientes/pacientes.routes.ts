import {
  actualizarCoberturaSchema,
  actualizarPacienteSchema,
  actualizarVinculoSchema,
  archivarPacienteSchema,
  buscarPersonasQuerySchema,
  crearCoberturaSchema,
  crearPacienteSchema,
  crearVinculoSchema,
  duplicadosQuerySchema,
  finalizarSchema,
  listarPacientesQuerySchema,
  PORTALES,
  RECURSOS,
} from '@ciep/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { actorDe, auditar } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { noEncontrado, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirAlgunPermiso,
  exigirCsrf,
  exigirPermiso,
} from '../../core/http/middleware';
import { buscarPersonas } from '../personas/personas.service';
import { filtroDePacientes } from './alcance';
import { actualizarCobertura, crearCobertura, finalizarCobertura } from './coberturas.service';
import {
  actualizarPaciente,
  archivarPaciente,
  crearPaciente,
  listarPacientes,
  obtenerPaciente,
  pacientesConDocumento,
  reactivarPaciente,
} from './pacientes.service';
import { actualizarVinculo, crearVinculo, finalizarVinculo } from './vinculos.service';

const idSchema = z.uuid('Identificador inválido');

/** Pacientes (RF-20 a RF-22, RF-28, RF-29), vínculos (A2) y coberturas (A5). */
export function rutasPacientes(deps: Deps): Router {
  const router = Router();
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  const puede = (accion: 'ver' | 'crear' | 'editar' | 'archivar') =>
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.PACIENTES, accion);

  /**
   * Autoriza el acceso a un paciente según el alcance del permiso (RN-15). Con alcance "propio" un paciente
   * fuera del caseload se responde como inexistente: no se confirma ni que exista.
   */
  async function autorizar(req: Request, accion: 'ver' | 'editar' | 'archivar'): Promise<string> {
    const id = validar(idSchema, req.params.id);
    const filtro = await filtroDePacientes(deps, req, accion);
    if (filtro && !filtro.includes(id)) throw noEncontrado('No se encontró el paciente');
    return id;
  }

  router.use(autenticar(deps), exigirCsrf);

  // ---- RF-28 y búsqueda de personas para vincular
  router.get(
    '/duplicados',
    exigirAlgunPermiso(deps, PORTALES.CENTRO, [
      [RECURSOS.PACIENTES, 'crear'],
      [RECURSOS.PACIENTES, 'editar'],
    ]),
    async (req, res) => {
      const { documentoTipo, documentoNumero } = validar(duplicadosQuerySchema, req.query);
      res.json(await pacientesConDocumento(deps.db, documentoTipo, documentoNumero));
    },
  );

  router.get(
    '/personas/buscar',
    exigirAlgunPermiso(deps, PORTALES.CENTRO, [
      [RECURSOS.PACIENTES, 'crear'],
      [RECURSOS.PACIENTES, 'editar'],
    ]),
    async (req, res) => {
      res.json(await buscarPersonas(deps.db, validar(buscarPersonasQuerySchema, req.query).q));
    },
  );

  // ---- fichas
  router.get('/', puede('ver'), async (req, res) => {
    const filtros = validar(listarPacientesQuerySchema, req.query);
    res.json(await listarPacientes(deps.db, filtros, await filtroDePacientes(deps, req, 'ver')));
  });

  router.post('/', puede('crear'), async (req, res) => {
    res
      .status(201)
      .json(await crearPaciente(deps.db, validar(crearPacienteSchema, req.body), actor(req)));
  });

  router.get('/:id', puede('ver'), async (req, res) => {
    const id = await autorizar(req, 'ver');
    const ficha = await obtenerPaciente(deps.db, id);
    // Abrir la ficha queda registrado (datos personales de salud mental): permite el filtro por paciente de la auditoría.
    await auditar(deps.db, {
      accion: 'PACIENTE_FICHA_CONSULTADA',
      actor: actor(req),
      recurso: 'pacientes',
      recursoId: id,
      pacienteId: id,
    });
    res.json(ficha);
  });

  router.patch('/:id', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    res.json(
      await actualizarPaciente(
        deps.db,
        id,
        validar(actualizarPacienteSchema, req.body),
        actor(req),
      ),
    );
  });

  router.post('/:id/archivar', puede('archivar'), async (req, res) => {
    const id = await autorizar(req, 'archivar');
    const { motivo } = validar(archivarPacienteSchema, req.body ?? {});
    res.json(await archivarPaciente(deps.db, id, motivo, actor(req)));
  });

  router.post('/:id/reactivar', puede('archivar'), async (req, res) => {
    const id = await autorizar(req, 'archivar');
    res.json(await reactivarPaciente(deps.db, id, actor(req)));
  });

  // ---- vínculos (A2)
  router.post('/:id/vinculos', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    res
      .status(201)
      .json(await crearVinculo(deps.db, id, validar(crearVinculoSchema, req.body), actor(req)));
  });

  router.patch('/:id/vinculos/:vinculoId', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    const vinculoId = validar(idSchema, req.params.vinculoId);
    res.json(
      await actualizarVinculo(
        deps.db,
        id,
        vinculoId,
        validar(actualizarVinculoSchema, req.body),
        actor(req),
      ),
    );
  });

  router.post('/:id/vinculos/:vinculoId/finalizar', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    const vinculoId = validar(idSchema, req.params.vinculoId);
    const { hasta } = validar(finalizarSchema, req.body ?? {});
    res.json(await finalizarVinculo(deps.db, id, vinculoId, hasta, actor(req)));
  });

  // ---- coberturas (A5)
  router.post('/:id/coberturas', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    res
      .status(201)
      .json(await crearCobertura(deps.db, id, validar(crearCoberturaSchema, req.body), actor(req)));
  });

  router.patch('/:id/coberturas/:coberturaId', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    const coberturaId = validar(idSchema, req.params.coberturaId);
    res.json(
      await actualizarCobertura(
        deps.db,
        id,
        coberturaId,
        validar(actualizarCoberturaSchema, req.body),
        actor(req),
      ),
    );
  });

  router.post('/:id/coberturas/:coberturaId/finalizar', puede('editar'), async (req, res) => {
    const id = await autorizar(req, 'editar');
    const coberturaId = validar(idSchema, req.params.coberturaId);
    const { hasta } = validar(finalizarSchema, req.body ?? {});
    res.json(await finalizarCobertura(deps.db, id, coberturaId, hasta, actor(req)));
  });

  return router;
}
