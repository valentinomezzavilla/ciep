import type {
  ActualizarInstitucionInput,
  ContactoInstitucion,
  CrearContactoInstitucionInput,
  CrearInstitucionInput,
  InstitucionDetalle,
  InstitucionListado,
  InstitucionOpcion,
  Pagina,
  RequisitoInstitucion,
  TipoInstitucion,
  VinculadosInstitucion,
  Zona,
} from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';

/**
 * Fase 2 · D1. Instituciones (RF-D10 a RF-D14, AD-D08) y catálogo de zonas. Nada se borra: se archiva
 * (RN-D18). Los datos de contacto son personales: la auditoría guarda solo nombres de campos.
 */

const codigoDe = (err: unknown) => (err as { code?: string })?.code;
const patron = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

// ---------------------------------------------------------------- zonas

const zonaDuplicada = () =>
  new ErrorApp(409, 'ZONA_DUPLICADA', 'Ya existe una zona con ese nombre', {
    nombre: 'Ya existe una zona con ese nombre',
  });

export async function listarZonas(db: Db, opciones: { soloActivas: boolean }): Promise<Zona[]> {
  let q = db.selectFrom('zona').select(['id', 'nombre', 'activa']);
  if (opciones.soloActivas) q = q.where('activa', '=', true);
  return q.orderBy('nombre').execute();
}

export async function crearZona(db: Db, nombre: string, actor: Actor): Promise<Zona> {
  try {
    return await db.transaction().execute(async (trx) => {
      const z = await trx
        .insertInto('zona')
        .values({ nombre })
        .returning(['id', 'nombre', 'activa'])
        .executeTakeFirstOrThrow();
      await auditar(trx, { accion: 'ZONA_CREADA', actor, recurso: 'zonas', recursoId: z.id });
      return z;
    });
  } catch (err) {
    if (codigoDe(err) === '23505') throw zonaDuplicada();
    throw err;
  }
}

export async function actualizarZona(
  db: Db,
  id: string,
  cambios: { nombre?: string; activa?: boolean },
  actor: Actor,
): Promise<Zona> {
  try {
    return await db.transaction().execute(async (trx) => {
      const z = await trx
        .updateTable('zona')
        .set(cambios)
        .where('id', '=', id)
        .returning(['id', 'nombre', 'activa'])
        .executeTakeFirst();
      if (!z) throw noEncontrado('No se encontró la zona');
      await auditar(trx, {
        accion: 'ZONA_EDITADA',
        actor,
        recurso: 'zonas',
        recursoId: id,
        detalle: { campos: Object.keys(cambios) },
      });
      return z;
    });
  } catch (err) {
    if (codigoDe(err) === '23505') throw zonaDuplicada();
    throw err;
  }
}

/** Las zonas elegidas tienen que existir y estar activas. */
export async function validarZonas(db: Db, ids: (string | null | undefined)[]) {
  const unicas = [...new Set(ids.filter((i): i is string => !!i))];
  if (!unicas.length) return;
  const filas = await db
    .selectFrom('zona')
    .select('id')
    .where('id', 'in', unicas)
    .where('activa', '=', true)
    .execute();
  if (filas.length !== unicas.length)
    throw new ErrorApp(
      400,
      'ZONA_INVALIDA',
      'Alguna de las zonas elegidas no existe o está inactiva',
    );
}

// ---------------------------------------------------------------- instituciones

type FilaInstitucion = {
  id: string;
  nombre: string;
  tipo: string;
  zona_id: string | null;
  zona_nombre: string | null;
  archivada_en: Date | null;
  pacientes: string | number | bigint | null;
};

const aListado = (f: FilaInstitucion): InstitucionListado => ({
  id: f.id,
  nombre: f.nombre,
  tipo: f.tipo as TipoInstitucion,
  zona: f.zona_id ? { id: f.zona_id, nombre: f.zona_nombre ?? '' } : null,
  archivada: f.archivada_en !== null,
  cantidadPacientes: Number(f.pacientes),
});

function consultaInstituciones(db: Db) {
  return db
    .selectFrom('institucion as i')
    .leftJoin('zona as z', 'z.id', 'i.zona_id')
    .select((eb) => [
      'i.id',
      'i.nombre',
      'i.tipo',
      'i.zona_id',
      'z.nombre as zona_nombre',
      'i.archivada_en',
      eb
        .selectFrom('paciente as p')
        .select(eb.fn.countAll<string>().as('n'))
        .whereRef('p.institucion_id', '=', 'i.id')
        .where('p.archivado_en', 'is', null)
        .as('pacientes'),
    ]);
}

/**
 * RF-D10. `soloIds` acota al alcance "propio" del DAI (instituciones de sus asignaciones, desde D2;
 * hasta entonces la lista queda vacía: se falla cerrado).
 */
export async function listarInstituciones(
  db: Db,
  filtros: {
    q?: string;
    tipo?: string;
    zonaId?: string;
    archivadas: boolean;
    pagina: number;
    porPagina: number;
  },
  soloIds: string[] | null,
): Promise<Pagina<InstitucionListado>> {
  if (soloIds && !soloIds.length)
    return { items: [], total: 0, pagina: filtros.pagina, porPagina: filtros.porPagina };
  let base = db.selectFrom('institucion as i');
  if (soloIds) base = base.where('i.id', 'in', soloIds);
  if (!filtros.archivadas) base = base.where('i.archivada_en', 'is', null);
  if (filtros.tipo) base = base.where('i.tipo', '=', filtros.tipo);
  if (filtros.zonaId) base = base.where('i.zona_id', '=', filtros.zonaId);
  if (filtros.q) base = base.where('i.nombre', 'ilike', patron(filtros.q));
  const { total } = await base
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  let q = consultaInstituciones(db);
  if (soloIds) q = q.where('i.id', 'in', soloIds);
  if (!filtros.archivadas) q = q.where('i.archivada_en', 'is', null);
  if (filtros.tipo) q = q.where('i.tipo', '=', filtros.tipo);
  if (filtros.zonaId) q = q.where('i.zona_id', '=', filtros.zonaId);
  if (filtros.q) q = q.where('i.nombre', 'ilike', patron(filtros.q));
  const filas = await q
    .orderBy(sql`lower(i.nombre)`)
    .limit(filtros.porPagina)
    .offset((filtros.pagina - 1) * filtros.porPagina)
    .execute();
  return {
    items: filas.map(aListado),
    total: Number(total),
    pagina: filtros.pagina,
    porPagina: filtros.porPagina,
  };
}

/** Instituciones activas con su domicilio, para el mapa (D-060). */
export async function institucionesParaMapa(db: Db) {
  const filas = await db
    .selectFrom('institucion as i')
    .leftJoin('zona as z', 'z.id', 'i.zona_id')
    .select(['i.id', 'i.nombre', 'i.tipo', 'i.domicilio', 'z.nombre as zona'])
    .where('i.archivada_en', 'is', null)
    .orderBy(sql`lower(i.nombre)`)
    .execute();
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    tipoInstitucion: f.tipo as TipoInstitucion,
    direccion: f.domicilio,
    zonas: f.zona ? [f.zona] : [],
  }));
}

/** Para el selector de la ficha del paciente: solo activas, hasta 20, por nombre. */
export async function opcionesDeInstitucion(db: Db, q?: string): Promise<InstitucionOpcion[]> {
  let consulta = db
    .selectFrom('institucion')
    .select(['id', 'nombre', 'tipo'])
    .where('archivada_en', 'is', null);
  if (q) consulta = consulta.where('nombre', 'ilike', patron(q));
  const filas = await consulta
    .orderBy(sql`lower(nombre)`)
    .limit(20)
    .execute();
  return filas.map((f) => ({ id: f.id, nombre: f.nombre, tipo: f.tipo as TipoInstitucion }));
}

export async function obtenerInstitucion(db: Db, id: string): Promise<InstitucionDetalle> {
  const fila = await consultaInstituciones(db)
    .select(['i.domicilio', 'i.observaciones', 'i.creada_por_migracion', 'i.motivo_archivo'])
    .where('i.id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró la institución');
  const [contactos, requisitos] = await Promise.all([
    db
      .selectFrom('contacto_institucion')
      .select(['id', 'nombre', 'cargo', 'telefono', 'correo'])
      .where('institucion_id', '=', id)
      .where('archivado_en', 'is', null)
      .orderBy('nombre')
      .execute(),
    db
      .selectFrom('requisito_institucion')
      .select(['id', 'descripcion'])
      .where('institucion_id', '=', id)
      .where('archivado_en', 'is', null)
      .orderBy('creado_en')
      .execute(),
  ]);
  return {
    ...aListado(fila),
    domicilio: fila.domicilio,
    observaciones: fila.observaciones,
    creadaPorMigracion: fila.creada_por_migracion,
    motivoArchivo: fila.motivo_archivo,
    contactos: contactos as ContactoInstitucion[],
    requisitos: requisitos as RequisitoInstitucion[],
  };
}

/** La institución existe y no está archivada (para elegirla en una ficha). */
export async function exigirInstitucionActiva(db: Db, id: string) {
  const f = await db
    .selectFrom('institucion')
    .select('archivada_en')
    .where('id', '=', id)
    .executeTakeFirst();
  if (!f || f.archivada_en)
    throw new ErrorApp(400, 'INSTITUCION_INVALIDA', 'La institución no existe o está archivada', {
      institucionId: 'Elegí una institución activa',
    });
}

export async function crearInstitucion(
  db: Db,
  datos: CrearInstitucionInput,
  actor: Actor,
): Promise<InstitucionDetalle> {
  await validarZonas(db, [datos.zonaId]);
  const id = await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('institucion')
      .values({
        nombre: datos.nombre,
        tipo: datos.tipo,
        domicilio: datos.domicilio ?? null,
        zona_id: datos.zonaId ?? null,
        observaciones: datos.observaciones ?? null,
        creada_por: actor.usuarioId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'INSTITUCION_CREADA',
      actor,
      recurso: 'instituciones',
      recursoId: id,
      detalle: { tipo: datos.tipo },
    });
    return id;
  });
  return obtenerInstitucion(db, id);
}

export async function actualizarInstitucion(
  db: Db,
  id: string,
  cambios: ActualizarInstitucionInput,
  actor: Actor,
): Promise<InstitucionDetalle> {
  if (cambios.zonaId) await validarZonas(db, [cambios.zonaId]);
  await db.transaction().execute(async (trx) => {
    const f = await trx
      .updateTable('institucion')
      .set({
        ...(cambios.nombre !== undefined && { nombre: cambios.nombre }),
        ...(cambios.tipo !== undefined && { tipo: cambios.tipo }),
        ...(cambios.domicilio !== undefined && { domicilio: cambios.domicilio }),
        ...(cambios.zonaId !== undefined && { zona_id: cambios.zonaId }),
        ...(cambios.observaciones !== undefined && { observaciones: cambios.observaciones }),
        actualizada_en: sql<Date>`now()`,
      })
      .where('id', '=', id)
      .returning('id')
      .executeTakeFirst();
    if (!f) throw noEncontrado('No se encontró la institución');
    await auditar(trx, {
      accion: 'INSTITUCION_EDITADA',
      actor,
      recurso: 'instituciones',
      recursoId: id,
      detalle: { campos: Object.keys(cambios) },
    });
  });
  return obtenerInstitucion(db, id);
}

/** RF-D14 · RN-D18: archivar conserva el historial; los pacientes que la tienen la siguen mostrando. */
export async function archivarInstitucion(
  db: Db,
  id: string,
  motivo: string | null,
  actor: Actor,
): Promise<InstitucionDetalle> {
  await db.transaction().execute(async (trx) => {
    const f = await trx
      .selectFrom('institucion')
      .select('archivada_en')
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!f) throw noEncontrado('No se encontró la institución');
    if ((f.archivada_en !== null) === (motivo !== null)) return;
    await trx
      .updateTable('institucion')
      .set(
        motivo
          ? {
              archivada_en: sql<Date>`now()`,
              archivada_por: actor.usuarioId,
              motivo_archivo: motivo,
            }
          : { archivada_en: null, archivada_por: null, motivo_archivo: null },
      )
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: motivo ? 'INSTITUCION_ARCHIVADA' : 'INSTITUCION_REACTIVADA',
      actor,
      recurso: 'instituciones',
      recursoId: id,
    });
  });
  return obtenerInstitucion(db, id);
}

async function exigirInstitucion(db: Db, id: string) {
  const f = await db.selectFrom('institucion').select('id').where('id', '=', id).executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró la institución');
}

// ---- contactos (RF-D11)

export async function crearContacto(
  db: Db,
  institucionId: string,
  datos: CrearContactoInstitucionInput,
  actor: Actor,
): Promise<ContactoInstitucion> {
  await exigirInstitucion(db, institucionId);
  return db.transaction().execute(async (trx) => {
    const c = await trx
      .insertInto('contacto_institucion')
      .values({
        institucion_id: institucionId,
        nombre: datos.nombre,
        cargo: datos.cargo ?? null,
        telefono: datos.telefono ?? null,
        correo: datos.correo ?? null,
      })
      .returning(['id', 'nombre', 'cargo', 'telefono', 'correo'])
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'CONTACTO_INSTITUCION_CREADO',
      actor,
      recurso: 'instituciones',
      recursoId: institucionId,
      detalle: { contactoId: c.id },
    });
    return c as ContactoInstitucion;
  });
}

export async function actualizarContacto(
  db: Db,
  institucionId: string,
  contactoId: string,
  cambios: Partial<CrearContactoInstitucionInput>,
  actor: Actor,
): Promise<ContactoInstitucion> {
  return db.transaction().execute(async (trx) => {
    const c = await trx
      .updateTable('contacto_institucion')
      .set(cambios)
      .where('id', '=', contactoId)
      .where('institucion_id', '=', institucionId)
      .where('archivado_en', 'is', null)
      .returning(['id', 'nombre', 'cargo', 'telefono', 'correo'])
      .executeTakeFirst();
    if (!c) throw noEncontrado('No se encontró el contacto');
    await auditar(trx, {
      accion: 'CONTACTO_INSTITUCION_EDITADO',
      actor,
      recurso: 'instituciones',
      recursoId: institucionId,
      detalle: { contactoId, campos: Object.keys(cambios) },
    });
    return c as ContactoInstitucion;
  });
}

export async function archivarContacto(
  db: Db,
  institucionId: string,
  contactoId: string,
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const c = await trx
      .updateTable('contacto_institucion')
      .set({ archivado_en: sql<Date>`now()`, archivado_por: actor.usuarioId })
      .where('id', '=', contactoId)
      .where('institucion_id', '=', institucionId)
      .where('archivado_en', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (!c) throw noEncontrado('No se encontró el contacto');
    await auditar(trx, {
      accion: 'CONTACTO_INSTITUCION_ARCHIVADO',
      actor,
      recurso: 'instituciones',
      recursoId: institucionId,
      detalle: { contactoId },
    });
  });
}

// ---- requisitos (RF-D12)

export async function crearRequisito(
  db: Db,
  institucionId: string,
  descripcion: string,
  actor: Actor,
): Promise<RequisitoInstitucion> {
  await exigirInstitucion(db, institucionId);
  return db.transaction().execute(async (trx) => {
    const r = await trx
      .insertInto('requisito_institucion')
      .values({ institucion_id: institucionId, descripcion })
      .returning(['id', 'descripcion'])
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'REQUISITO_INSTITUCION_CREADO',
      actor,
      recurso: 'instituciones',
      recursoId: institucionId,
      detalle: { requisitoId: r.id },
    });
    return r;
  });
}

export async function archivarRequisito(
  db: Db,
  institucionId: string,
  requisitoId: string,
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .updateTable('requisito_institucion')
      .set({ archivado_en: sql<Date>`now()`, archivado_por: actor.usuarioId })
      .where('id', '=', requisitoId)
      .where('institucion_id', '=', institucionId)
      .where('archivado_en', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (!r) throw noEncontrado('No se encontró el requisito');
    await auditar(trx, {
      accion: 'REQUISITO_INSTITUCION_ARCHIVADO',
      actor,
      recurso: 'instituciones',
      recursoId: institucionId,
      detalle: { requisitoId },
    });
  });
}

/**
 * RF-D13: pacientes (no archivados) con esta institución en su ficha. Los DAI vinculados salen de las
 * asignaciones, que llegan en la Etapa D2. Solo nombre y apellido: mínimo dato.
 */
export async function vinculadosDeInstitucion(db: Db, id: string): Promise<VinculadosInstitucion> {
  await exigirInstitucion(db, id);
  const pacientes = await db
    .selectFrom('paciente as p')
    .innerJoin('persona as pe', 'pe.id', 'p.persona_id')
    .select(['pe.id', 'pe.nombre', 'pe.apellido'])
    .where('p.institucion_id', '=', id)
    .where('p.archivado_en', 'is', null)
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .execute();
  return { pacientes, dai: [] };
}
