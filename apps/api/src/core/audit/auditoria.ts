import { ACCIONES_AUDITORIA, type AccionAuditoria, type ResultadoAuditoria } from '@ciep/shared';
import type { Request } from 'express';
import type { Db } from '../db';

/** Quién hace la acción y desde dónde. Se arma desde la petición. */
export interface Actor {
  usuarioId: string | null;
  ip?: string;
  portal?: string;
}

/** Detrás de Docker o del proxy, Node entrega IPv4 como ::ffff:a.b.c.d; se guarda la IPv4 limpia. */
export const ipDe = (req: Request) => req.ip?.replace(/^::ffff:/, '');

export const actorDe = (req: Request, portal?: string): Actor => ({
  usuarioId: req.auth?.usuario.id ?? null,
  ip: ipDe(req),
  portal,
});

export interface EventoAuditable {
  accion: AccionAuditoria;
  actor: Actor;
  resultado?: ResultadoAuditoria;
  recurso?: string;
  recursoId?: string;
  pacienteId?: string;
  /** Solo identificadores y nombres de campos. Nunca contenido clínico ni datos personales (RNF-04). */
  detalle?: Record<string, unknown>;
}

/**
 * Agrega un evento a la auditoría (AD-05, RNF-05). Recibe la conexión o la transacción: cuando el
 * hecho que se audita ocurre dentro de una transacción, el evento se escribe en la misma, así
 * no queda un cambio sin registro ni un registro de algo que no pasó.
 */
export async function auditar(db: Db, evento: EventoAuditable): Promise<void> {
  await db
    .insertInto('evento_auditoria')
    .values({
      accion: evento.accion,
      categoria: ACCIONES_AUDITORIA[evento.accion].categoria,
      resultado: evento.resultado ?? 'OK',
      usuario_id: evento.actor.usuarioId,
      portal: evento.actor.portal ?? null,
      recurso: evento.recurso ?? null,
      recurso_id: evento.recursoId ?? null,
      paciente_id: evento.pacienteId ?? null,
      ip: evento.actor.ip ?? null,
      detalle: JSON.stringify(evento.detalle ?? {}),
    })
    .execute();
}
