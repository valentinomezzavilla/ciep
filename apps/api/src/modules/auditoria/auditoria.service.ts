import type {
  CategoriaAuditoria,
  ConsultarAuditoriaQuery,
  EventoAuditoriaListado,
  Pagina,
  ResultadoAuditoria,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../core/db';

const ZONA = 'America/Argentina/Cordoba';

/** RF-08: consulta paginada y filtrable (usuario, paciente, acción, categoría, resultado y fechas en hora de Córdoba). */
export async function consultarAuditoria(
  db: Db,
  filtros: ConsultarAuditoriaQuery,
): Promise<Pagina<EventoAuditoriaListado>> {
  let consulta = db.selectFrom('evento_auditoria as e');
  if (filtros.usuarioId) consulta = consulta.where('e.usuario_id', '=', filtros.usuarioId);
  if (filtros.pacienteId) consulta = consulta.where('e.paciente_id', '=', filtros.pacienteId);
  if (filtros.accion) consulta = consulta.where('e.accion', '=', filtros.accion);
  if (filtros.categoria) consulta = consulta.where('e.categoria', '=', filtros.categoria);
  if (filtros.resultado) consulta = consulta.where('e.resultado', '=', filtros.resultado);
  // Los días se interpretan en hora de Córdoba: "desde" incluye su día completo y "hasta" también.
  if (filtros.desde) {
    consulta = consulta.where(
      sql<boolean>`e.ocurrio_en >= (${filtros.desde}::date)::timestamp at time zone ${ZONA}`,
    );
  }
  if (filtros.hasta) {
    consulta = consulta.where(
      sql<boolean>`e.ocurrio_en < ((${filtros.hasta}::date + 1))::timestamp at time zone ${ZONA}`,
    );
  }

  const { total } = await consulta
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = await consulta
    .leftJoin('usuario as u', 'u.id', 'e.usuario_id')
    .select([
      'e.id',
      'e.ocurrio_en',
      'e.accion',
      'e.categoria',
      'e.resultado',
      'e.portal',
      'e.recurso',
      'e.recurso_id',
      'e.paciente_id',
      'e.detalle',
      sql<string | null>`host(e.ip)`.as('ip'),
      'u.id as usuarioId',
      'u.nombre',
      'u.apellido',
      'u.correo',
    ])
    .orderBy('e.ocurrio_en', 'desc')
    .orderBy('e.id', 'desc')
    .limit(filtros.porPagina)
    .offset((filtros.pagina - 1) * filtros.porPagina)
    .execute();

  return {
    items: filas.map((f) => ({
      id: String(f.id),
      ocurrioEn: f.ocurrio_en.toISOString(),
      usuario: f.usuarioId
        ? {
            id: f.usuarioId,
            nombre: f.nombre ?? '',
            apellido: f.apellido ?? '',
            correo: f.correo ?? '',
          }
        : null,
      accion: f.accion,
      categoria: f.categoria as CategoriaAuditoria,
      resultado: f.resultado as ResultadoAuditoria,
      portal: f.portal,
      recurso: f.recurso,
      recursoId: f.recurso_id,
      pacienteId: f.paciente_id,
      ip: f.ip,
      detalle: f.detalle as Record<string, unknown>,
    })),
    total: Number(total),
    pagina: filtros.pagina,
    porPagina: filtros.porPagina,
  };
}
