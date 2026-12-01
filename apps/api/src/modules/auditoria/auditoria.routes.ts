import {
  ACCIONES_AUDITORIA,
  consultarAuditoriaQuerySchema,
  PORTALES,
  RECURSOS,
} from '@ciep/shared';
import { Router } from 'express';
import { actorDe, auditar } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { validar } from '../../core/http/errores';
import { autenticar, exigirCsrf, exigirPermiso } from '../../core/http/middleware';
import { consultarAuditoria } from './auditoria.service';

/** Consulta de la auditoría (RF-08, CU-20). Solo lectura: la tabla es de solo agregado (AD-05). */
export function rutasAuditoria(deps: Deps): Router {
  const router = Router();
  router.use(
    autenticar(deps),
    exigirCsrf,
    exigirPermiso(deps, PORTALES.CENTRO, RECURSOS.AUDITORIA, 'ver'),
  );

  // Acciones conocidas, con su etiqueta, para el filtro de la pantalla.
  router.get('/acciones', (_req, res) => {
    res.json(
      Object.entries(ACCIONES_AUDITORIA).map(([codigo, a]) => ({
        codigo,
        categoria: a.categoria,
        etiqueta: a.etiqueta,
      })),
    );
  });

  router.get('/', async (req, res) => {
    const filtros = validar(consultarAuditoriaQuerySchema, req.query);
    // Consultar la auditoría también queda auditado (con los filtros usados, sin resultados).
    await auditar(deps.db, {
      accion: 'AUDITORIA_CONSULTADA',
      actor: actorDe(req, PORTALES.CENTRO),
      recurso: 'auditoria',
      pacienteId: filtros.pacienteId,
      detalle: {
        filtros: Object.keys(filtros).filter(
          (k) => !['pagina', 'porPagina'].includes(k) && filtros[k as keyof typeof filtros],
        ),
      },
    });
    res.json(await consultarAuditoria(deps.db, filtros));
  });

  return router;
}
