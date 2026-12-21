import { PORTALES, type Notificacion } from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { noEncontrado } from '../../core/http/errores';

export interface NuevaNotificacion {
  usuarioIds: string[];
  /** Código en mayúsculas, por ejemplo ALERTA_ABIERTA. */
  tipo: string;
  /** Texto armado por el servidor: nunca contenido clínico ni datos del paciente (el nombre se resuelve al listar). */
  titulo: string;
  cuerpo?: string;
  enlace?: string;
  pacienteId?: string;
  recurso?: string;
  recursoId?: string;
  /** Base de la clave de idempotencia; se le agrega el destinatario. Repetir el hecho no duplica el aviso. */
  clave: string;
}

/**
 * A3/A4: agrega notificaciones a la bandeja de salida en la transacción del hecho que las origina.
 * El canal "en la app" se entrega al crearse (la fila es lo que ve el destinatario); los canales externos
 * de la Fase 3 quedarán PENDIENTES para un despachador con reintentos.
 */
export async function notificar(trx: Db, n: NuevaNotificacion): Promise<number> {
  const destinatarios = [...new Set(n.usuarioIds)];
  if (!destinatarios.length) return 0;
  const filas = await trx
    .insertInto('notificacion')
    .values(
      destinatarios.map((usuarioId) => ({
        usuario_id: usuarioId,
        canal: 'APP',
        tipo: n.tipo,
        titulo: n.titulo,
        cuerpo: n.cuerpo ?? null,
        enlace: n.enlace ?? null,
        paciente_id: n.pacienteId ?? null,
        recurso: n.recurso ?? null,
        recurso_id: n.recursoId ?? null,
        estado: 'ENVIADA',
        enviada_en: sql<Date>`now()`,
        clave_idempotencia: `${n.clave}:${usuarioId}`,
      })),
    )
    .onConflict((oc) => oc.column('clave_idempotencia').doNothing())
    .returning('id')
    .execute();
  return filas.length;
}

/**
 * Usuarios activos cuyo rol en el portal (CENTRO por defecto) tiene el permiso indicado (con cualquier
 * alcance). Sirve para no avisar a quien no podría abrir lo que se le avisa. Con `candidatos`, filtra
 * solo entre ellos.
 */
export async function usuariosConPermiso(
  db: Db,
  recurso: string,
  accion: string,
  candidatos?: string[],
  portal: string = PORTALES.CENTRO,
): Promise<string[]> {
  if (candidatos && !candidatos.length) return [];
  let q = db
    .selectFrom('acceso_usuario as au')
    .innerJoin('usuario as u', 'u.id', 'au.usuario_id')
    .innerJoin('portal as po', 'po.id', 'au.portal_id')
    .innerJoin('rol_permiso as rp', 'rp.rol_id', 'au.rol_id')
    .innerJoin('permiso as pe', 'pe.id', 'rp.permiso_id')
    .select('u.id')
    .distinct()
    .where('u.estado', '=', 'ACTIVO')
    .where('po.codigo', '=', portal)
    .where('pe.recurso', '=', recurso)
    .where('pe.accion', '=', accion);
  if (candidatos) q = q.where('u.id', 'in', candidatos);
  return (await q.execute()).map((f) => f.id);
}

const POR_PAGINA = 30;

/** RF-66: bandeja del usuario, de lo más nuevo a lo más viejo. Solo las propias. */
export async function listarNotificaciones(
  db: Db,
  usuarioId: string,
  filtros: { soloNoLeidas: boolean; antesDe?: string },
): Promise<{ items: Notificacion[]; hayMas: boolean }> {
  let q = db
    .selectFrom('notificacion as n')
    .leftJoin('persona as p', 'p.id', 'n.paciente_id')
    .select([
      'n.id',
      'n.tipo',
      'n.titulo',
      'n.cuerpo',
      'n.enlace',
      'n.paciente_id',
      'p.nombre',
      'p.apellido',
      'n.creada_en',
      'n.leida_en',
    ])
    .where('n.usuario_id', '=', usuarioId)
    .where('n.canal', '=', 'APP');
  if (filtros.soloNoLeidas) q = q.where('n.leida_en', 'is', null);
  if (filtros.antesDe) q = q.where('n.creada_en', '<', new Date(filtros.antesDe));
  const filas = await q
    .orderBy('n.creada_en', 'desc')
    .orderBy('n.id', 'desc')
    .limit(POR_PAGINA + 1)
    .execute();
  return {
    hayMas: filas.length > POR_PAGINA,
    items: filas.slice(0, POR_PAGINA).map((f) => ({
      id: f.id,
      tipo: f.tipo,
      titulo: f.titulo,
      cuerpo: f.cuerpo,
      enlace: f.enlace,
      paciente:
        f.paciente_id && f.nombre
          ? { id: f.paciente_id, nombre: f.nombre, apellido: f.apellido ?? '' }
          : null,
      creadaEn: f.creada_en.toISOString(),
      leida: f.leida_en !== null,
    })),
  };
}

export async function contarNoLeidas(db: Db, usuarioId: string): Promise<number> {
  const r = await db
    .selectFrom('notificacion')
    .select((eb) => eb.fn.countAll<string>().as('n'))
    .where('usuario_id', '=', usuarioId)
    .where('canal', '=', 'APP')
    .where('leida_en', 'is', null)
    .executeTakeFirstOrThrow();
  return Number(r.n);
}

export async function marcarLeida(db: Db, usuarioId: string, id: string): Promise<void> {
  const r = await db
    .updateTable('notificacion')
    .set({ leida_en: sql<Date>`coalesce(leida_en, now())` })
    .where('id', '=', id)
    .where('usuario_id', '=', usuarioId)
    .executeTakeFirst();
  if (!r.numUpdatedRows) throw noEncontrado('No se encontró la notificación');
}

export async function marcarTodasLeidas(db: Db, usuarioId: string): Promise<number> {
  const r = await db
    .updateTable('notificacion')
    .set({ leida_en: sql<Date>`now()` })
    .where('usuario_id', '=', usuarioId)
    .where('leida_en', 'is', null)
    .executeTakeFirst();
  return Number(r.numUpdatedRows);
}
