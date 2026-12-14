import { Router, type Request, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  CATEGORIAS_ADJUNTO,
  PORTALES,
  RECURSO_DE_CATEGORIA,
  crearAdjuntoSchema,
  motivoAdmisionSchema,
  type CategoriaAdjunto,
} from '@ciep/shared';
import { actorDe, auditar } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { noEncontrado, prohibido, validar } from '../../core/http/errores';
import {
  autenticar,
  exigirAlgunPermiso,
  exigirCsrf,
  exigirPermiso,
  portalesDelRequest,
} from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { crearCifradorClinico } from '../../core/crypto/clinico';
import { idsDePacientesPropios } from '../pacientes/alcance';
import { modoDeAcceso } from '../historial/acceso';
import {
  archivarAdjunto,
  archivoDeAdjunto,
  categoriaDeAdjunto,
  crearAdjunto,
  existePaciente,
  firmantesDe,
  listarAdjuntos,
  revocarConsentimiento,
} from './adjuntos.service';

type Accion = 'ver' | 'crear' | 'editar';

/**
 * "Adjuntar otros" (D-043), montado en /pacientes/:pacienteId. Cada categoría se rige por su recurso:
 * `adjuntos` (administrativos y consentimientos) o `historial_clinico` (clínicos). El alcance "propio"
 * se resuelve con las asignaciones vigentes (RN-15). Toda lectura clínica se audita antes de responder (RN-17).
 */
export function rutasAdjuntos(deps: Deps) {
  const r = Router({ mergeParams: true });
  const cifrador = crearCifradorClinico(deps.config.clinico.claveCifrado);
  const uuid = (v: unknown) => validar(z.uuid(), v);
  const actor = (req: Request) => actorDe(req, PORTALES.CENTRO);
  const sinCache: RequestHandler = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  };
  const base = [autenticar(deps), exigirCsrf, sinCache];
  const alguno = (accion: Accion) =>
    exigirAlgunPermiso(deps, PORTALES.CENTRO, [
      ['adjuntos', accion],
      ['historial_clinico', accion],
    ]);

  async function permisoEnPaciente(
    req: Request,
    recurso: string,
    accion: Accion,
    pacienteId: string,
  ): Promise<'si' | 'sin_permiso' | 'fuera'> {
    // Lo clínico también se lee con un acceso de emergencia vigente (RF-07), nunca se escribe.
    if (recurso === 'historial_clinico') {
      const modo = await modoDeAcceso(deps, req, 'historial_clinico', accion, pacienteId);
      return modo === 'sin_permiso' || modo === 'fuera' ? modo : 'si';
    }
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
    const alcance = portal ? alcanceDe(portal, recurso, accion) : null;
    if (!alcance) return 'sin_permiso';
    if (alcance === 'todos') return 'si';
    return (await idsDePacientesPropios(deps.db, req.auth!.usuario.id)).includes(pacienteId)
      ? 'si'
      : 'fuera';
  }

  /** Sin permiso → 403 auditado. Fuera de su alcance → 404, sin revelar si el paciente existe. */
  async function exigirEnPaciente(
    req: Request,
    recurso: string,
    accion: Accion,
    pacienteId: string,
    ocultar = false,
  ) {
    const resultado = await permisoEnPaciente(req, recurso, accion, pacienteId);
    if (resultado === 'si') return;
    if (resultado === 'fuera' || ocultar) throw noEncontrado('No se encontró el adjunto');
    await auditar(deps.db, {
      accion: 'PERMISO_DENEGADO',
      actor: actor(req),
      resultado: 'DENEGADO',
      recurso,
      pacienteId,
      detalle: { accion },
    }).catch((err: unknown) =>
      deps.logger.error(
        { err: { message: (err as Error).message } },
        'no se pudo auditar un acceso denegado',
      ),
    );
    throw prohibido();
  }

  r.get('/adjuntos', ...base, alguno('ver'), async (req, res) => {
    const pacienteId = uuid(req.params.pacienteId);
    if (!(await existePaciente(deps.db, pacienteId)))
      throw noEncontrado('No se encontró el paciente');
    const categorias: CategoriaAdjunto[] = [];
    for (const categoria of CATEGORIAS_ADJUNTO)
      if (
        (await permisoEnPaciente(req, RECURSO_DE_CATEGORIA[categoria], 'ver', pacienteId)) === 'si'
      )
        categorias.push(categoria);
    if (!categorias.length) throw noEncontrado('No se encontró el paciente');
    if (categorias.includes('CLINICO'))
      await auditar(deps.db, {
        accion: 'LECTURA_CLINICA',
        actor: actor(req),
        recurso: 'historial_clinico',
        pacienteId,
        detalle: { metodo: req.method, origen: 'adjuntos' },
      });
    if (categorias.some((c) => c !== 'CLINICO'))
      await auditar(deps.db, {
        accion: 'ADJUNTOS_CONSULTADOS',
        actor: actor(req),
        recurso: 'adjuntos',
        pacienteId,
      });
    res.json(await listarAdjuntos(deps.db, cifrador, pacienteId, categorias));
  });

  r.post('/adjuntos', ...base, alguno('crear'), async (req, res) => {
    const pacienteId = uuid(req.params.pacienteId);
    const datos = validar(crearAdjuntoSchema, req.body);
    await exigirEnPaciente(req, RECURSO_DE_CATEGORIA[datos.categoria], 'crear', pacienteId);
    res.status(201).json(await crearAdjunto(deps.db, cifrador, pacienteId, datos, actor(req)));
  });

  r.get('/adjuntos/:adjuntoId/archivo', ...base, alguno('ver'), async (req, res) => {
    const pacienteId = uuid(req.params.pacienteId);
    const adjuntoId = uuid(req.params.adjuntoId);
    const categoria = await categoriaDeAdjunto(deps.db, pacienteId, adjuntoId);
    await exigirEnPaciente(req, RECURSO_DE_CATEGORIA[categoria], 'ver', pacienteId, true);
    const archivo = await archivoDeAdjunto(deps.db, cifrador, pacienteId, adjuntoId);
    await auditar(deps.db, {
      accion: categoria === 'CLINICO' ? 'LECTURA_CLINICA' : 'ADJUNTO_DESCARGADO',
      actor: actor(req),
      recurso: RECURSO_DE_CATEGORIA[categoria],
      recursoId: adjuntoId,
      pacienteId,
      detalle: { metodo: req.method },
    });
    // Siempre como descarga: el navegador no lo interpreta ni lo ejecuta dentro del sistema.
    res.attachment(archivo.nombre);
    res
      .set({
        'Content-Type': archivo.mime,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      })
      .send(archivo.contenido);
  });

  r.post('/adjuntos/:adjuntoId/archivar', ...base, alguno('editar'), async (req, res) => {
    const pacienteId = uuid(req.params.pacienteId);
    const adjuntoId = uuid(req.params.adjuntoId);
    const { motivo } = validar(z.object({ motivo: motivoAdmisionSchema }), req.body);
    const categoria = await categoriaDeAdjunto(deps.db, pacienteId, adjuntoId);
    await exigirEnPaciente(req, RECURSO_DE_CATEGORIA[categoria], 'ver', pacienteId, true);
    await exigirEnPaciente(req, RECURSO_DE_CATEGORIA[categoria], 'editar', pacienteId);
    await archivarAdjunto(deps.db, pacienteId, adjuntoId, motivo, actor(req));
    res.status(204).end();
  });

  r.get(
    '/firmantes',
    ...base,
    exigirPermiso(deps, PORTALES.CENTRO, 'adjuntos', 'crear'),
    async (req, res) => {
      const pacienteId = uuid(req.params.pacienteId);
      await exigirEnPaciente(req, 'adjuntos', 'crear', pacienteId);
      res.json(await firmantesDe(deps.db, pacienteId));
    },
  );

  r.post(
    '/consentimientos/:consentimientoId/revocar',
    ...base,
    exigirPermiso(deps, PORTALES.CENTRO, 'adjuntos', 'editar'),
    async (req, res) => {
      const pacienteId = uuid(req.params.pacienteId);
      const { motivo } = validar(z.object({ motivo: motivoAdmisionSchema }), req.body);
      await exigirEnPaciente(req, 'adjuntos', 'editar', pacienteId);
      await revocarConsentimiento(
        deps.db,
        pacienteId,
        uuid(req.params.consentimientoId),
        motivo,
        actor(req),
      );
      res.status(204).end();
    },
  );
  return r;
}
