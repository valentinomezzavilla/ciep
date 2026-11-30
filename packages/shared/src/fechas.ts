/** Zona horaria de CIEP (RNF-11, AD-09): la base guarda UTC, la pantalla muestra Córdoba. */
export const ZONA_HORARIA = 'America/Argentina/Cordoba';

const formatoFechaHora = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA_HORARIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const formatoFecha = new Intl.DateTimeFormat('es-AR', {
  timeZone: ZONA_HORARIA,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function aFecha(valor: string | Date): Date | null {
  const fecha = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** "30/11/2026, 14:05" a partir de un instante UTC. Devuelve "—" si el valor no es válido. */
export function formatearFechaHora(valor: string | Date | null | undefined): string {
  if (!valor) return '—';
  const fecha = aFecha(valor);
  return fecha ? formatoFechaHora.format(fecha) : '—';
}

/** "30/11/2026" a partir de un instante UTC. */
export function formatearFecha(valor: string | Date | null | undefined): string {
  if (!valor) return '—';
  const fecha = aFecha(valor);
  return fecha ? formatoFecha.format(fecha) : '—';
}
