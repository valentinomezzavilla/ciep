import type { Request } from 'express';
import type { Db } from '../../core/db';
import type { Deps } from '../../core/http/deps';
import { prohibido } from '../../core/http/errores';
import { portalesDelRequest } from '../../core/http/middleware';
import { alcanceDe } from '../../core/permissions/permisos';
import { PORTALES } from '@ciep/shared';

/**
 * Pacientes del "caseload" de un usuario (RN-15, RF-14): los que tiene asignados como profesional o por
 * su equipo. La asignación (`asignacion_paciente`, RF-27) llega en la Etapa 4; hasta entonces **nadie
 * tiene pacientes propios**: con alcance "propio" no se ve ninguno (falla cerrado). La Etapa 4 reemplaza
 * solo el cuerpo de esta función.
 */
export async function idsDePacientesPropios(_db: Db, _usuarioId: string): Promise<string[]> {
  return [];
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
