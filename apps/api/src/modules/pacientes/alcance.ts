import type { Request } from 'express';
import type { Db } from '../../core/db';
import type { Deps } from '../../core/http/deps';
import { prohibido } from '../../core/http/errores';
import { portalesDelRequest } from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { PORTALES } from '@ciep/shared';
import { profesionalesDelAlcance } from '../profesionales/profesionales.service';

/**
 * Pacientes del "caseload" de un usuario (RN-15, RF-14): los que tiene asignados como profesional o por
 * su equipo (materializado en asignaciones individuales, RF-27) y, si es líder de equipos, los asignados
 * a los integrantes de esos equipos (D-045). Solo asignaciones vigentes, profesionales activos y
 * pacientes no archivados. Sin asignaciones se falla cerrado.
 */
export async function idsDePacientesPropios(db: Db, usuarioId: string): Promise<string[]> {
  const { propio, equipo } = await profesionalesDelAlcance(db, usuarioId);
  const profesionales = [...(propio ? [propio] : []), ...equipo];
  if (!profesionales.length) return [];
  const filas = await db
    .selectFrom('asignacion_paciente as a')
    .innerJoin('profesional as p', 'p.persona_id', 'a.profesional_id')
    .innerJoin('paciente as pa', 'pa.persona_id', 'a.paciente_id')
    .select('a.paciente_id')
    .distinct()
    .where('a.profesional_id', 'in', profesionales)
    .where('p.estado', '=', 'ACTIVO')
    .where('pa.archivado_en', 'is', null)
    .where('a.hasta', 'is', null)
    .execute();
  return filas.map((f) => f.paciente_id);
}

/** `null` = todos los pacientes; un arreglo = solo esos (alcance "propio"). */
export type FiltroDePacientes = string[] | null;

export async function filtroDePacientes(
  deps: Deps,
  req: Request,
  accion: 'ver' | 'crear' | 'editar' | 'archivar',
): Promise<FiltroDePacientes> {
  const portal = (await portalesDelRequest(deps, req)).find((p) => p.codigo === PORTALES.CENTRO);
  const alcance = portal ? alcanceDe(portal, 'pacientes', accion) : null;
  if (alcance === 'todos') return null;
  if (alcance === 'propio') return idsDePacientesPropios(deps.db, req.auth!.usuario.id);
  throw prohibido();
}
