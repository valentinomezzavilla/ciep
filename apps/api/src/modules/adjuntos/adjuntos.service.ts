import type {
  AdjuntoListado,
  CategoriaAdjunto,
  FirmanteConsentimiento,
  crearAdjuntoSchema,
} from '@ciep/shared';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { Db } from '../../core/db';
import type { CifradorClinico } from '../../core/crypto/clinico';
import { auditar, type Actor } from '../../core/audit/auditoria';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { validarArchivo } from './archivos';

const HOY = sql<Date>`(now() at time zone 'America/Argentina/Cordoba')::date`;
const conflicto = (codigo: string, mensaje: string) => new ErrorApp(409, codigo, mensaje);

/** Bloquea al paciente durante la operación; un paciente archivado no recibe adjuntos nuevos. */
async function bloquearPacienteActivo(trx: Db, pacienteId: string) {
  const p = await trx
    .selectFrom('paciente')
    .select('archivado_en')
    .where('persona_id', '=', pacienteId)
    .forUpdate()
    .executeTakeFirst();
  if (!p) throw noEncontrado('No se encontró el paciente');
  if (p.archivado_en)
    throw conflicto(
      'PACIENTE_ARCHIVADO',
      'El paciente está archivado: reactivalo para modificarlo',
    );
}

export async function existePaciente(db: Db, pacienteId: string) {
  return !!(await db
    .selectFrom('paciente')
    .select('persona_id')
    .where('persona_id', '=', pacienteId)
    .executeTakeFirst());
}

/** D-048: el texto y el archivo se guardan cifrados; el contexto ata el contenido a su fila. */
const contextoTexto = (id: string) => `adjunto:${id}:texto`;
const contextoArchivo = (id: string) => `adjunto:${id}:archivo`;

export function textoDeAdjunto(
  cifrador: CifradorClinico,
  f: { id: string; texto: string | null; cifrado: boolean },
): string | null {
  if (f.texto === null) return null;
  return f.cifrado
    ? cifrador.descifrarTexto(Buffer.from(f.texto, 'base64'), contextoTexto(f.id))
    : f.texto;
}

/** Cifra el texto y el archivo de un adjunto existente que todavía está en claro (legado). */
export function cifrarAdjuntoLegado(
  cifrador: CifradorClinico,
  f: { id: string; texto: string | null; contenido: Buffer | null },
) {
  return {
    texto:
      f.texto === null
        ? null
        : cifrador.cifrarTexto(f.texto, contextoTexto(f.id)).toString('base64'),
    contenido: f.contenido === null ? null : cifrador.cifrar(f.contenido, contextoArchivo(f.id)),
  };
}

/** Lista sin el contenido de los archivos. Solo devuelve las categorías indicadas. */
export async function listarAdjuntos(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  categorias: CategoriaAdjunto[],
): Promise<AdjuntoListado[]> {
  if (!categorias.length) return [];
  const filas = await db
    .selectFrom('adjunto as a')
    .innerJoin('usuario as u', 'u.id', 'a.registrado_por')
    .leftJoin('consentimiento as c', 'c.adjunto_id', 'a.id')
    .leftJoin('persona as f', 'f.id', 'c.firmante_id')
    .select([
      'a.id',
      'a.categoria',
      'a.titulo',
      'a.texto',
      'a.cifrado',
      'a.entrada_id',
      'a.nombre_archivo',
      'a.mime',
      'a.tamano',
      'a.registrado_en',
      'a.archivado_en',
      'a.motivo_archivo',
      sql<string>`(u.nombre || ' ' || u.apellido)`.as('registradoPor'),
      'c.id as consentimientoId',
      'c.tipo',
      sql<string | null>`(f.nombre || ' ' || f.apellido)`.as('firmante'),
      sql<string | null>`c.desde::text`.as('desde'),
      sql<string | null>`c.hasta::text`.as('hasta'),
      'c.revocado_en',
      sql<boolean>`c.revocado_en IS NULL AND c.desde <= ${HOY} AND (c.hasta IS NULL OR c.hasta >= ${HOY})`.as(
        'vigente',
      ),
    ])
    .where('a.paciente_id', '=', pacienteId)
    .where('a.categoria', 'in', categorias)
    .orderBy('a.registrado_en', 'desc')
    .orderBy('a.id')
    .limit(500)
    .execute();
  return filas.map((f) => ({
    id: f.id,
    categoria: f.categoria as CategoriaAdjunto,
    titulo: f.titulo,
    texto: textoDeAdjunto(cifrador, f),
    entradaId: f.entrada_id,
    archivo:
      f.nombre_archivo && f.mime && f.tamano !== null
        ? { nombre: f.nombre_archivo, mime: f.mime, tamano: f.tamano }
        : null,
    registradoEn: f.registrado_en.toISOString(),
    registradoPor: f.registradoPor,
    archivado: f.archivado_en !== null,
    motivoArchivo: f.motivo_archivo,
    consentimiento:
      f.consentimientoId && f.tipo && f.desde
        ? {
            id: f.consentimientoId,
            tipo: f.tipo,
            firmante: f.firmante ?? '',
            desde: f.desde,
            hasta: f.hasta,
            revocado: f.revocado_en !== null,
            vigente: f.vigente,
          }
        : null,
  }));
}

export async function categoriaDeAdjunto(db: Db, pacienteId: string, adjuntoId: string) {
  const a = await db
    .selectFrom('adjunto')
    .select('categoria')
    .where('id', '=', adjuntoId)
    .where('paciente_id', '=', pacienteId)
    .executeTakeFirst();
  if (!a) throw noEncontrado('No se encontró el adjunto');
  return a.categoria as CategoriaAdjunto;
}

export async function archivoDeAdjunto(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  adjuntoId: string,
) {
  const a = await db
    .selectFrom('adjunto')
    .select(['nombre_archivo', 'mime', 'contenido', 'cifrado'])
    .where('id', '=', adjuntoId)
    .where('paciente_id', '=', pacienteId)
    .executeTakeFirst();
  if (!a?.contenido || !a.nombre_archivo || !a.mime)
    throw noEncontrado('El adjunto no tiene archivo');
  const contenido = a.cifrado
    ? cifrador.descifrar(a.contenido, contextoArchivo(adjuntoId))
    : a.contenido;
  return { nombre: a.nombre_archivo, mime: a.mime, contenido };
}

/** RF-32: solo el autor suma archivos a su entrada, y no a una entrada archivada. */
async function exigirEntradaPropia(trx: Db, pacienteId: string, entradaId: string, actor: Actor) {
  const e = await trx
    .selectFrom('entrada_clinica')
    .select(['creada_por', 'archivada_en'])
    .where('id', '=', entradaId)
    .where('paciente_id', '=', pacienteId)
    .executeTakeFirst();
  if (!e) throw noEncontrado('No se encontró la entrada del historial');
  if (e.creada_por !== actor.usuarioId)
    throw new ErrorApp(
      403,
      'SOLO_EL_AUTOR',
      'Solo quien escribió la entrada puede sumarle archivos',
    );
  if (e.archivada_en) throw conflicto('ENTRADA_ARCHIVADA', 'La entrada está archivada');
}

/** RN-11: firma el paciente adulto o un responsable legal vigente a la fecha de inicio. */
async function validarFirmante(trx: Db, pacienteId: string, firmanteId: string, desde: string) {
  if (firmanteId !== pacienteId) {
    const vinculo = await trx
      .selectFrom('vinculo_paciente')
      .select('id')
      .where('paciente_id', '=', pacienteId)
      .where('persona_id', '=', firmanteId)
      .where('es_responsable_legal', '=', true)
      .where('desde', '<=', new Date(desde + 'T12:00:00Z'))
      .where((eb) =>
        eb.or([eb('hasta', 'is', null), eb('hasta', '>=', new Date(desde + 'T00:00:00Z'))]),
      )
      .executeTakeFirst();
    if (!vinculo)
      throw conflicto(
        'FIRMANTE_INVALIDO',
        'El firmante debe ser el paciente o su responsable legal vigente',
      );
    return;
  }
  const adulto = await trx
    .selectFrom('persona')
    .select(sql<boolean>`fecha_nacimiento + interval '18 years' <= ${desde}::date`.as('adulto'))
    .where('id', '=', pacienteId)
    .executeTakeFirstOrThrow();
  if (!adulto.adulto)
    throw conflicto('FIRMANTE_INVALIDO', 'Un menor requiere la firma de su responsable legal');
}

export async function crearAdjunto(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  d: z.infer<typeof crearAdjuntoSchema>,
  actor: Actor,
) {
  const archivo = d.archivo ? validarArchivo(d.archivo.nombre, d.archivo.contenido) : null;
  const id = randomUUID();
  const entradaId = d.categoria === 'CLINICO' ? (d.entradaId ?? null) : null;
  return db.transaction().execute(async (trx) => {
    await bloquearPacienteActivo(trx, pacienteId);
    if (entradaId) await exigirEntradaPropia(trx, pacienteId, entradaId, actor);
    if (d.categoria === 'CONSENTIMIENTO')
      await validarFirmante(trx, pacienteId, d.consentimiento.firmanteId, d.consentimiento.desde);
    const a = await trx
      .insertInto('adjunto')
      .values({
        id,
        paciente_id: pacienteId,
        categoria: d.categoria,
        titulo: d.titulo,
        texto: d.texto ? cifrador.cifrarTexto(d.texto, contextoTexto(id)).toString('base64') : null,
        nombre_archivo: d.archivo?.nombre ?? null,
        mime: archivo?.mime ?? null,
        tamano: archivo?.contenido.length ?? null,
        contenido: archivo ? cifrador.cifrar(archivo.contenido, contextoArchivo(id)) : null,
        cifrado: true,
        entrada_id: entradaId,
        registrado_por: actor.usuarioId!,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'ADJUNTO_CREADO',
      actor,
      recurso: d.categoria === 'CLINICO' ? 'historial_clinico' : 'adjuntos',
      recursoId: a.id,
      pacienteId,
      detalle: {
        categoria: d.categoria,
        conTexto: !!d.texto,
        conArchivo: !!archivo,
        ...(entradaId ? { entradaId } : {}),
      },
    });
    if (d.categoria === 'CONSENTIMIENTO') {
      const c = await trx
        .insertInto('consentimiento')
        .values({
          paciente_id: pacienteId,
          firmante_id: d.consentimiento.firmanteId,
          tipo: d.consentimiento.tipo,
          desde: d.consentimiento.desde,
          hasta: d.consentimiento.hasta ?? null,
          registrado_por: actor.usuarioId!,
          adjunto_id: a.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'CONSENTIMIENTO_CREADO',
        actor,
        recurso: 'adjuntos',
        recursoId: c.id,
        pacienteId,
        detalle: { adjuntoId: a.id },
      });
      return { id: a.id, consentimientoId: c.id };
    }
    return { id: a.id, consentimientoId: null };
  });
}

/** Borrado lógico (nada se elimina). Un consentimiento no se archiva: se revoca. */
export async function archivarAdjunto(
  db: Db,
  pacienteId: string,
  adjuntoId: string,
  motivo: string,
  actor: Actor,
) {
  await db.transaction().execute(async (trx) => {
    await bloquearPacienteActivo(trx, pacienteId);
    const a = await trx
      .selectFrom('adjunto')
      .select(['categoria', 'archivado_en'])
      .where('id', '=', adjuntoId)
      .where('paciente_id', '=', pacienteId)
      .forUpdate()
      .executeTakeFirst();
    if (!a) throw noEncontrado('No se encontró el adjunto');
    if (a.categoria === 'CONSENTIMIENTO')
      throw conflicto(
        'ADJUNTO_CONSENTIMIENTO',
        'Un consentimiento no se archiva: revocalo si dejó de tener efecto',
      );
    if (a.archivado_en) throw conflicto('ADJUNTO_ARCHIVADO', 'El adjunto ya está archivado');
    await trx
      .updateTable('adjunto')
      .set({
        archivado_en: sql<Date>`now()`,
        archivado_por: actor.usuarioId!,
        motivo_archivo: motivo,
      })
      .where('id', '=', adjuntoId)
      .execute();
    await auditar(trx, {
      accion: 'ADJUNTO_ARCHIVADO',
      actor,
      recurso: a.categoria === 'CLINICO' ? 'historial_clinico' : 'adjuntos',
      recursoId: adjuntoId,
      pacienteId,
    });
  });
}

export async function revocarConsentimiento(
  db: Db,
  pacienteId: string,
  consentimientoId: string,
  motivo: string,
  actor: Actor,
) {
  await db.transaction().execute(async (trx) => {
    await bloquearPacienteActivo(trx, pacienteId);
    const c = await trx
      .updateTable('consentimiento')
      .set({ revocado_en: sql<Date>`now()`, motivo_revocacion: motivo })
      .where('id', '=', consentimientoId)
      .where('paciente_id', '=', pacienteId)
      .where('revocado_en', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (!c) throw noEncontrado('No se encontró el consentimiento vigente');
    await auditar(trx, {
      accion: 'CONSENTIMIENTO_REVOCADO',
      actor,
      recurso: 'adjuntos',
      recursoId: consentimientoId,
      pacienteId,
    });
  });
}

/** El paciente y sus responsables legales vigentes (posibles firmantes de un consentimiento). */
export async function firmantesDe(db: Db, pacienteId: string): Promise<FirmanteConsentimiento[]> {
  const paciente = await db
    .selectFrom('persona')
    .select(['id', 'nombre', 'apellido'])
    .where('id', '=', pacienteId)
    .executeTakeFirst();
  if (!paciente) throw noEncontrado('No se encontró el paciente');
  const responsables = await db
    .selectFrom('vinculo_paciente as v')
    .innerJoin('persona as p', 'p.id', 'v.persona_id')
    .select(['p.id', 'p.nombre', 'p.apellido'])
    .where('v.paciente_id', '=', pacienteId)
    .where('v.es_responsable_legal', '=', true)
    .where(sql<boolean>`v.desde <= ${HOY} AND (v.hasta IS NULL OR v.hasta >= ${HOY})`)
    .execute();
  return [paciente, ...responsables];
}
