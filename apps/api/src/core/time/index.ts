/**
 * Conversión de fechas del servidor (CLAUDE.md: toda conversión pasa por acá).
 * La base guarda `timestamptz` en UTC y las columnas `date` como "AAAA-MM-DD" (sin hora, sin zona).
 * El "hoy" de CIEP es el de Córdoba y se calcula en la base para no depender de la zona del servidor.
 */
import { sql, type RawBuilder } from 'kysely';
import { ZONA_HORARIA } from '@ciep/shared';

/** Fecha de hoy en Córdoba, como expresión SQL de tipo `date`. */
export const hoyEnCordoba = (): RawBuilder<string> =>
  sql<string>`(now() at time zone ${sql.lit(ZONA_HORARIA)})::date`;

/** Valor de una columna `date` → "AAAA-MM-DD". Acepta el texto que entrega el driver o un Date (UTC). */
export function aFechaIso(valor: string | Date): string;
export function aFechaIso(valor: string | Date | null): string | null;
export function aFechaIso(valor: string | Date | null): string | null {
  if (valor === null) return null;
  return typeof valor === 'string' ? valor.slice(0, 10) : valor.toISOString().slice(0, 10);
}

/** Agenda (Etapa 5): las conversiones entre Córdoba y UTC viven en `@ciep/shared` y se usan desde acá. */
export {
  diaDeLaSemana,
  diasEntre,
  enCordoba,
  hoyCordoba,
  instanteCordoba,
  sumarDias,
  type MomentoCordoba,
} from '@ciep/shared';
