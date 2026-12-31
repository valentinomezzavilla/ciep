import {
  ETIQUETA_ESTADO_TURNO,
  type EstadoTurno,
  type ParticipanteTurno,
  type TurnoListado,
} from '@ciep/shared';

/** Utilidades de las pantallas de agenda (Etapa 5). Las fechas son "AAAA-MM-DD" de Córdoba. */

export const nombrePersona = (p: { nombre: string; apellido: string }) =>
  `${p.apellido}, ${p.nombre}`;

export const pacientesDe = (t: TurnoListado) => {
  const activos = t.participantes.filter((p) => p.activo);
  if (t.tipo.grupal) return `${t.tipo.nombre} (${activos.length})`;
  return activos[0] ? nombrePersona(activos[0]) : 'Sin paciente';
};

export const lugarDe = (t: TurnoListado) =>
  t.modalidad === 'VIRTUAL'
    ? 'Virtual'
    : t.consultorio
      ? `${t.consultorio.nombre} · ${t.consultorio.lugar}`
      : '—';

export function EstadoTurnoChip({ estado }: { estado: EstadoTurno }) {
  return (
    <span className={`estado estado-turno-${estado.toLowerCase()}`}>
      {ETIQUETA_ESTADO_TURNO[estado]}
    </span>
  );
}

const formatoMes = new Intl.DateTimeFormat('es-AR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const formatoDia = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const formatoCorto = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: '2-digit',
  month: '2-digit',
  timeZone: 'UTC',
});
const aUtc = (fecha: string) => {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a!, m! - 1, d!));
};
export const textoMes = (fecha: string) => formatoMes.format(aUtc(fecha));
export const textoDia = (fecha: string) => formatoDia.format(aUtc(fecha));
export const textoDiaCorto = (fecha: string) => formatoCorto.format(aUtc(fecha));
export const fechaCorta = (fecha: string) => fecha.split('-').reverse().join('/');

/** Primer día del mes siguiente o anterior. */
export function moverMes(fecha: string, meses: number) {
  const d = aUtc(fecha);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + meses, 1))
    .toISOString()
    .slice(0, 10);
}

export const ultimoDelMes = (fecha: string) => {
  const d = aUtc(fecha);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

export const textoAsistencia = (p: ParticipanteTurno) =>
  p.asistencia
    ? {
        PRESENTE: 'Presente',
        AUSENTE_CON_AVISO: 'Ausente con aviso',
        AUSENTE_SIN_AVISO: 'Ausente sin aviso',
        CANCELADO_CENTRO: 'Cancelado por el centro',
      }[p.asistencia]
    : p.llegadaEn
      ? 'Llegó'
      : '';
