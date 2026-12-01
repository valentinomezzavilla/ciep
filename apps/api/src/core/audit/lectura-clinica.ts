import type { Request, RequestHandler } from 'express';
import type { Deps } from '../http/deps';
import { actorDe, auditar } from './auditoria';

/**
 * RN-17 / RNF-05: toda lectura de contenido clínico queda registrada ANTES de responder.
 * Si el registro falla, la lectura falla: no se entrega contenido clínico sin dejar rastro.
 * Los endpoints clínicos (Etapa 6 en adelante) lo montan después de `exigirPermiso`.
 */
export const auditarLecturaClinica =
  (
    deps: Deps,
    opciones: {
      portal: string;
      recurso: string;
      pacienteId: (req: Request) => string;
      recursoId?: (req: Request) => string | undefined;
    },
  ): RequestHandler =>
  async (req, _res, next) => {
    try {
      await auditar(deps.db, {
        accion: 'LECTURA_CLINICA',
        actor: actorDe(req, opciones.portal),
        recurso: opciones.recurso,
        recursoId: opciones.recursoId?.(req),
        pacienteId: opciones.pacienteId(req),
        detalle: { metodo: req.method },
      });
      next();
    } catch (err) {
      next(err);
    }
  };
