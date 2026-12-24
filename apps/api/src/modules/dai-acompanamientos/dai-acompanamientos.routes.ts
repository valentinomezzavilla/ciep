import {
  agendaDaiQuerySchema,
  corregirAcompanamientoSchema,
  novedadAcompanamientoSchema,
  PORTALES,
  RECURSOS,
  registrarResultadoSchema,
  sincronizarSchema,
  suplenteSchema,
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
import type { AlcanceAsignaciones } from '../dai-asignaciones/dai-asignaciones.service';
import { profesionalesDelAlcance } from '../profesionales/profesionales.service';
import {
  agenda,
  agregarNovedad,
  asignarSuplente,
  candidatosSuplente,
  corregirAcompanamiento,
  hoyDai,
  lecturaClinica,
  listarPacientesDai,
  obtenerAcompanamiento,
  obtenerPacienteDai,
  quitarSuplente,
  registrarLlegada,
  registrarResultado,
  registrarSalida,
  sinCobertura,
  sincronizar,
  type ContextoAcompanamientos,
} from './dai-acompanamientos.service';

const idSchema = z.uuid('Identificador inválido');
const sinCache: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

async function alcancesDai(deps: Deps, req: Request, recurso: string) {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.DAI);
  const del = await profesionalesDelAlcance(deps.db, req.auth!.usuario.id);
  const traducir = (accion: Accion): AlcanceAsignaciones | null => {
    const a = portal ? alcanceDe(portal, recurso, accion) : null;
    return a === 'todos' ? 'todos' : a === 'propio' ? del : null;
  };
  return { del, traducir };
}

/** Lo que el usuario puede hacer con los acompañamientos, según su rol en el portal DAI. */
async function contexto(deps: Deps, req: Request): Promise<ContextoAcompanamientos> {
  const { del, traducir } = await alcancesDai(deps, req, RECURSOS.DAI_ACOMPANAMIENTOS);
  const ver = traducir('ver');
  if (!ver) throw prohibido();
  return { ver, propio: del.propio, registrar: !!traducir('crear'), editar: traducir('editar') };
}

/** Fase 2 · D3. RF-D32 · CU-D07: agenda del DAI por día, semana o mes, y por institución o paciente. */
export function rutasAgendaDai(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf, sinCache);
  router.get(
    '/',
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'ver'),
    async (req, res) => {
      const q = validar(agendaDaiQuerySchema, req.query);
      res.json(await agenda(deps.db, q, await contexto(deps, req)));
    },
  );
  return router;
}

/** Fase 2 · D4. RNF-D01: la vista Hoy del DAI en el celular. */
export function rutasHoyDai(deps: Deps): Router {
  const router = Router();
  router.use(autenticar(deps), exigirCsrf, sinCache);
  router.get(
    '/',
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'ver'),
    async (req, res) => {
      res.json(await hoyDai(deps.db, await contexto(deps, req)));
    },
  );
  return router;
}

/** Fase 2 · D3. Registro de la jornada, suplencias, novedades y correcciones (RF-D33 a RF-D36). */
export function rutasAcompanamientosDai(deps: Deps): Router {
  const router = Router();
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const actor = (req: Request) => actorDe(req, PORTALES.DAI);
  const puede = (accion: Accion) =>
    exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, accion);
  const id = (req: Request) => validar(idSchema, req.params.id);

  router.use(autenticar(deps), exigirCsrf, sinCache);

  router.get('/sin-cobertura', puede('ver'), async (req, res) => {
    res.json(await sinCobertura(deps.db, await contexto(deps, req)));
  });

  /** Con datos del paciente (motivo y novedades), la lectura se audita antes de responder (RN-17). */
  router.get('/:id', puede('ver'), async (req, res) => {
    const c = await contexto(deps, req);
    const pacienteId = await lecturaClinica(deps.db, id(req), c);
    if (pacienteId)
      await auditar(deps.db, {
        accion: 'LECTURA_CLINICA',
        actor: actor(req),
        recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
        recursoId: id(req),
        pacienteId,
        detalle: { metodo: req.method },
      });
    res.json(await obtenerAcompanamiento(deps.db, cifrador, id(req), c));
  });

  /** RNF-D02 · plan §6.4: lo registrado sin señal, en lote. Responde por ítem. */
  router.post('/sincronizar', puede('crear'), async (req, res) => {
    const { items } = validar(sincronizarSchema, req.body);
    const resultados = await sincronizar(deps.db, items, await contexto(deps, req), actor(req));
    res.json({ resultados });
  });

  router.post('/:id/llegada', puede('crear'), async (req, res) => {
    await registrarLlegada(deps.db, id(req), await contexto(deps, req), actor(req));
    res.status(204).end();
  });

  router.post('/:id/salida', puede('crear'), async (req, res) => {
    await registrarSalida(deps.db, id(req), await contexto(deps, req), actor(req));
    res.status(204).end();
  });

  router.post('/:id/resultado', puede('crear'), async (req, res) => {
    const datos = validar(registrarResultadoSchema, req.body);
    await registrarResultado(
      deps.db,
      cifrador,
      id(req),
      datos,
      await contexto(deps, req),
      actor(req),
    );
    res.status(204).end();
  });

  router.post(
    '/:id/novedades',
    exigirAlgunPermiso(deps, PORTALES.DAI, [
      [RECURSOS.DAI_ACOMPANAMIENTOS, 'crear'],
      [RECURSOS.DAI_ACOMPANAMIENTOS, 'editar'],
    ]),
    async (req, res) => {
      const { texto } = validar(novedadAcompanamientoSchema, req.body);
      const novedadId = await agregarNovedad(
        deps.db,
        cifrador,
        id(req),
        texto,
        await contexto(deps, req),
        actor(req),
      );
      res.status(201).json({ id: novedadId });
    },
  );

  router.get('/:id/suplentes', puede('editar'), async (req, res) => {
    res.json(await candidatosSuplente(deps.db, id(req), await contexto(deps, req)));
  });

  router.post('/:id/suplente', puede('editar'), async (req, res) => {
    const { profesionalId } = validar(suplenteSchema, req.body);
    await asignarSuplente(deps.db, id(req), profesionalId, await contexto(deps, req), actor(req));
    res.status(204).end();
  });

  router.post('/:id/quitar-suplente', puede('editar'), async (req, res) => {
    await quitarSuplente(deps.db, id(req), await contexto(deps, req), actor(req));
    res.status(204).end();
  });

  router.post('/:id/corregir', puede('editar'), async (req, res) => {
    const datos = validar(corregirAcompanamientoSchema, req.body);
    await corregirAcompanamiento(
      deps.db,
      cifrador,
      id(req),
      datos,
      await contexto(deps, req),
      actor(req),
    );
    res.status(204).end();
  });

  return router;
}

/** Fase 2 · D3. P3: lo mínimo del paciente que ve el DAI (nombre, edad, institución, cronograma, vínculos). */
export function rutasPacientesDai(deps: Deps): Router {
  const router = Router();
  const puede = exigirPermiso(deps, PORTALES.DAI, RECURSOS.DAI_PACIENTES, 'ver');
  const alcance = async (req: Request) => {
    const a = (await alcancesDai(deps, req, RECURSOS.DAI_PACIENTES)).traducir('ver');
    if (!a) throw prohibido();
    return a;
  };
  router.use(autenticar(deps), exigirCsrf, sinCache);

  router.get('/', puede, async (req, res) => {
    const { q } = validar(z.object({ q: z.string().trim().max(100).optional() }), req.query);
    res.json(await listarPacientesDai(deps.db, q || undefined, await alcance(req)));
  });

  router.get('/:id', puede, async (req, res) => {
    const pacienteId = validar(idSchema, req.params.id);
    const paciente = await obtenerPacienteDai(deps.db, pacienteId, await alcance(req));
    await auditar(deps.db, {
      accion: 'PACIENTE_FICHA_CONSULTADA',
      actor: actorDe(req, PORTALES.DAI),
      recurso: RECURSOS.DAI_PACIENTES,
      recursoId: pacienteId,
      pacienteId,
    });
    res.json(paciente);
  });

  return router;
}
