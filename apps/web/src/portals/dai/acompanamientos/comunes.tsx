import {
  ETIQUETA_RESULTADO,
  ETIQUETA_SIN_COBERTURA,
  NOMBRES_DIA,
  diaDeLaSemana,
  sumarDias,
  type AcompanamientoAgenda,
} from '@ciep/shared';

/** Fase 2 · D3: piezas compartidas de la agenda y la ficha del acompañamiento. */

/** Cómo está la jornada, en una palabra (RN-D08, RN-D09). */
export function estadoDeJornada(a: AcompanamientoAgenda): { texto: string; clase: string } {
  if (a.estado === 'REGISTRADO' && a.resultado)
    return {
      texto: ETIQUETA_RESULTADO[a.resultado],
      clase: a.resultado === 'REALIZADO' ? 'jornada-realizada' : 'jornada-ausencia',
    };
  if (a.estado === 'CANCELADO') return { texto: 'Cancelada', clase: 'jornada-cancelada' };
  if (a.sinCobertura && !a.suplente)
    return { texto: 'Sin cobertura', clase: 'jornada-sin-cobertura' };
  if (a.vencido) return { texto: 'Sin registrar', clase: 'jornada-vencida' };
  if (a.suplente) return { texto: 'Con suplente', clase: 'jornada-suplente' };
  return { texto: 'Programada', clase: 'jornada-programada' };
}

export function EtiquetaJornada({ a }: { a: AcompanamientoAgenda }) {
  const e = estadoDeJornada(a);
  return <em className={`etiqueta ${e.clase}`}>{e.texto}</em>;
}

export const motivoSinCobertura = (a: AcompanamientoAgenda) =>
  a.sinCobertura ? ETIQUETA_SIN_COBERTURA[a.sinCobertura] : null;

/** RN-D10: el paciente se muestra solo a quien lo puede ver. */
export const nombrePaciente = (a: AcompanamientoAgenda) => a.paciente?.nombre ?? 'Reservado';

/** Quien cubre la jornada: el suplente, si hay. */
export const quienCubre = (a: AcompanamientoAgenda) => (a.suplente ?? a.titular).nombre;

// ---------------------------------------------------------------- fechas de la agenda

const MESES = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DIA_LARGO = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const aUtc = (fecha: string) => new Date(`${fecha}T12:00:00Z`);

export const tituloMes = (fecha: string) => {
  const t = MESES.format(aUtc(fecha));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const tituloDia = (fecha: string) => {
  const t = DIA_LARGO.format(aUtc(fecha));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const nombreDiaCorto = (fecha: string) => NOMBRES_DIA[diaDeLaSemana(fecha) - 1]!.slice(0, 3);

/** Lunes de la semana de la fecha. */
export const lunesDe = (fecha: string) => sumarDias(fecha, 1 - diaDeLaSemana(fecha));
export const primeroDelMes = (fecha: string) => `${fecha.slice(0, 8)}01`;
export function sumarMeses(fecha: string, n: number) {
  const [a, m] = fecha.split('-').map(Number);
  const d = new Date(Date.UTC(a!, m! - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}
export const diasDesde = (desde: string, cantidad: number) =>
  Array.from({ length: cantidad }, (_, i) => sumarDias(desde, i));
