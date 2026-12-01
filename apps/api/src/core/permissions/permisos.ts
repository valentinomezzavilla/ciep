import type { PortalDelUsuario } from '@ciep/shared';
import type { Db } from '../db';

/**
 * Portales del usuario con su rol y los permisos de ese rol en cada portal (AD-03).
 * Un usuario sin acceso a un portal no lo recibe: no puede ingresar a él (RN-21).
 */
export async function cargarPortalesDelUsuario(
  db: Db,
  usuarioId: string,
): Promise<PortalDelUsuario[]> {
  const accesos = await db
    .selectFrom('acceso_usuario as au')
    .innerJoin('portal as p', 'p.id', 'au.portal_id')
    .innerJoin('rol as r', 'r.id', 'au.rol_id')
    .select([
      'p.codigo as portalCodigo',
      'p.nombre as portalNombre',
      'p.disponible',
      'p.orden',
      'r.id as rolId',
      'r.codigo as rolCodigo',
      'r.nombre as rolNombre',
    ])
    .where('au.usuario_id', '=', usuarioId)
    .where('r.activo', '=', true)
    .orderBy('p.orden')
    .execute();
  if (accesos.length === 0) return [];

  const permisos = await db
    .selectFrom('rol_permiso as rp')
    .innerJoin('permiso as pe', 'pe.id', 'rp.permiso_id')
    .select(['rp.rol_id as rolId', 'pe.recurso', 'pe.accion', 'rp.alcance'])
    .where(
      'rp.rol_id',
      'in',
      accesos.map((a) => a.rolId),
    )
    .execute();

  return accesos.map((a) => ({
    codigo: a.portalCodigo,
    nombre: a.portalNombre,
    disponible: a.disponible,
    rol: { id: a.rolId, codigo: a.rolCodigo, nombre: a.rolNombre },
    permisos: permisos
      .filter((p) => p.rolId === a.rolId)
      .map((p) => `${p.recurso}.${p.accion}`)
      .sort(),
    alcances: Object.fromEntries(
      permisos
        .filter((p) => p.rolId === a.rolId)
        .map((p) => [`${p.recurso}.${p.accion}`, p.alcance as 'todos' | 'propio']),
    ),
  }));
}

export const tienePermiso = (portal: PortalDelUsuario, recurso: string, accion: string) =>
  portal.permisos.includes(`${recurso}.${accion}`);

/** Alcance del permiso (todos o propio), o null si el rol no lo tiene. Lo usan los módulos de pacientes, agenda e historial. */
export const alcanceDe = (portal: PortalDelUsuario, recurso: string, accion: string) =>
  portal.alcances[`${recurso}.${accion}`] ?? null;
