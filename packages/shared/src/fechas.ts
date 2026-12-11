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

// ---------------------------------------------------------------------------------------------
// Agenda (Etapa 5): conversiones entre la hora de Córdoba y los instantes UTC de la base.
// Argentina no tiene horario de verano desde 2009, pero el desfase se calcula igual con Intl.

const partesCordoba = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONA_HORARIA,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
});
const DIAS_INGLES: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export interface MomentoCordoba {
  /** "AAAA-MM-DD" */
  fecha: string;
  /** "HH:MM" */
  hora: string;
  /** Minutos desde las 00:00. */
  minutos: number;
  /** 1 = lunes … 7 = domingo. */
  diaSemana: number;
}

/** Fecha, hora y día de la semana en Córdoba de un instante UTC. */
export function enCordoba(instante: Date | string): MomentoCordoba {
  const d = instante instanceof Date ? instante : new Date(instante);
  const p = Object.fromEntries(partesCordoba.formatToParts(d).map((x) => [x.type, x.value]));
  const hora = `${p.hour}:${p.minute}`;
  return {
    fecha: `${p.year}-${p.month}-${p.day}`,
    hora,
    minutos: Number(p.hour) * 60 + Number(p.minute),
    diaSemana: DIAS_INGLES[p.weekday!] ?? 0,
  };
}

function desfaseMinutos(instanteMs: number): number {
  const m = enCordoba(new Date(instanteMs));
  const [a, mes, dia] = m.fecha.split('-').map(Number);
  return Math.round((Date.UTC(a!, mes! - 1, dia!, 0, m.minutos) - instanteMs) / 60_000);
}

/** Instante UTC de una fecha ("AAAA-MM-DD") y hora ("HH:MM") de Córdoba. */
export function instanteCordoba(fecha: string, hora: string): Date {
  const [a, mes, dia] = fecha.split('-').map(Number);
  const [h, min] = hora.split(':').map(Number);
  const ingenuo = Date.UTC(a!, mes! - 1, dia!, h!, min!);
  let t = ingenuo - desfaseMinutos(ingenuo) * 60_000;
  t = ingenuo - desfaseMinutos(t) * 60_000;
  return new Date(t);
}

/** Suma días a una fecha "AAAA-MM-DD" (sin zona). */
export function sumarDias(fecha: string, dias: number): string {
  const [a, mes, dia] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a!, mes! - 1, dia! + dias)).toISOString().slice(0, 10);
}

/** Días entre dos fechas "AAAA-MM-DD" (b − a). */
export function diasEntre(a: string, b: string): number {
  const ms = (f: string) => {
    const [x, y, z] = f.split('-').map(Number);
    return Date.UTC(x!, y! - 1, z!);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** Día de la semana (1 = lunes … 7 = domingo) de una fecha "AAAA-MM-DD". */
export function diaDeLaSemana(fecha: string): number {
  const [a, mes, dia] = fecha.split('-').map(Number);
  const d = new Date(Date.UTC(a!, mes! - 1, dia!)).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Fecha de hoy en Córdoba ("AAAA-MM-DD"). */
export const hoyCordoba = () => enCordoba(new Date()).fecha;
