import type {
  Consultorio,
  Lugar,
  TipoConsultorio,
  TipoLugar,
  crearConsultorioSchema,
  crearLugarSchema,
  editarConsultorioSchema,
  editarLugarSchema,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';

/** RF-45 y D-046 (3): la sede con sus consultorios y los lugares externos de los talleres. */

const esViolacionUnica = (err: unknown) => (err as { code?: string })?.code === '23505';
const duplicado = (que: string) =>
  new ErrorApp(409, 'DUPLICADO', `Ya existe ${que} con ese nombre`, {
    nombre: `Ya existe ${que} con ese nombre`,
  });

export async function listarLugares(db: Db, soloActivos = false): Promise<Lugar[]> {
  let ql = db.selectFrom('lugar').select(['id', 'nombre', 'tipo', 'direccion', 'activo']);
  if (soloActivos) ql = ql.where('activo', '=', true);
  const lugares = await ql.orderBy('tipo', 'desc').orderBy('nombre').execute();
  let qc = db
    .selectFrom('consultorio')
    .select(['id', 'lugar_id', 'nombre', 'tipo', 'capacidad', 'observaciones', 'estado']);
  if (soloActivos) qc = qc.where('estado', '=', 'ACTIVO');
  const consultorios = await qc.orderBy('nombre').execute();
  return lugares.map((l) => ({
    id: l.id,
    nombre: l.nombre,
    tipo: l.tipo as TipoLugar,
    direccion: l.direccion,
    activo: l.activo,
    consultorios: consultorios
      .filter((c) => c.lugar_id === l.id)
      .map((c): Consultorio => ({
        id: c.id,
        lugarId: c.lugar_id,
        nombre: c.nombre,
        tipo: c.tipo as TipoConsultorio,
        capacidad: c.capacidad,
        observaciones: c.observaciones,
        activo: c.estado === 'ACTIVO',
      })),
  }));
}

/** Un lugar o consultorio con turnos futuros no se desactiva: primero hay que mover esos turnos. */
async function turnosFuturos(db: Db, consultorioIds: string[]): Promise<number> {
  if (!consultorioIds.length) return 0;
  const r = await db
    .selectFrom('turno')
    .select(sql<number>`count(*)::int`.as('n'))
    .where('consultorio_id', 'in', consultorioIds)
    .where('estado', 'in', ['PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION'])
    .where('fin', '>', sql<Date>`now()`)
    .executeTakeFirstOrThrow();
  return r.n;
}
const conTurnos = (n: number) =>
  new ErrorApp(
    409,
    'CONSULTORIO_CON_TURNOS',
    `Hay ${n} turno(s) futuros en ese lugar. Reprogramalos o cancelalos antes de desactivarlo.`,
  );

export async function crearLugar(
  db: Db,
  datos: z.infer<typeof crearLugarSchema>,
  actor: Actor,
): Promise<string> {
  try {
    return await db.transaction().execute(async (trx) => {
      const { id } = await trx
        .insertInto('lugar')
        .values({ nombre: datos.nombre, tipo: datos.tipo, direccion: datos.direccion ?? null })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, { accion: 'LUGAR_CREADO', actor, recurso: 'consultorios', recursoId: id });
      return id;
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw duplicado('un lugar');
    throw err;
  }
}

export async function editarLugar(
  db: Db,
  id: string,
  datos: z.infer<typeof editarLugarSchema>,
  actor: Actor,
): Promise<void> {
  if (datos.activo === false) {
    const ids = await db
      .selectFrom('consultorio')
      .select('id')
      .where('lugar_id', '=', id)
      .execute();
    const n = await turnosFuturos(
      db,
      ids.map((c) => c.id),
    );
    if (n) throw conTurnos(n);
  }
  try {
    await db.transaction().execute(async (trx) => {
      const r = await trx
        .updateTable('lugar')
        .set({
          ...(datos.nombre !== undefined && { nombre: datos.nombre }),
          ...(datos.direccion !== undefined && { direccion: datos.direccion }),
          ...(datos.activo !== undefined && { activo: datos.activo }),
        })
        .where('id', '=', id)
        .executeTakeFirst();
      if (!r.numUpdatedRows) throw noEncontrado('No se encontró el lugar');
      await auditar(trx, {
        accion: 'LUGAR_EDITADO',
        actor,
        recurso: 'consultorios',
        recursoId: id,
        detalle: { campos: Object.keys(datos) },
      });
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw duplicado('un lugar');
    throw err;
  }
}

export async function crearConsultorio(
  db: Db,
  datos: z.infer<typeof crearConsultorioSchema>,
  actor: Actor,
): Promise<string> {
  const lugar = await db
    .selectFrom('lugar')
    .select('activo')
    .where('id', '=', datos.lugarId)
    .executeTakeFirst();
  if (!lugar) throw noEncontrado('No se encontró el lugar');
  if (!lugar.activo)
    throw new ErrorApp(409, 'LUGAR_INACTIVO', 'El lugar está desactivado', {
      lugarId: 'El lugar está desactivado',
    });
  try {
    return await db.transaction().execute(async (trx) => {
      const { id } = await trx
        .insertInto('consultorio')
        .values({
          lugar_id: datos.lugarId,
          nombre: datos.nombre,
          tipo: datos.tipo,
          capacidad: datos.capacidad,
          observaciones: datos.observaciones ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'CONSULTORIO_CREADO',
        actor,
        recurso: 'consultorios',
        recursoId: id,
      });
      return id;
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw duplicado('un consultorio en ese lugar');
    throw err;
  }
}

export async function editarConsultorio(
  db: Db,
  id: string,
  datos: z.infer<typeof editarConsultorioSchema>,
  actor: Actor,
): Promise<void> {
  try {
    await db.transaction().execute(async (trx) => {
      const r = await trx
        .updateTable('consultorio')
        .set({
          ...(datos.nombre !== undefined && { nombre: datos.nombre }),
          ...(datos.tipo !== undefined && { tipo: datos.tipo }),
          ...(datos.capacidad !== undefined && { capacidad: datos.capacidad }),
          ...(datos.observaciones !== undefined && { observaciones: datos.observaciones }),
          actualizado_en: sql<Date>`now()`,
        })
        .where('id', '=', id)
        .executeTakeFirst();
      if (!r.numUpdatedRows) throw noEncontrado('No se encontró el consultorio');
      await auditar(trx, {
        accion: 'CONSULTORIO_EDITADO',
        actor,
        recurso: 'consultorios',
        recursoId: id,
        detalle: { campos: Object.keys(datos) },
      });
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw duplicado('un consultorio en ese lugar');
    throw err;
  }
}

export async function cambiarEstadoConsultorio(
  db: Db,
  id: string,
  activo: boolean,
  actor: Actor,
): Promise<void> {
  if (!activo) {
    const n = await turnosFuturos(db, [id]);
    if (n) throw conTurnos(n);
  }
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .updateTable('consultorio')
      .set({ estado: activo ? 'ACTIVO' : 'INACTIVO', actualizado_en: sql<Date>`now()` })
      .where('id', '=', id)
      .executeTakeFirst();
    if (!r.numUpdatedRows) throw noEncontrado('No se encontró el consultorio');
    await auditar(trx, {
      accion: activo ? 'CONSULTORIO_REACTIVADO' : 'CONSULTORIO_DESACTIVADO',
      actor,
      recurso: 'consultorios',
      recursoId: id,
    });
  });
}
