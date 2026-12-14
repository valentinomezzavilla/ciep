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

/**
 * A quién avisar por un paciente (RF-53, RF-07): los usuarios de los profesionales con asignación
 * vigente y los de los Líderes de los equipos que integran (D-045). Solo fichas activas con usuario.
 */
export async function responsablesDelPaciente(
  db: Db,
  pacienteId: string,
): Promise<{ profesionales: string[]; lideres: string[] }> {
  const profesionales = await db
    .selectFrom('asignacion_paciente as a')
    .innerJoin('profesional as p', 'p.persona_id', 'a.profesional_id')
    .select('p.usuario_id')
    .distinct()
    .where('a.paciente_id', '=', pacienteId)
    .where('a.hasta', 'is', null)
    .where('p.estado', '=', 'ACTIVO')
    .where('p.usuario_id', 'is not', null)
    .execute();
  const lideres = await db
    .selectFrom('asignacion_paciente as a')
    .innerJoin('integrante_equipo as ie', 'ie.profesional_id', 'a.profesional_id')
    .innerJoin('integrante_equipo as il', (j) =>
      j.onRef('il.equipo_id', '=', 'ie.equipo_id').on('il.es_lider', '=', true),
    )
    .innerJoin('equipo as e', 'e.id', 'ie.equipo_id')
    .innerJoin('profesional as pl', 'pl.persona_id', 'il.profesional_id')
    .select('pl.usuario_id')
    .distinct()
    .where('a.paciente_id', '=', pacienteId)
    .where('a.hasta', 'is', null)
    .where('ie.hasta', 'is', null)
    .where('e.estado', '=', 'ACTIVO')
    .where('pl.estado', '=', 'ACTIVO')
    .where('pl.usuario_id', 'is not', null)
    .execute();
  return {
    profesionales: profesionales.map((f) => f.usuario_id!),
    lideres: lideres.map((f) => f.usuario_id!),
  };
}
