import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  PORTALES,
  archivarEntradaSchema,
  busquedaEmergenciaSchema,
  crearEntradaSchema,
  editarEntradaSchema,
  guardarPlanSchema,
  historialQuerySchema,
  solicitarEmergenciaSchema,
  type PlanDelPaciente,
} from '@ciep/shared';
import { actorDe, auditar } from '../../core/audit/auditoria';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import type { Deps } from '../../core/http/deps';
import { ErrorApp, noEncontrado, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { concederAccesoEmergencia } from '../acceso/emergencia.service';
import { idsDePacientesPropios } from '../pacientes/alcance';
import { exigirAccesoClinico, modoDeAcceso, type ModoAcceso } from './acceso';
import { historialEnPdf } from './historial.pdf';
import {
  accesosDeEmergenciaVigentes,
  archivarEntrada,
  buscarPacientesParaEmergencia,
  crearEntrada,
  editarEntrada,
  existePaciente,
  guardarPlan,
  historialDelPaciente,
  idDePlan,
  obtenerPlan,
  versionDePlan,
  versionesDeEntrada,
} from './historial.service';

const sinCache: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};
const conAcceso = (m: string): m is ModoAcceso =>
  ['todos', 'propio', 'jerarquia', 'emergencia'].includes(m);
const escribe = (m: string) => m === 'todos' || m === 'propio' || m === 'jerarquia';

/**
 * Historial clínico de un paciente (Etapa 6), montado en /pacientes/:pacienteId/historial.
 * Permisos por rol y por vínculo con el paciente (RF-36, RN-15, RN-16) y lectura de emergencia
 * (RF-07). Toda lectura de contenido se audita antes de responder (RN-17); la exportación, como
 * EXPORTACION (RF-37).
 */
export function rutasHistorial(deps: Deps) {
  const r = Router({ mergeParams: true });
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const uuid = (v: unknown) => validar(z.uuid(), v);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  const idPaciente = (req: Request) => uuid(req.params.pacienteId);
  r.use(autenticar(deps), exigirCsrf, sinCache);

  /** Valida el paciente y el acceso. Un paciente inexistente responde 404 también a quien ve todo. */
  async function paciente(
    req: Request,
    recurso: 'historial_clinico' | 'plan_terapeutico',
    accion: 'ver' | 'crear' | 'editar',
  ) {
    const pacienteId = idPaciente(req);
    const modo = await exigirAccesoClinico(deps, req, recurso, accion, pacienteId);
    if (!(await existePaciente(deps.db, pacienteId)))
      throw noEncontrado('No se encontró el paciente');
    return { pacienteId, modo };
  }

  /** RN-17: se audita antes de responder; si la auditoría falla, la lectura falla. */
  const leer = (
    req: Request,
    pacienteId: string,
    modo: ModoAcceso,
    recurso: 'historial_clinico' | 'plan_terapeutico',
    extra: { recursoId?: string; detalle?: Record<string, unknown> } = {},
  ) =>
    auditar(deps.db, {
      accion: 'LECTURA_CLINICA',
      actor: actor(req),
      recurso,
      recursoId: extra.recursoId,
      pacienteId,
      detalle: {
        metodo: req.method,
        ...extra.detalle,
        ...(modo === 'emergencia' ? { emergencia: true } : {}),
        ...(modo === 'jerarquia' ? { jerarquia: true } : {}),
      },
    });

  // RF-35: cronología con filtros.
  r.get('/', async (req, res) => {
    const { pacienteId, modo } = await paciente(req, 'historial_clinico', 'ver');
    const filtros = validar(historialQuerySchema, req.query);
    const crear = await modoDeAcceso(deps, req, 'historial_clinico', 'crear', pacienteId);
    const plan = await modoDeAcceso(deps, req, 'plan_terapeutico', 'ver', pacienteId);
    const h = await historialDelPaciente(deps.db, cifrador, pacienteId, filtros, {
      usuarioId: req.auth!.usuario.id,
      modo,
      puedeCrear: modo !== 'emergencia' && escribe(crear),
      verPlan: conAcceso(plan),
    });
    await leer(req, pacienteId, modo, 'historial_clinico', { detalle: { origen: 'historial' } });
    res.json(h);
  });

  r.post('/entradas', async (req, res) => {
    const { pacienteId } = await paciente(req, 'historial_clinico', 'crear');
    const datos = validar(crearEntradaSchema, req.body);
    res.status(201).json(await crearEntrada(deps.db, cifrador, pacienteId, datos, actor(req)));
  });

  r.put('/entradas/:id', async (req, res) => {
    const { pacienteId } = await paciente(req, 'historial_clinico', 'editar');
    const datos = validar(editarEntradaSchema, req.body);
    res.json(
      await editarEntrada(deps.db, cifrador, pacienteId, uuid(req.params.id), datos, actor(req)),
    );
  });

  r.post('/entradas/:id/archivar', async (req, res) => {
    const { pacienteId } = await paciente(req, 'historial_clinico', 'editar');
    const { motivo } = validar(archivarEntradaSchema, req.body);
    await archivarEntrada(deps.db, pacienteId, uuid(req.params.id), motivo, actor(req));
    res.status(204).end();
  });

  // RF-34: versiones anteriores de una entrada.
  r.get('/entradas/:id/versiones', async (req, res) => {
    const { pacienteId, modo } = await paciente(req, 'historial_clinico', 'ver');
    const id = uuid(req.params.id);
    const versiones = await versionesDeEntrada(deps.db, cifrador, pacienteId, id);
    await leer(req, pacienteId, modo, 'historial_clinico', {
      recursoId: id,
      detalle: { origen: 'versiones' },
    });
    res.json(versiones);
  });

  // RF-37: exportación a PDF. El acceso de emergencia es solo de lectura en pantalla.
  r.get('/pdf', async (req, res) => {
    const { pacienteId, modo } = await paciente(req, 'historial_clinico', 'ver');
    if (modo === 'emergencia')
      throw new ErrorApp(
        403,
        'EXPORTACION_NO_PERMITIDA',
        'El acceso de emergencia no permite exportar el historial',
      );
    const filtros = validar(historialQuerySchema, { ...req.query, incluirArchivadas: '0' });
    const modoPlan = await modoDeAcceso(deps, req, 'plan_terapeutico', 'ver', pacienteId);
    const h = await historialDelPaciente(deps.db, cifrador, pacienteId, filtros, {
      usuarioId: req.auth!.usuario.id,
      modo,
      puedeCrear: false,
      verPlan: false,
    });
    const plan = escribe(modoPlan) ? await obtenerPlan(deps.db, cifrador, pacienteId) : null;
    const usados = Object.entries(filtros)
      .filter(([k, v]) => k !== 'incluirArchivadas' && v)
      .map(([k]) => k);
    const pdf = await historialEnPdf(h, plan, {
      generadoPor: `${req.auth!.usuario.nombre} ${req.auth!.usuario.apellido}`,
      generadoEn: new Date(),
      filtros: describirFiltros(filtros),
    });
    await auditar(deps.db, {
      accion: 'EXPORTACION',
      actor: actor(req),
      recurso: 'historial_clinico',
      pacienteId,
      detalle: { formato: 'pdf', registros: h.items.length, conPlan: !!plan, filtros: usados },
    });
    res.attachment(`historial-clinico-${new Date().toISOString().slice(0, 10)}.pdf`);
    res.set('Content-Type', 'application/pdf').send(pdf);
  });

  // RF-33: plan terapéutico.
  r.get('/plan', async (req, res) => {
    const { pacienteId, modo } = await paciente(req, 'plan_terapeutico', 'ver');
    const plan = await obtenerPlan(deps.db, cifrador, pacienteId);
    const accion = plan ? 'editar' : 'crear';
    const guardar =
      modo !== 'emergencia' &&
      escribe(await modoDeAcceso(deps, req, 'plan_terapeutico', accion, pacienteId));
    await leer(req, pacienteId, modo, 'plan_terapeutico', { recursoId: plan?.id });
    res.json({ plan, puedeGuardar: guardar } satisfies PlanDelPaciente);
  });

  r.put('/plan', async (req, res) => {
    const pacienteId = idPaciente(req);
    const existe = await idDePlan(deps.db, pacienteId);
    await paciente(req, 'plan_terapeutico', existe ? 'editar' : 'crear');
    const datos = validar(guardarPlanSchema, req.body);
    res.json(await guardarPlan(deps.db, cifrador, pacienteId, datos, actor(req)));
  });

  r.get('/plan/versiones/:numero', async (req, res) => {
    const { pacienteId, modo } = await paciente(req, 'plan_terapeutico', 'ver');
    const numero = validar(z.coerce.number().int().min(1), req.params.numero);
    const version = await versionDePlan(deps.db, cifrador, pacienteId, numero);
    await leer(req, pacienteId, modo, 'plan_terapeutico', { detalle: { version: numero } });
    res.json(version);
  });

  // RF-07 / CU-13: lectura temporal de un paciente fuera del caseload, con motivo.
  r.post('/emergencia', async (req, res) => {
    const pacienteId = idPaciente(req);
    const { motivo } = validar(solicitarEmergenciaSchema, req.body);
    const modo = await modoDeAcceso(deps, req, 'historial_clinico', 'ver', pacienteId);
    if (modo === 'sin_permiso')
      await exigirAccesoClinico(deps, req, 'historial_clinico', 'ver', pacienteId);
    if (modo !== 'fuera')
      throw new ErrorApp(409, 'YA_TIENE_ACCESO', 'Ya tenés acceso al historial de este paciente');
    if (!(await existePaciente(deps.db, pacienteId)))
      throw noEncontrado('No se encontró el paciente');
    const acceso = await concederAccesoEmergencia(deps.db, {
      pacienteId,
      motivo,
      actor: actor(req),
    });
    res.status(201).json({ venceEn: acceso.venceEn.toISOString() });
  });

  return r;
}

function describirFiltros(f: z.infer<typeof historialQuerySchema>): string | null {
  const partes: string[] = [];
  if (f.desde) partes.push(`desde ${f.desde}`);
  if (f.hasta) partes.push(`hasta ${f.hasta}`);
  if (f.tipo) partes.push(`tipo ${f.tipo.toLowerCase()}`);
  if (f.profesionalId) partes.push('un profesional');
  if (f.especialidadId) partes.push('una especialidad');
  return partes.length ? partes.join(', ') : null;
}

/** Búsqueda y accesos vigentes de emergencia, montado en /historial/emergencia. */
export function rutasEmergencia(deps: Deps) {
  const r = Router();
  const ver = exigirPermiso(deps, PORTALES.CENTRO, 'historial_clinico', 'ver');
  r.use(autenticar(deps), exigirCsrf, sinCache);

  r.get('/pacientes', ver, async (req, res) => {
    const { q } = validar(busquedaEmergenciaSchema, req.query);
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
    // Con alcance "todos" no hace falta la emergencia; con "propio" se excluye su caseload.
    if (portal && alcanceDe(portal, 'historial_clinico', 'ver') === 'todos') {
      res.json([]);
      return;
    }
    const propios = await idsDePacientesPropios(deps.db, req.auth!.usuario.id);
    const encontrados = await buscarPacientesParaEmergencia(deps.db, q, propios);
    // El texto buscado puede ser un nombre: no va a la auditoría (RNF-04).
    await auditar(deps.db, {
      accion: 'EMERGENCIA_BUSQUEDA',
      actor: actorDe(req, PORTALES.CENTRO),
      recurso: 'acceso_emergencia',
      detalle: { resultados: encontrados.length },
    });
    res.json(encontrados);
  });

  r.get('/vigentes', ver, async (req, res) => {
    res.json(await accesosDeEmergenciaVigentes(deps.db, req.auth!.usuario.id));
  });
  return r;
}
