import {
  CLAVES_CONFIGURACION,
  PARAMETROS_CONFIGURACION,
  type ClaveConfiguracion,
  type CrearTipoTurnoInput,
  type EditarTipoTurnoInput,
  type FranjaHoraria,
  type ParametroConfiguracion,
  type TipoTurno,
} from '@ciep/shared';
import { sql } from 'kysely';
import type { ZodType } from 'zod';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado, validar } from '../../core/http/errores';

/** D-046: parámetros editables. Solo se exponen los del catálogo de `@ciep/shared`. */
export async function listarParametros(db: Db): Promise<ParametroConfiguracion[]> {
  const filas = await db
    .selectFrom('configuracion as c')
    .leftJoin('usuario as u', 'u.id', 'c.actualizado_por')
    .select([
      'c.clave',
      'c.valor',
      'c.actualizado_en',
      sql<string | null>`u.nombre || ' ' || u.apellido`.as('actualizadoPor'),
    ])
    .where('c.clave', 'in', CLAVES_CONFIGURACION)
    .execute();
  return CLAVES_CONFIGURACION.flatMap((clave) => {
    const f = filas.find((x) => x.clave === clave);
    if (!f) return [];
    const p = PARAMETROS_CONFIGURACION[clave];
    return [
      {
        clave,
        grupo: p.grupo,
        etiqueta: p.etiqueta,
        ayuda: p.ayuda,
        valor: f.valor,
        actualizadoEn: f.actualizado_en.toISOString(),
        actualizadoPor: f.actualizadoPor,
      },
    ];
  });
}

export async function editarParametro(
  db: Db,
  clave: ClaveConfiguracion,
  valorCrudo: unknown,
  actor: Actor,
): Promise<void> {
  const valor = validar(PARAMETROS_CONFIGURACION[clave].esquema as ZodType<unknown>, valorCrudo);
  await db.transaction().execute(async (trx) => {
    const r = await trx
      .updateTable('configuracion')
      .set({
        valor: JSON.stringify(valor),
        actualizado_en: sql<Date>`now()`,
        actualizado_por: actor.usuarioId,
      })
      .where('clave', '=', clave)
      .executeTakeFirst();
    if (!r.numUpdatedRows) throw noEncontrado('No se encontró el parámetro');
    await auditar(trx, {
      accion: 'CONFIGURACION_EDITADA',
      actor,
      recurso: 'configuracion',
      detalle: { clave },
    });
  });
}

/** Lee un parámetro validado; si falta o es inválido, usa el valor por defecto (falla segura). */
export async function leerParametro<C extends ClaveConfiguracion>(
  db: Db,
  clave: C,
  porDefecto: unknown,
): Promise<unknown> {
  const fila = await db
    .selectFrom('configuracion')
    .select('valor')
    .where('clave', '=', clave)
    .executeTakeFirst();
  const r = PARAMETROS_CONFIGURACION[clave].esquema.safeParse(fila?.valor);
  return r.success ? r.data : porDefecto;
}

export const horarioDelCentro = async (db: Db) =>
  (await leerParametro(db, 'agenda_horario_centro', [])) as FranjaHoraria[];
export const intervaloDeAgenda = async (db: Db) =>
  (await leerParametro(db, 'agenda_intervalo_minutos', 15)) as number;

// ------------------------------------------------------------------------------------------
// Tipos de turno (P4, A7)

type FilaTipo = {
  id: string;
  codigo: string;
  nombre: string;
  grupal: boolean;
  es_evaluacion: boolean;
  duracion_minutos: number;
  cupo_maximo: number | null;
  activo: boolean;
  es_sistema: boolean;
};
const mapearTipo = (f: FilaTipo): TipoTurno => ({
  id: f.id,
  codigo: f.codigo,
  nombre: f.nombre,
  grupal: f.grupal,
  esEvaluacion: f.es_evaluacion,
  duracionMinutos: f.duracion_minutos,
  cupoMaximo: f.cupo_maximo,
  activo: f.activo,
  esSistema: f.es_sistema,
});
const COLUMNAS_TIPO = [
  'id',
  'codigo',
  'nombre',
  'grupal',
  'es_evaluacion',
  'duracion_minutos',
  'cupo_maximo',
  'activo',
  'es_sistema',
] as const;

const tipoDuplicado = () =>
  new ErrorApp(409, 'TIPO_TURNO_DUPLICADO', 'Ya existe un tipo de turno con ese nombre', {
    nombre: 'Ya existe un tipo de turno con ese nombre',
  });
const esViolacionUnica = (err: unknown) => (err as { code?: string })?.code === '23505';

export async function listarTiposTurno(db: Db, soloActivos = false): Promise<TipoTurno[]> {
  let q = db.selectFrom('tipo_turno').select([...COLUMNAS_TIPO]);
  if (soloActivos) q = q.where('activo', '=', true);
  return (await q.orderBy('es_sistema', 'desc').orderBy('nombre').execute()).map(mapearTipo);
}

export async function obtenerTipoTurno(db: Db, id: string): Promise<TipoTurno> {
  const f = await db
    .selectFrom('tipo_turno')
    .select([...COLUMNAS_TIPO])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró el tipo de turno');
  return mapearTipo(f);
}

/** Código interno a partir del nombre: "Taller de lectura" → "TALLER_DE_LECTURA". */
const codigoDe = (nombre: string) =>
  nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^(\d)/, 'T_$1')
    .slice(0, 34) || 'TIPO';

export async function crearTipoTurno(
  db: Db,
  datos: CrearTipoTurnoInput,
  actor: Actor,
): Promise<TipoTurno> {
  try {
    return await db.transaction().execute(async (trx) => {
      const base = codigoDe(datos.nombre);
      const usados = await trx
        .selectFrom('tipo_turno')
        .select('codigo')
        .where('codigo', 'like', `${base}%`)
        .execute();
      let codigo = base.length >= 2 ? base : `${base}_T`;
      for (let n = 2; usados.some((u) => u.codigo === codigo); n++) codigo = `${base}_${n}`;
      const fila = await trx
        .insertInto('tipo_turno')
        .values({
          codigo,
          nombre: datos.nombre,
          grupal: datos.grupal,
          duracion_minutos: datos.duracionMinutos,
          cupo_maximo: datos.grupal ? (datos.cupoMaximo ?? null) : null,
        })
        .returning([...COLUMNAS_TIPO])
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'TIPO_TURNO_CREADO',
        actor,
        recurso: 'configuracion',
        recursoId: fila.id,
      });
      return mapearTipo(fila);
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw tipoDuplicado();
    throw err;
  }
}

export async function editarTipoTurno(
  db: Db,
  id: string,
  datos: EditarTipoTurnoInput,
  actor: Actor,
): Promise<TipoTurno> {
  const actual = await obtenerTipoTurno(db, id);
  if (datos.activo === false && actual.esSistema)
    throw new ErrorApp(409, 'TIPO_TURNO_DEL_SISTEMA', 'Los tipos del sistema no se desactivan');
  if (datos.cupoMaximo !== undefined && !actual.grupal)
    throw new ErrorApp(400, 'VALIDACION', 'Solo los tipos grupales tienen cupo', {
      cupoMaximo: 'Solo los tipos grupales tienen cupo',
    });
  const cambios = {
    ...(datos.nombre !== undefined && { nombre: datos.nombre }),
    ...(datos.duracionMinutos !== undefined && { duracion_minutos: datos.duracionMinutos }),
    ...(datos.cupoMaximo !== undefined && { cupo_maximo: datos.cupoMaximo }),
    ...(datos.activo !== undefined && { activo: datos.activo }),
  };
  if (!Object.keys(cambios).length) return actual;
  try {
    return await db.transaction().execute(async (trx) => {
      const fila = await trx
        .updateTable('tipo_turno')
        .set(cambios)
        .where('id', '=', id)
        .returning([...COLUMNAS_TIPO])
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'TIPO_TURNO_EDITADO',
        actor,
        recurso: 'configuracion',
        recursoId: id,
        detalle: { campos: Object.keys(datos) },
      });
      return mapearTipo(fila);
    });
  } catch (err) {
    if (esViolacionUnica(err)) throw tipoDuplicado();
    throw err;
  }
}
