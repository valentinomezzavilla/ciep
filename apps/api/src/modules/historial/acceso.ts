import { PORTALES } from '@ciep/shared';
import type { Request } from 'express';
import { actorDe, auditar } from '../../core/audit/auditoria';
import type { Deps } from '../../core/http/deps';
import { noEncontrado, prohibido } from '../../core/http/errores';
import { portalesDelRequest } from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { tieneAccesoEmergenciaVigente } from '../acceso/emergencia.service';
import { pacientesPorJerarquia } from '../equipos/equipos.service';
import { idsDePacientesPropios } from '../pacientes/alcance';

export type RecursoClinico = 'historial_clinico' | 'plan_terapeutico';
export type AccionClinica = 'ver' | 'crear' | 'editar';
/**
 * Cómo accede el usuario: a todos, por su caseload o su equipo (RN-15), como superior de quien lo
 * atiende según las acciones del equipo (RF-62, RN-20), o por emergencia (RF-07).
 */
export type ModoAcceso = 'todos' | 'propio' | 'jerarquia' | 'emergencia';

/**
 * RF-36 / RN-15: lo clínico se ve según el rol (permiso y alcance) y la relación con el paciente
 * (asignación vigente, propia o de los integrantes de los equipos que lidera). Fuera de eso, solo
 * lectura con un acceso de emergencia vigente; la emergencia nunca habilita crear ni editar.
 */
export async function modoDeAcceso(
  deps: Deps,
  req: Request,
  recurso: RecursoClinico,
  accion: AccionClinica,
  pacienteId: string,
): Promise<ModoAcceso | 'sin_permiso' | 'fuera'> {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
  const alcance = portal ? alcanceDe(portal, recurso, accion) : null;
  if (!alcance) return 'sin_permiso';
  if (alcance === 'todos') return 'todos';
  const usuarioId = req.auth!.usuario.id;
  if ((await idsDePacientesPropios(deps.db, usuarioId)).includes(pacienteId)) return 'propio';
  const porJerarquia = accion === 'ver' ? 'VER_EVOLUTIVAS' : 'EDITAR_EVOLUTIVAS';
  if ((await pacientesPorJerarquia(deps.db, usuarioId, porJerarquia)).includes(pacienteId))
    return 'jerarquia';
  if (accion === 'ver' && (await tieneAccesoEmergenciaVigente(deps.db, usuarioId, pacienteId)))
    return 'emergencia';
  return 'fuera';
}

/** Sin permiso → 403 auditado. Fuera de su alcance → 404, sin revelar si el paciente existe. */
export async function exigirAccesoClinico(
  deps: Deps,
  req: Request,
  recurso: RecursoClinico,
  accion: AccionClinica,
  pacienteId: string,
  mensaje = 'No se encontró el paciente',
): Promise<ModoAcceso> {
  const modo = await modoDeAcceso(deps, req, recurso, accion, pacienteId);
  if (modo === 'fuera') throw noEncontrado(mensaje);
  if (modo === 'sin_permiso') {
    await auditar(deps.db, {
      accion: 'PERMISO_DENEGADO',
      actor: actorDe(req, PORTALES.CENTRO),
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
  return modo;
}
