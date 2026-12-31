import {
  PORTALES,
  RECURSOS,
  reporteAsistenciaQuerySchema,
  reporteMovimientosQuerySchema,
  reporteOcupacionQuerySchema,
  type TipoReporte,
} from '@ciep/shared';
import { Router, type Request, type Response } from 'express';
import { actorDe, auditar } from '../../core/audit/auditoria';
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
  enCsv,
  enPdf,
  nombreArchivo,
  tablaAsistencia,
  tablaMovimientos,
  tablaOcupacion,
  type Tabla,
} from './reportes.exportar';
import {
  profesionalesDelReporte,
  reporteAsistencia,
  reporteMovimientos,
  reporteOcupacion,
  type AlcanceReporte,
} from './reportes.service';

/** RF-71 a RF-74: reportes por período, en pantalla (JSON) o exportados a CSV o PDF (auditados). */
export function rutasReportes(deps: Deps): Router {
  const router = Router();
  router.use(
    autenticar(deps),
    exigirCsrf,
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.REPORTES, 'ver'),
  );

  async function alcance(req: Request): Promise<{ todos: boolean; filtro: AlcanceReporte }> {
    const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
    const a = portal ? alcanceDe(portal, RECURSOS.REPORTES, 'ver') : null;
    if (a === 'todos') return { todos: true, filtro: null };
    if (a === 'propio')
      return { todos: false, filtro: await profesionalesDelReporte(deps.db, req.auth!.usuario.id) };
    throw prohibido();
  }

  /** Responde el reporte o, si se pidió, lo exporta y deja la exportación en la auditoría (RNF-05). */
  async function responder<R extends { desde: string; hasta: string }>(
    req: Request,
    res: Response,
    tipo: TipoReporte,
    q: { formato: 'json' | 'csv' | 'pdf'; desde: string; hasta: string; agrupar?: string },
    reporte: R & { filas: unknown[] },
    tabla: (r: R) => Tabla,
    filtros: string[],
  ) {
    if (q.formato === 'json') {
      res.json(reporte);
      return;
    }
    const t = tabla(reporte);
    const archivo =
      q.formato === 'csv'
        ? enCsv(t)
        : await enPdf(t, {
            generadoPor: `${req.auth!.usuario.nombre} ${req.auth!.usuario.apellido}`,
            generadoEn: new Date(),
          });
    await auditar(deps.db, {
      accion: 'EXPORTACION',
      actor: actorDe(req, PORTALES.CENTRO),
      recurso: RECURSOS.REPORTES,
      detalle: {
        reporte: tipo,
        formato: q.formato,
        desde: q.desde,
        hasta: q.hasta,
        agrupar: q.agrupar ?? null,
        filtros,
        filas: reporte.filas.length,
      },
    });
    res.attachment(nombreArchivo(tipo, q.desde, q.hasta, q.formato));
    res.set('Cache-Control', 'no-store');
    res.type(q.formato === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf').send(archivo);
  }

  /** Qué ve la pantalla: si puede pedir reportes de todo el centro (la ocupación por consultorio). */
  router.get('/alcance', async (req, res) => {
    res.json({ todos: (await alcance(req)).todos });
  });

  router.get('/asistencia', async (req, res) => {
    const q = validar(reporteAsistenciaQuerySchema, req.query);
    const r = await reporteAsistencia(deps.db, q, (await alcance(req)).filtro);
    const filtros = [q.profesionalId && 'profesionalId', q.pacienteId && 'pacienteId'].filter(
      (f): f is string => !!f,
    );
    await responder(req, res, 'asistencia', q, r, tablaAsistencia, filtros);
  });

  router.get('/ocupacion', async (req, res) => {
    const q = validar(reporteOcupacionQuerySchema, req.query);
    const a = await alcance(req);
    // D-051: la ocupación de los consultorios es del centro entero; con alcance propio, por profesional.
    if (q.agrupar === 'consultorio' && !a.todos)
      throw prohibido(
        'REPORTE_SOLO_CENTRO',
        'La ocupación por consultorio es para quien ve los reportes de todo el centro',
      );
    await responder(
      req,
      res,
      'ocupacion',
      q,
      await reporteOcupacion(deps.db, q, a.filtro),
      tablaOcupacion,
      [],
    );
  });

  router.get('/movimientos', async (req, res) => {
    const q = validar(reporteMovimientosQuerySchema, req.query);
    const r = await reporteMovimientos(deps.db, q, (await alcance(req)).filtro);
    await responder(req, res, 'movimientos', q, r, tablaMovimientos, []);
  });

  return router;
}
