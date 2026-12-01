import type {
  ActualizarFinanciadorInput,
  CrearFinanciadorInput,
  FinanciadorDetalle,
  TipoFinanciador,
} from '@ciep/shared';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';

const esViolacionUnica = (err: unknown) => (err as { code?: string })?.code === '23505';
const nombreDuplicado = () =>
  new ErrorApp(409, 'FINANCIADOR_DUPLICADO', 'Ya existe un financiador con ese nombre', {
    nombre: 'Ya existe un financiador con ese nombre',
  });

const COLUMNAS = ['id', 'nombre', 'tipo', 'cuit', 'activo', 'es_sistema'] as const;

type Fila = {
  id: string;
  nombre: string;
  tipo: string;
  cuit: string | null;
  activo: boolean;
  es_sistema: boolean;
};
const mapear = (f: Fila): FinanciadorDetalle => ({
  id: f.id,
  nombre: f.nombre,
  tipo: f.tipo as TipoFinanciador,
  cuit: f.cuit,
  activo: f.activo,
  esSistema: f.es_sistema,
});

export async function listarFinanciadores(
  db: Db,
  opciones: { soloActivos: boolean },
): Promise<FinanciadorDetalle[]> {
  let consulta = db.selectFrom('financiador').select([...COLUMNAS]);
  if (opciones.soloActivos) consulta = consulta.where('activo', '=', true);
  return (await consulta.orderBy('es_sistema', 'desc').orderBy('nombre').execute()).map(mapear);
}

export async function obtenerFinanciador(db: Db, id: string): Promise<FinanciadorDetalle> {
  const fila = await db
    .selectFrom('financiador')
    .select([...COLUMNAS])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró el financiador');
  return mapear(fila);
}

export async function crearFinanciador(
  db: Db,
  datos: CrearFinanciadorInput,
  actor: Actor,
): Promise<FinanciadorDetalle> {
  try {
    const id = await db.transaction().execute(async (trx) => {
      const fila = await trx
        .insertInto('financiador')
        .values({ nombre: datos.nombre, tipo: datos.tipo, cuit: datos.cuit ?? null })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'FINANCIADOR_CREADO',
        actor,
        recurso: 'financiadores',
        recursoId: fila.id,
        detalle: { tipo: datos.tipo },
      });
      return fila.id;
    });
    return await obtenerFinanciador(db, id);
  } catch (err) {
    if (esViolacionUnica(err)) throw nombreDuplicado();
    throw err;
  }
}

export async function actualizarFinanciador(
  db: Db,
  id: string,
  cambios: ActualizarFinanciadorInput,
  actor: Actor,
): Promise<FinanciadorDetalle> {
  try {
    await db.transaction().execute(async (trx) => {
      const actual = await trx
        .selectFrom('financiador')
        .select(['es_sistema'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirst();
      if (!actual) throw noEncontrado('No se encontró el financiador');
      if (actual.es_sistema && (cambios.nombre !== undefined || cambios.tipo !== undefined)) {
        throw new ErrorApp(
          400,
          'FINANCIADOR_DE_SISTEMA',
          'El financiador "Particular" es parte del sistema: no se cambia su nombre ni su tipo',
        );
      }
      await trx
        .updateTable('financiador')
        .set({
          ...(cambios.nombre !== undefined && { nombre: cambios.nombre }),
          ...(cambios.tipo !== undefined && { tipo: cambios.tipo }),
          ...(cambios.cuit !== undefined && { cuit: cambios.cuit }),
        })
        .where('id', '=', id)
        .execute();
      await auditar(trx, {
        accion: 'FINANCIADOR_EDITADO',
        actor,
        recurso: 'financiadores',
        recursoId: id,
        detalle: { campos: Object.keys(cambios) },
      });
    });
    return await obtenerFinanciador(db, id);
  } catch (err) {
    if (esViolacionUnica(err)) throw nombreDuplicado();
    throw err;
  }
}

/** Un financiador no se elimina: se desactiva y deja de ofrecerse para coberturas nuevas. */
export async function cambiarEstadoFinanciador(
  db: Db,
  id: string,
  activo: boolean,
  actor: Actor,
): Promise<FinanciadorDetalle> {
  await db.transaction().execute(async (trx) => {
    const actual = await trx
      .selectFrom('financiador')
      .select(['es_sistema', 'activo'])
      .where('id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!actual) throw noEncontrado('No se encontró el financiador');
    if (actual.es_sistema && !activo) {
      throw new ErrorApp(
        400,
        'FINANCIADOR_DE_SISTEMA',
        'El financiador "Particular" no se puede desactivar',
      );
    }
    if (actual.activo === activo) return;
    await trx.updateTable('financiador').set({ activo }).where('id', '=', id).execute();
    await auditar(trx, {
      accion: activo ? 'FINANCIADOR_REACTIVADO' : 'FINANCIADOR_DESACTIVADO',
      actor,
      recurso: 'financiadores',
      recursoId: id,
    });
  });
  return obtenerFinanciador(db, id);
}
