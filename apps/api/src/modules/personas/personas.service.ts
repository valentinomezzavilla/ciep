import type { PersonaCrearInput, PersonaDatos, PersonaResumen, TipoDocumento } from '@ciep/shared';
import { normalizarDocumento } from '@ciep/shared';
import { sql } from 'kysely';
import type { Db } from '../../core/db';
import { noEncontrado } from '../../core/http/errores';
import { aFechaIso } from '../../core/time';

/** Campos editables de una persona, con su columna en la base. */
const COLUMNAS = {
  nombre: 'nombre',
  apellido: 'apellido',
  documentoTipo: 'documento_tipo',
  documentoNumero: 'documento_numero',
  fechaNacimiento: 'fecha_nacimiento',
  email: 'email',
  telefono: 'telefono',
  domicilio: 'domicilio',
} as const;

export type CambiosPersona = Partial<Record<keyof typeof COLUMNAS, string | null>>;

export const CAMPOS_PERSONA = Object.keys(COLUMNAS) as (keyof typeof COLUMNAS)[];

type FilaPersona = {
  id: string;
  nombre: string;
  apellido: string;
  documento_tipo: string | null;
  documento_numero: string | null;
  fecha_nacimiento: string | Date | null;
  email: string | null;
  telefono: string | null;
  domicilio: string | null;
};

export const COLUMNAS_PERSONA = [
  'persona.id',
  'persona.nombre',
  'persona.apellido',
  'persona.documento_tipo',
  'persona.documento_numero',
  'persona.fecha_nacimiento',
  'persona.email',
  'persona.telefono',
  'persona.domicilio',
] as const;

export const aPersonaResumen = (f: FilaPersona): PersonaResumen => ({
  id: f.id,
  nombre: f.nombre,
  apellido: f.apellido,
  documentoTipo: f.documento_tipo as TipoDocumento | null,
  documentoNumero: f.documento_numero,
});

export const aPersonaDatos = (f: FilaPersona): PersonaDatos => ({
  ...aPersonaResumen(f),
  fechaNacimiento: aFechaIso(f.fecha_nacimiento),
  email: f.email,
  telefono: f.telefono,
  domicilio: f.domicilio,
});

/** Convierte los campos de la API a columnas, ignorando lo que no vino (undefined). */
function aColumnas(datos: CambiosPersona): Record<string, string | null> {
  const valores: Record<string, string | null> = {};
  for (const campo of CAMPOS_PERSONA) {
    const valor = datos[campo];
    if (valor !== undefined) valores[COLUMNAS[campo]] = valor;
  }
  return valores;
}

export async function crearPersona(db: Db, datos: PersonaCrearInput): Promise<string> {
  const fila = await db
    .insertInto('persona')
    .values({
      nombre: datos.nombre,
      apellido: datos.apellido,
      documento_tipo: datos.documentoTipo ?? null,
      documento_numero: datos.documentoNumero ?? null,
      fecha_nacimiento: datos.fechaNacimiento ?? null,
      email: datos.email ?? null,
      telefono: datos.telefono ?? null,
      domicilio: datos.domicilio ?? null,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return fila.id;
}

/** Actualiza solo lo informado y devuelve los NOMBRES de los campos tocados (para la auditoría, sin valores). */
export async function actualizarPersona(
  db: Db,
  id: string,
  cambios: CambiosPersona,
): Promise<string[]> {
  const valores = aColumnas(cambios);
  const campos = CAMPOS_PERSONA.filter((c) => cambios[c] !== undefined);
  if (campos.length === 0) return [];
  const r = await db
    .updateTable('persona')
    .set({ ...valores, actualizado_en: sql<Date>`now()` })
    .where('id', '=', id)
    .executeTakeFirst();
  if (Number(r.numUpdatedRows) === 0) throw noEncontrado('No se encontró la persona');
  return campos;
}

export async function obtenerPersonaDatos(db: Db, id: string): Promise<PersonaDatos> {
  const fila = await db
    .selectFrom('persona')
    .select([...COLUMNAS_PERSONA])
    .where('persona.id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró la persona');
  return aPersonaDatos(fila);
}

/** Personas con ese documento (RF-28). El número se normaliza igual que al guardar. */
export async function personasConDocumento(
  db: Db,
  tipo: TipoDocumento,
  numero: string,
  excluirId?: string,
): Promise<PersonaResumen[]> {
  let consulta = db
    .selectFrom('persona')
    .select([...COLUMNAS_PERSONA])
    .where('documento_tipo', '=', tipo)
    .where('documento_numero', '=', normalizarDocumento(numero));
  if (excluirId) consulta = consulta.where('persona.id', '<>', excluirId);
  return (await consulta.orderBy('apellido').limit(10).execute()).map(aPersonaResumen);
}

const patron = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

/** Búsqueda para vincular a una persona existente: mínimo dato, tope de 10 resultados. */
export async function buscarPersonas(db: Db, q: string): Promise<PersonaResumen[]> {
  const p = patron(q);
  const doc = patron(normalizarDocumento(q));
  const filas = await db
    .selectFrom('persona')
    .select([...COLUMNAS_PERSONA])
    .where((eb) =>
      eb.or([
        eb('nombre', 'ilike', p),
        eb('apellido', 'ilike', p),
        eb(sql`(persona.nombre || ' ' || persona.apellido)`, 'ilike', p),
        eb(sql`(persona.apellido || ' ' || persona.nombre)`, 'ilike', p),
        eb('documento_numero', 'ilike', doc),
      ]),
    )
    .orderBy('apellido')
    .orderBy('nombre')
    .limit(10)
    .execute();
  return filas.map(aPersonaResumen);
}
