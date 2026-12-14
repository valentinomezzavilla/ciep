import {
  PORTALES,
  type Aviso,
  type Contacto,
  type ConversacionDetalle,
  type ConversacionResumen,
  type Mensaje,
} from '@ciep/shared';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { CifradorClinico } from '../../core/crypto/clinico';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado, prohibido } from '../../core/http/errores';
import { equiposDelUsuario, usuariosDelEquipo } from '../equipos/equipos.service';
import { notificar, usuariosConPermiso } from '../notificaciones/notificaciones.service';

/**
 * Etapa 8 · Comunicación interna (RF-64 a RF-66). Criterios en D-050:
 * - Conversación del equipo: solo sus integrantes vigentes (un equipo archivado deja de tener chat).
 * - Directa: entre dos usuarios activos del portal CENTRO.
 * - El texto se cifra como lo clínico (puede mencionar pacientes) y nunca va a la auditoría ni a la
 *   notificación, que solo dice quién escribió.
 */

const POR_PAGINA = 50;
const contexto = (mensajeId: string) => `mensaje:${mensajeId}`;

/** Usuarios activos con acceso al portal CENTRO (nombre y rol), para directas y avisos. */
export async function contactos(db: Db, usuarioId: string): Promise<Contacto[]> {
  const filas = await db
    .selectFrom('acceso_usuario as au')
    .innerJoin('portal as po', 'po.id', 'au.portal_id')
    .innerJoin('rol as r', 'r.id', 'au.rol_id')
    .innerJoin('usuario as u', 'u.id', 'au.usuario_id')
    .select(['u.id', 'u.nombre', 'u.apellido', 'r.nombre as rol'])
    .where('po.codigo', '=', PORTALES.CENTRO)
    .where('u.estado', '=', 'ACTIVO')
    .where('u.id', '!=', usuarioId)
    .orderBy('u.apellido')
    .orderBy('u.nombre')
    .execute();
  return filas.map((f) => ({ usuarioId: f.id, nombre: `${f.nombre} ${f.apellido}`, rol: f.rol }));
}

async function esContacto(db: Db, usuarioId: string): Promise<boolean> {
  const fila = await db
    .selectFrom('acceso_usuario as au')
    .innerJoin('portal as po', 'po.id', 'au.portal_id')
    .innerJoin('usuario as u', 'u.id', 'au.usuario_id')
    .select('u.id')
    .where('po.codigo', '=', PORTALES.CENTRO)
    .where('u.estado', '=', 'ACTIVO')
    .where('u.id', '=', usuarioId)
    .executeTakeFirst();
  return !!fila;
}

const noLeidosDe = (usuarioId: string) =>
  sql<number>`(
    SELECT count(*)::int FROM mensaje m
    LEFT JOIN lectura_conversacion l ON l.conversacion_id = m.conversacion_id AND l.usuario_id = ${usuarioId}
    WHERE m.conversacion_id = c.id AND m.autor_id <> ${usuarioId}
      AND m.creado_en > coalesce(l.leido_hasta, '-infinity'::timestamptz)
  )`;

/** RF-64: las conversaciones del usuario (sus equipos, aunque todavía no tengan mensajes, y directas). */
export async function conversacionesDe(db: Db, usuarioId: string): Promise<ConversacionResumen[]> {
  const equipos = await equiposDelUsuario(db, usuarioId);
  const deEquipo = equipos.length
    ? await db
        .selectFrom('equipo as e')
        .leftJoin('conversacion as c', 'c.equipo_id', 'e.id')
        .select([
          'e.id as equipoId',
          'e.nombre',
          'c.id',
          'c.ultimo_mensaje_en',
          sql<number | null>`CASE WHEN c.id IS NULL THEN 0 ELSE ${noLeidosDe(usuarioId)} END`.as(
            'noLeidos',
          ),
        ])
        .where('e.id', 'in', equipos)
        .execute()
    : [];
  const directas = await db
    .selectFrom('conversacion as c')
    .innerJoin('usuario as u', (j) =>
      j.on(
        sql<boolean>`u.id = CASE WHEN c.usuario_a = ${usuarioId} THEN c.usuario_b ELSE c.usuario_a END`,
      ),
    )
    .select([
      'c.id',
      'u.id as otro',
      'u.nombre',
      'u.apellido',
      'c.ultimo_mensaje_en',
      noLeidosDe(usuarioId).as('noLeidos'),
    ])
    .where('c.tipo', '=', 'DIRECTA')
    .where((eb) => eb.or([eb('c.usuario_a', '=', usuarioId), eb('c.usuario_b', '=', usuarioId)]))
    .where('c.ultimo_mensaje_en', 'is not', null)
    .execute();
  const lista: ConversacionResumen[] = [
    ...deEquipo.map((f) => ({
      id: f.id,
      tipo: 'EQUIPO' as const,
      titulo: `Equipo ${f.nombre}`,
      equipoId: f.equipoId,
      usuarioId: null,
      ultimoMensajeEn: f.ultimo_mensaje_en?.toISOString() ?? null,
      noLeidos: f.noLeidos ?? 0,
    })),
    ...directas.map((f) => ({
      id: f.id,
      tipo: 'DIRECTA' as const,
      titulo: `${f.nombre} ${f.apellido}`,
      equipoId: null,
      usuarioId: f.otro,
      ultimoMensajeEn: f.ultimo_mensaje_en?.toISOString() ?? null,
      noLeidos: f.noLeidos ?? 0,
    })),
  ];
  return lista.sort(
    (a, b) =>
      (b.ultimoMensajeEn ?? '').localeCompare(a.ultimoMensajeEn ?? '') ||
      a.titulo.localeCompare(b.titulo, 'es'),
  );
}

export async function totalNoLeidos(db: Db, usuarioId: string): Promise<number> {
  return (await conversacionesDe(db, usuarioId)).reduce((t, c) => t + c.noLeidos, 0);
}

/** Abre (o crea) la conversación del equipo o la directa con otro usuario. */
export async function abrirConversacion(
  db: Db,
  usuarioId: string,
  destino: { equipoId: string } | { usuarioId: string },
): Promise<{ id: string }> {
  if ('equipoId' in destino) {
    if (!(await equiposDelUsuario(db, usuarioId)).includes(destino.equipoId))
      throw noEncontrado('No se encontró el equipo');
    await db
      .insertInto('conversacion')
      .values({ tipo: 'EQUIPO', equipo_id: destino.equipoId })
      .onConflict((oc) => oc.column('equipo_id').doNothing())
      .execute();
    const c = await db
      .selectFrom('conversacion')
      .select('id')
      .where('equipo_id', '=', destino.equipoId)
      .executeTakeFirstOrThrow();
    return { id: c.id };
  }
  if (destino.usuarioId === usuarioId)
    throw new ErrorApp(422, 'DESTINO_INVALIDO', 'Elegí a otra persona');
  if (!(await esContacto(db, destino.usuarioId))) throw noEncontrado('No se encontró el usuario');
  const [a, b] = [usuarioId, destino.usuarioId].sort() as [string, string];
  await db
    .insertInto('conversacion')
    .values({ tipo: 'DIRECTA', usuario_a: a, usuario_b: b })
    .onConflict((oc) =>
      oc.columns(['usuario_a', 'usuario_b']).where('tipo', '=', 'DIRECTA').doNothing(),
    )
    .execute();
  const c = await db
    .selectFrom('conversacion')
    .select('id')
    .where('tipo', '=', 'DIRECTA')
    .where('usuario_a', '=', a)
    .where('usuario_b', '=', b)
    .executeTakeFirstOrThrow();
  return { id: c.id };
}

/** Quién participa: 404 si el usuario no es parte (no se revela si existe). */
async function participacion(db: Db, conversacionId: string, usuarioId: string) {
  const c = await db
    .selectFrom('conversacion as c')
    .leftJoin('equipo as e', 'e.id', 'c.equipo_id')
    .select(['c.id', 'c.tipo', 'c.equipo_id', 'c.usuario_a', 'c.usuario_b', 'e.nombre'])
    .where('c.id', '=', conversacionId)
    .executeTakeFirst();
  if (!c) throw noEncontrado('No se encontró la conversación');
  if (c.tipo === 'EQUIPO') {
    const integrantes = await usuariosDelEquipo(db, c.equipo_id!);
    if (!integrantes.includes(usuarioId)) throw noEncontrado('No se encontró la conversación');
    return {
      tipo: 'EQUIPO' as const,
      titulo: `Equipo ${c.nombre}`,
      equipo: c.nombre!,
      destinatarios: integrantes.filter((u) => u !== usuarioId),
    };
  }
  if (c.usuario_a !== usuarioId && c.usuario_b !== usuarioId)
    throw noEncontrado('No se encontró la conversación');
  const otro = c.usuario_a === usuarioId ? c.usuario_b! : c.usuario_a!;
  const u = await db
    .selectFrom('usuario')
    .select(['nombre', 'apellido', 'estado'])
    .where('id', '=', otro)
    .executeTakeFirstOrThrow();
  return {
    tipo: 'DIRECTA' as const,
    titulo: `${u.nombre} ${u.apellido}`,
    equipo: null,
    destinatarios: u.estado === 'ACTIVO' ? [otro] : [],
  };
}

/** Lee la conversación (de lo más nuevo hacia atrás) y, en la primera página, la marca leída. */
export async function leerConversacion(
  db: Db,
  cifrador: CifradorClinico,
  conversacionId: string,
  usuarioId: string,
  antesDe?: string,
): Promise<ConversacionDetalle> {
  const p = await participacion(db, conversacionId, usuarioId);
  let q = db
    .selectFrom('mensaje as m')
    .innerJoin('usuario as u', 'u.id', 'm.autor_id')
    .select(['m.id', 'm.autor_id', 'm.texto', 'm.creado_en', 'u.nombre', 'u.apellido'])
    .where('m.conversacion_id', '=', conversacionId);
  if (antesDe) q = q.where('m.creado_en', '<', new Date(antesDe));
  const filas = await q
    .orderBy('m.creado_en', 'desc')
    .orderBy('m.id', 'desc')
    .limit(POR_PAGINA + 1)
    .execute();
  if (!antesDe) {
    await db
      .insertInto('lectura_conversacion')
      .values({ conversacion_id: conversacionId, usuario_id: usuarioId, leido_hasta: sql`now()` })
      .onConflict((oc) =>
        oc.columns(['conversacion_id', 'usuario_id']).doUpdateSet({ leido_hasta: sql`now()` }),
      )
      .execute();
    await db
      .updateTable('notificacion')
      .set({ leida_en: sql<Date>`now()` })
      .where('usuario_id', '=', usuarioId)
      .where('recurso', '=', 'conversacion')
      .where('recurso_id', '=', conversacionId)
      .where('leida_en', 'is', null)
      .execute();
  }
  const mensajes: Mensaje[] = filas
    .slice(0, POR_PAGINA)
    .reverse()
    .map((f) => ({
      id: f.id,
      autorId: f.autor_id,
      autor: `${f.nombre} ${f.apellido}`,
      texto: cifrador.descifrarTexto(f.texto, contexto(f.id)),
      creadoEn: f.creado_en.toISOString(),
      propio: f.autor_id === usuarioId,
    }));
  return {
    id: conversacionId,
    tipo: p.tipo,
    titulo: p.titulo,
    mensajes,
    hayMas: filas.length > POR_PAGINA,
  };
}

/** RF-64 y RF-66: guarda el mensaje cifrado y avisa una vez por conversación mientras no se lea. */
export async function enviarMensaje(
  db: Db,
  cifrador: CifradorClinico,
  conversacionId: string,
  texto: string,
  actor: Actor,
): Promise<Mensaje> {
  const usuarioId = actor.usuarioId!;
  const p = await participacion(db, conversacionId, usuarioId);
  return db.transaction().execute(async (trx) => {
    const id = randomUUID();
    const m = await trx
      .insertInto('mensaje')
      .values({
        id,
        conversacion_id: conversacionId,
        autor_id: usuarioId,
        texto: cifrador.cifrarTexto(texto, contexto(id)),
      })
      .returning('creado_en')
      .executeTakeFirstOrThrow();
    await trx
      .updateTable('conversacion')
      .set({ ultimo_mensaje_en: m.creado_en })
      .where('id', '=', conversacionId)
      .execute();
    await trx
      .insertInto('lectura_conversacion')
      .values({ conversacion_id: conversacionId, usuario_id: usuarioId, leido_hasta: m.creado_en })
      .onConflict((oc) =>
        oc.columns(['conversacion_id', 'usuario_id']).doUpdateSet({ leido_hasta: m.creado_en }),
      )
      .execute();
    await auditar(trx, {
      accion: 'MENSAJE_ENVIADO',
      actor,
      recurso: 'mensajes',
      recursoId: id,
      detalle: { conversacionId, tipo: p.tipo },
    });
    const autor = await trx
      .selectFrom('usuario')
      .select(['nombre', 'apellido'])
      .where('id', '=', usuarioId)
      .executeTakeFirstOrThrow();
    const yaAvisados = p.destinatarios.length
      ? await trx
          .selectFrom('notificacion')
          .select('usuario_id')
          .where('usuario_id', 'in', p.destinatarios)
          .where('recurso', '=', 'conversacion')
          .where('recurso_id', '=', conversacionId)
          .where('leida_en', 'is', null)
          .execute()
      : [];
    const avisados = new Set(yaAvisados.map((f) => f.usuario_id));
    await notificar(trx, {
      usuarioIds: p.destinatarios.filter((u) => !avisados.has(u)),
      tipo: 'MENSAJE',
      titulo: (p.tipo === 'EQUIPO'
        ? `Mensaje nuevo en el equipo ${p.equipo}`
        : `Mensaje nuevo de ${autor.nombre} ${autor.apellido}`
      ).slice(0, 150),
      enlace: `/centro/mensajes/${conversacionId}`,
      recurso: 'conversacion',
      recursoId: conversacionId,
      clave: `mensaje:${id}`,
    });
    return {
      id,
      autorId: usuarioId,
      autor: `${autor.nombre} ${autor.apellido}`,
      texto,
      creadoEn: m.creado_en.toISOString(),
      propio: true,
    };
  });
}

// ---- avisos (RF-65)

/**
 * Avisos vigentes (o archivados): los de todo el centro y los de los equipos del usuario. Quien modera
 * (mensajes → archivar) ve también los de los demás equipos.
 */
export async function listarAvisos(
  db: Db,
  usuarioId: string,
  opciones: { archivados: boolean; modera: boolean },
): Promise<Aviso[]> {
  const equipos = await equiposDelUsuario(db, usuarioId);
  let q = db
    .selectFrom('aviso as a')
    .innerJoin('usuario as u', 'u.id', 'a.autor_id')
    .leftJoin('equipo as e', 'e.id', 'a.equipo_id')
    .select([
      'a.id',
      'a.titulo',
      'a.cuerpo',
      'a.equipo_id',
      'e.nombre as equipo',
      'u.nombre',
      'u.apellido',
      'a.autor_id',
      'a.creado_en',
      'a.archivado_en',
    ])
    .where('a.archivado_en', opciones.archivados ? 'is not' : 'is', null);
  if (!opciones.modera)
    q = q.where((eb) =>
      eb.or([
        eb('a.equipo_id', 'is', null),
        ...(equipos.length ? [eb('a.equipo_id', 'in', equipos)] : []),
      ]),
    );
  const filas = await q.orderBy('a.creado_en', 'desc').limit(100).execute();
  return filas.map((f) => ({
    id: f.id,
    titulo: f.titulo,
    cuerpo: f.cuerpo,
    equipoId: f.equipo_id,
    equipo: f.equipo,
    autor: `${f.nombre} ${f.apellido}`,
    creadoEn: f.creado_en.toISOString(),
    archivadoEn: f.archivado_en?.toISOString() ?? null,
    puedeArchivar: !f.archivado_en && (opciones.modera || f.autor_id === usuarioId),
  }));
}

/** Publica un aviso y avisa en la app a los destinatarios (RF-66). La ruta controla quién publica. */
export async function publicarAviso(
  db: Db,
  datos: { titulo: string; cuerpo: string; equipoId: string | null },
  actor: Actor,
): Promise<{ id: string }> {
  return db.transaction().execute(async (trx) => {
    if (datos.equipoId) {
      const e = await trx
        .selectFrom('equipo')
        .select('id')
        .where('id', '=', datos.equipoId)
        .where('estado', '=', 'ACTIVO')
        .executeTakeFirst();
      if (!e) throw noEncontrado('No se encontró el equipo');
    }
    const a = await trx
      .insertInto('aviso')
      .values({
        titulo: datos.titulo,
        cuerpo: datos.cuerpo,
        equipo_id: datos.equipoId,
        autor_id: actor.usuarioId!,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'AVISO_PUBLICADO',
      actor,
      recurso: 'mensajes',
      recursoId: a.id,
      detalle: { equipoId: datos.equipoId },
    });
    const destinatarios = datos.equipoId
      ? await usuariosDelEquipo(trx, datos.equipoId)
      : await usuariosConPermiso(trx, 'mensajes', 'ver');
    await notificar(trx, {
      usuarioIds: destinatarios.filter((u) => u !== actor.usuarioId),
      tipo: 'AVISO',
      titulo: `Aviso: ${datos.titulo}`.slice(0, 150),
      enlace: '/centro/avisos',
      recurso: 'aviso',
      recursoId: a.id,
      clave: `aviso:${a.id}`,
    });
    return { id: a.id };
  });
}

export async function archivarAviso(
  db: Db,
  avisoId: string,
  actor: Actor,
  modera: boolean,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const a = await trx
      .selectFrom('aviso')
      .select(['autor_id', 'archivado_en'])
      .where('id', '=', avisoId)
      .forUpdate()
      .executeTakeFirst();
    if (!a || a.archivado_en) throw noEncontrado('No se encontró el aviso');
    if (!modera && a.autor_id !== actor.usuarioId) throw prohibido();
    await trx
      .updateTable('aviso')
      .set({ archivado_en: sql<Date>`now()`, archivado_por: actor.usuarioId })
      .where('id', '=', avisoId)
      .execute();
    await auditar(trx, {
      accion: 'AVISO_ARCHIVADO',
      actor,
      recurso: 'mensajes',
      recursoId: avisoId,
    });
  });
}
