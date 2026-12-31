import { z } from 'zod';
import { diasEntre } from './fechas';

/**
 * RF-71 a RF-74 (Etapa 9, D-051): reportes por período con exportación a CSV y PDF. Llevan el mínimo
 * dato: nombres y cantidades, nunca contenido clínico ni motivos.
 */
export const TIPOS_REPORTE = ['asistencia', 'ocupacion', 'movimientos'] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];
export const ETIQUETA_REPORTE: Record<TipoReporte, string> = {
  asistencia: 'Asistencia',
  ocupacion: 'Ocupación de la agenda',
  movimientos: 'Ingresos, altas, bajas y abandonos',
};

/** Un período no puede pasar de un año (366 días) para que el reporte siga siendo liviano. */
export const MAX_DIAS_REPORTE = 366;

const fecha = z.iso.date('Fecha inválida');
const periodo = {
  desde: fecha,
  hasta: fecha,
  formato: z.enum(['json', 'csv', 'pdf']).default('json'),
};
const periodoValido = <T extends { desde: string; hasta: string }>(s: z.ZodType<T>) =>
  s
    .refine((q) => q.hasta >= q.desde, {
      message: 'La fecha final tiene que ser igual o posterior a la inicial',
      path: ['hasta'],
    })
    .refine((q) => diasEntre(q.desde, q.hasta) < MAX_DIAS_REPORTE, {
      message: 'El período no puede superar un año',
      path: ['hasta'],
    });

export const AGRUPAR_ASISTENCIA = ['profesional', 'paciente'] as const;
export const reporteAsistenciaQuerySchema = periodoValido(
  z.object({
    ...periodo,
    agrupar: z.enum(AGRUPAR_ASISTENCIA).default('profesional'),
    profesionalId: z.uuid().optional(),
    pacienteId: z.uuid().optional(),
  }),
);
export type ReporteAsistenciaQuery = z.infer<typeof reporteAsistenciaQuerySchema>;

export const AGRUPAR_OCUPACION = ['profesional', 'consultorio'] as const;
export const reporteOcupacionQuerySchema = periodoValido(
  z.object({
    ...periodo,
    agrupar: z.enum(AGRUPAR_OCUPACION).default('profesional'),
  }),
);
export type ReporteOcupacionQuery = z.infer<typeof reporteOcupacionQuerySchema>;

export const reporteMovimientosQuerySchema = periodoValido(z.object({ ...periodo }));
export type ReporteMovimientosQuery = z.infer<typeof reporteMovimientosQuerySchema>;

/** RF-71: asistencia por paciente en turnos del período. RN-09: la cancelación del centro no es falta. */
export interface CifrasAsistencia {
  /** Participaciones con turno en el período que ya pasaron o tienen resultado. */
  turnos: number;
  presentes: number;
  ausentesConAviso: number;
  ausentesSinAviso: number;
  canceladosCentro: number;
  /** Turnos pasados que quedaron sin registrar. */
  sinRegistrar: number;
  /** presentes / (presentes + ausentes), en %, con un decimal; null sin datos. */
  porcentaje: number | null;
}
export interface FilaAsistencia extends CifrasAsistencia {
  id: string;
  nombre: string;
}
export interface ReporteAsistencia {
  desde: string;
  hasta: string;
  agrupar: (typeof AGRUPAR_ASISTENCIA)[number];
  filas: FilaAsistencia[];
  total: CifrasAsistencia;
}

/** RF-72: minutos agendados contra minutos disponibles. */
export interface CifrasOcupacion {
  turnos: number;
  minutosAgendados: number;
  /** Disponibilidad del profesional menos licencias, u horario de la sede para un consultorio; null si no hay base. */
  minutosDisponibles: number | null;
  /** minutosAgendados / minutosDisponibles, en %, con un decimal. */
  porcentaje: number | null;
}
export interface FilaOcupacion extends CifrasOcupacion {
  id: string;
  nombre: string;
}
export interface ReporteOcupacion {
  desde: string;
  hasta: string;
  agrupar: (typeof AGRUPAR_OCUPACION)[number];
  filas: FilaOcupacion[];
  total: CifrasOcupacion;
}

/** RF-73: cambios de estado de las admisiones en el período. */
export const MOVIMIENTOS = ['INGRESO', 'ALTA', 'BAJA', 'ABANDONO', 'DERIVACION'] as const;
export type Movimiento = (typeof MOVIMIENTOS)[number];
export const ETIQUETA_MOVIMIENTO: Record<Movimiento, string> = {
  INGRESO: 'Ingreso',
  ALTA: 'Alta',
  BAJA: 'Baja',
  ABANDONO: 'Baja por abandono',
  DERIVACION: 'Derivación',
};
export interface FilaMovimiento {
  fecha: string;
  pacienteId: string;
  paciente: string;
  movimiento: Movimiento;
}
export interface ReporteMovimientos {
  desde: string;
  hasta: string;
  totales: Record<Movimiento, number>;
  filas: FilaMovimiento[];
}

/** % con un decimal, o null si no hay base. */
export function porcentaje(parte: number, total: number | null): number | null {
  if (!total) return null;
  return Math.round((parte / total) * 1000) / 10;
}
