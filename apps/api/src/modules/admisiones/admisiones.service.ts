import {
  TRANSICIONES_ADMISION,
  type EstadoAdmision,
  type AdmisionResumen,
  type AdmisionDetalle,
  type ConsentimientoResumen,
  type consentimientoSchema,
  type cambiarAdmisionSchema,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import type { Db } from '../../core/db';
import { auditar, type Actor } from '../../core/audit/auditoria';
import { ErrorApp, noEncontrado } from '../../core/http/errores';

const conflicto = (mensaje: string) => new ErrorApp(409, 'ADMISION_INVALIDA', mensaje);
export async function bloquearPaciente(db: Db, id: string) {
  const p = await db
    .selectFrom('paciente')
    .select('archivado_en')
    .where('persona_id', '=', id)
    .forUpdate()
    .executeTakeFirst();
  if (!p) throw noEncontrado('No se encontró el paciente');
  if (p.archivado_en) throw conflicto('El paciente está archivado');
}
export async function listarAdmisiones(
  db: Db,
  propios: string[] | null,
  espera = false,
): Promise<AdmisionResumen[]> {
  if (propios?.length === 0) return [];
  let q = db
    .selectFrom('admision as a')
    .innerJoin('persona as p', 'p.id', 'a.paciente_id')
    .select([
      'a.id',
      'a.paciente_id as pacienteId',
      'p.nombre',
      'p.apellido',
      'a.estado',
      'a.prioridad',
      'a.espera_desde',
    ]);
  if (propios) q = q.where('a.paciente_id', 'in', propios);
  if (espera) q = q.where('a.estado', '=', 'LISTA_ESPERA');
  const filas = await q
    .orderBy('a.prioridad')
    .orderBy('a.espera_desde')
    .orderBy('a.creada_en')
    .orderBy('a.id')
    .limit(200)
    .execute();
  return filas.map((f) => ({
    id: f.id,
    pacienteId: f.pacienteId,
    nombre: f.nombre,
    apellido: f.apellido,
    estado: f.estado as EstadoAdmision,
    prioridad: f.prioridad,
    esperaDesde: f.espera_desde?.toISOString() ?? null,
  }));
}
export async function detalleAdmision(db: Db, id: string): Promise<AdmisionDetalle> {
  const a = await db
    .selectFrom('admision as a')
    .innerJoin('persona as p', 'p.id', 'a.paciente_id')
    .select([
      'a.id',
      'a.paciente_id as pacienteId',
      'a.estado',
      'a.prioridad',
      'a.espera_desde',
      'p.nombre',
      'p.apellido',
    ])
    .where('a.id', '=', id)
    .executeTakeFirst();
  if (!a) throw noEncontrado('No se encontró la admisión');
  const cambios = await db
    .selectFrom('cambio_estado_admision as c')
    .innerJoin('usuario as u', 'u.id', 'c.responsable_id')
    .select([
      'c.id',
      'c.estado',
      'c.fecha',
      'c.responsable_id as responsableId',
      'c.motivo',
      sql<string>`(u.nombre || ' ' || u.apellido)`.as('responsableNombre'),
    ])
    .where('c.admision_id', '=', id)
    .orderBy('c.fecha')
    .orderBy('c.id')
    .execute();
  const asignaciones = await db
    .selectFrom('asignacion_paciente as a')
    .innerJoin('persona as p', 'p.id', 'a.profesional_id')
    .select([
      'a.id',
      'a.profesional_id as profesionalId',
      'p.nombre',
      'p.apellido',
      'a.desde',
      'a.hasta',
    ])
    .where('a.paciente_id', '=', a.pacienteId)
    .orderBy('a.desde', 'desc')
    .execute();
  return {
    id: a.id,
    pacienteId: a.pacienteId,
    nombre: a.nombre,
    apellido: a.apellido,
    estado: a.estado as EstadoAdmision,
    prioridad: a.prioridad,
    esperaDesde: a.espera_desde?.toISOString() ?? null,
    cambios: cambios.map((c) => ({
      ...c,
      estado: c.estado as EstadoAdmision,
      fecha: c.fecha.toISOString(),
    })),
    asignaciones: asignaciones.map((x) => ({
      ...x,
      desde: x.desde.toISOString(),
      hasta: x.hasta?.toISOString() ?? null,
    })),
  };
}
export async function crearAdmision(db: Db, pacienteId: string, motivo: string, actor: Actor) {
  return db.transaction().execute(async (trx) => {
    await bloquearPaciente(trx, pacienteId);
    const abierta = await trx
      .selectFrom('admision')
      .select('id')
      .where('paciente_id', '=', pacienteId)
      .where('estado', 'not in', ['ALTA', 'BAJA', 'DERIVACION'])
      .executeTakeFirst();
    if (abierta) throw conflicto('El paciente ya tiene una admisión abierta');
    const a = await trx
      .insertInto('admision')
      .values({ paciente_id: pacienteId, estado: 'CONSULTA_INICIAL' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('cambio_estado_admision')
      .values({
        admision_id: a.id,
        estado: 'CONSULTA_INICIAL',
        responsable_id: actor.usuarioId!,
        motivo,
      })
      .execute();
    await auditar(trx, {
      accion: 'ADMISION_CREADA',
      actor,
      recurso: 'admisiones',
      recursoId: a.id,
      pacienteId,
    });
    return a;
  });
}
export async function cambiarEstado(
  db: Db,
  id: string,
  datos: z.infer<typeof cambiarAdmisionSchema>,
  actor: Actor,
) {
  await db.transaction().execute(async (trx) => {
    const previa = await trx
      .selectFrom('admision')
      .select('paciente_id')
      .where('id', '=', id)
      .executeTakeFirst();
    if (!previa) throw noEncontrado('No se encontró la admisión');
    await bloquearPaciente(trx, previa.paciente_id);
    const a = await trx
      .selectFrom('admision')
      .selectAll()
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (!TRANSICIONES_ADMISION[a.estado as EstadoAdmision].includes(datos.estado))
      throw conflicto('Ese cambio de estado no está permitido');
    if (datos.estado === 'INGRESO') {
      const persona = await trx
        .selectFrom('persona')
        .select(
          sql<boolean>`fecha_nacimiento IS NOT NULL AND fecha_nacimiento <= (now() at time zone 'America/Argentina/Cordoba')::date`.as(
            'conFecha',
          ),
        )
        .where('id', '=', a.paciente_id)
        .executeTakeFirstOrThrow();
      if (!persona.conFecha) throw conflicto('Completá la fecha de nacimiento antes del ingreso');
      const menor = await trx
        .selectFrom('persona')
        .select(
          sql<boolean>`fecha_nacimiento + interval '18 years' > (now() at time zone 'America/Argentina/Cordoba')::date`.as(
            'menor',
          ),
        )
        .where('id', '=', a.paciente_id)
        .executeTakeFirstOrThrow();
      if (menor.menor) {
        const legal = await trx
          .selectFrom('vinculo_paciente')
          .select('id')
          .where('paciente_id', '=', a.paciente_id)
          .where('es_responsable_legal', '=', true)
          .where(
            sql<boolean>`desde <= (now() at time zone 'America/Argentina/Cordoba')::date AND (hasta IS NULL OR hasta >= (now() at time zone 'America/Argentina/Cordoba')::date)`,
          )
          .executeTakeFirst();
        if (!legal) throw conflicto('El menor necesita un responsable legal vigente');
      }
      const consentimientos = await trx
        .selectFrom('consentimiento')
        .select('tipo')
        .where('paciente_id', '=', a.paciente_id)
        .where('revocado_en', 'is', null)
        .where(
          sql<boolean>`desde <= (now() at time zone 'America/Argentina/Cordoba')::date AND (hasta IS NULL OR hasta >= (now() at time zone 'America/Argentina/Cordoba')::date)`,
        )
        .execute();
      const configuracion = await trx
        .selectFrom('configuracion')
        .select('valor')
        .where('clave', '=', 'admision_consentimientos_requeridos')
        .executeTakeFirst();
      const tipos = configuracion?.valor;
      if (
        !Array.isArray(tipos) ||
        !tipos.length ||
        tipos.some((t) => typeof t !== 'string' || !t.trim())
      )
        throw conflicto('La configuración de consentimientos requeridos es inválida');
      const vigentes = new Set(consentimientos.map((c) => c.tipo.trim().toUpperCase()));
      if (tipos.some((t) => !vigentes.has((t as string).trim().toUpperCase())))
        throw conflicto('Registrá cada consentimiento vigente requerido antes del ingreso');
      const asignado = await trx
        .selectFrom('asignacion_paciente as ap')
        .innerJoin('profesional as p', 'p.persona_id', 'ap.profesional_id')
        .select('ap.id')
        .where('ap.paciente_id', '=', a.paciente_id)
        .where('ap.hasta', 'is', null)
        .where('p.estado', '=', 'ACTIVO')
        .executeTakeFirst();
      if (!asignado) throw conflicto('Asigná un profesional activo antes del ingreso');
      const plan = await trx
        .selectFrom('plan_inicial_admision')
        .select('admision_id')
        .where('admision_id', '=', id)
        .executeTakeFirst();
      if (!plan) throw conflicto('Registrá el plan inicial antes del ingreso');
    }
    await trx
      .updateTable('admision')
      .set({
        estado: datos.estado,
        prioridad: datos.prioridad,
        espera_desde: datos.estado === 'LISTA_ESPERA' ? sql<Date>`now()` : a.espera_desde,
      })
      .where('id', '=', id)
      .execute();
    await trx
      .insertInto('cambio_estado_admision')
      .values({
        admision_id: id,
        estado: datos.estado,
        motivo: datos.motivo,
        responsable_id: actor.usuarioId!,
      })
      .execute();
    if (['ALTA', 'BAJA', 'DERIVACION'].includes(datos.estado))
      await trx
        .updateTable('asignacion_paciente')
        .set({ hasta: sql<Date>`now()` })
        .where('paciente_id', '=', a.paciente_id)
        .where('hasta', 'is', null)
        .execute();
    await auditar(trx, {
      accion: 'ADMISION_ESTADO',
      actor,
      recurso: 'admisiones',
      recursoId: id,
      pacienteId: a.paciente_id,
      detalle: { estadoAnterior: a.estado, estado: datos.estado },
    });
  });
}
export async function registrarConsentimiento(
  db: Db,
  pacienteId: string,
  d: z.infer<typeof consentimientoSchema>,
  actor: Actor,
) {
  const contenido = Buffer.from(d.adjunto.contenido, 'base64');
  const valido =
    d.adjunto.mime === 'application/pdf'
      ? contenido.subarray(0, 5).toString() === '%PDF-'
      : d.adjunto.mime === 'image/png'
        ? contenido.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : contenido.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (!valido || contenido.length > 5242880)
    throw new ErrorApp(400, 'ADJUNTO_INVALIDO', 'Adjuntá un PDF, PNG o JPEG de hasta 5 MB');
  return db.transaction().execute(async (trx) => {
    await bloquearPaciente(trx, pacienteId);
    if (d.firmanteId !== pacienteId) {
      const vinculo = await trx
        .selectFrom('vinculo_paciente')
        .select('id')
        .where('paciente_id', '=', pacienteId)
        .where('persona_id', '=', d.firmanteId)
        .where('es_responsable_legal', '=', true)
        .where('desde', '<=', new Date(d.desde + 'T12:00:00Z'))
        .where((eb) =>
          eb.or([eb('hasta', 'is', null), eb('hasta', '>=', new Date(d.desde + 'T00:00:00Z'))]),
        )
        .executeTakeFirst();
      if (!vinculo)
        throw conflicto('El firmante debe ser el paciente o su responsable legal vigente');
    } else {
      const adulto = await trx
        .selectFrom('persona')
        .select(
          sql<boolean>`fecha_nacimiento + interval '18 years' <= ${d.desde}::date`.as('adulto'),
        )
        .where('id', '=', pacienteId)
        .executeTakeFirstOrThrow();
      if (!adulto.adulto) throw conflicto('Un menor requiere la firma de su responsable legal');
    }
    const c = await trx
      .insertInto('consentimiento')
      .values({
        paciente_id: pacienteId,
        firmante_id: d.firmanteId,
        tipo: d.tipo,
        desde: d.desde,
        hasta: d.hasta ?? null,
        registrado_por: actor.usuarioId!,
        nombre_adjunto: d.adjunto.nombre,
        mime: d.adjunto.mime,
        contenido,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'CONSENTIMIENTO_CREADO',
      actor,
      recurso: 'consentimientos',
      recursoId: c.id,
      pacienteId,
    });
    return c;
  });
}
export async function consentimientosDe(
  db: Db,
  pacienteId: string,
): Promise<ConsentimientoResumen[]> {
  const filas = await db
    .selectFrom('consentimiento')
    .select([
      'id',
      'tipo',
      'firmante_id as firmanteId',
      sql<string>`desde::text`.as('desde'),
      sql<string | null>`hasta::text`.as('hasta'),
      'revocado_en',
      'nombre_adjunto as nombreAdjunto',
    ])
    .where('paciente_id', '=', pacienteId)
    .orderBy('registrado_en', 'desc')
    .execute();
  return filas.map(({ revocado_en, ...c }) => ({ ...c, revocado: revocado_en !== null }));
}
