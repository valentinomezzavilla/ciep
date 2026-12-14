import { z } from 'zod';

export const ESTADOS_ADMISION = [
  'CONSULTA_INICIAL',
  'EVALUACION',
  'LISTA_ESPERA',
  'INGRESO',
  'ALTA',
  'BAJA',
  'DERIVACION',
] as const;
export type EstadoAdmision = (typeof ESTADOS_ADMISION)[number];
export const ETIQUETA_ESTADO_ADMISION: Record<EstadoAdmision, string> = {
  CONSULTA_INICIAL: 'Consulta inicial',
  EVALUACION: 'Evaluación',
  LISTA_ESPERA: 'Lista de espera',
  INGRESO: 'Ingreso',
  ALTA: 'Alta',
  BAJA: 'Baja',
  DERIVACION: 'Derivación',
};
/** RF-70: admisiones "en curso", antes del ingreso. */
export const ESTADOS_ADMISION_EN_CURSO: readonly EstadoAdmision[] = [
  'CONSULTA_INICIAL',
  'EVALUACION',
  'LISTA_ESPERA',
];
export const TRANSICIONES_ADMISION: Record<EstadoAdmision, readonly EstadoAdmision[]> = {
  CONSULTA_INICIAL: ['EVALUACION', 'LISTA_ESPERA', 'BAJA', 'DERIVACION'],
  EVALUACION: ['LISTA_ESPERA', 'INGRESO', 'BAJA', 'DERIVACION'],
  LISTA_ESPERA: ['EVALUACION', 'INGRESO', 'BAJA', 'DERIVACION'],
  INGRESO: ['ALTA', 'BAJA', 'DERIVACION'],
  ALTA: [],
  BAJA: [],
  DERIVACION: [],
};
export const motivoAdmisionSchema = z.string().trim().min(3).max(500);
export const crearAdmisionSchema = z.object({ pacienteId: z.uuid(), motivo: motivoAdmisionSchema });
export const cambiarAdmisionSchema = z.object({
  estado: z.enum(ESTADOS_ADMISION),
  motivo: motivoAdmisionSchema,
  prioridad: z.number().int().min(1).max(5).default(3),
});
export const asignarPacienteSchema = z.object({ profesionalId: z.uuid() });
export interface AdmisionResumen {
  id: string;
  pacienteId: string;
  nombre: string;
  apellido: string;
  estado: EstadoAdmision;
  prioridad: number;
  esperaDesde: string | null;
}
export interface CambioAdmision {
  id: string;
  estado: EstadoAdmision;
  fecha: string;
  responsableId: string;
  responsableNombre: string;
  motivo: string;
}
export interface AsignacionPaciente {
  id: string;
  profesionalId: string;
  nombre: string;
  apellido: string;
  desde: string;
  hasta: string | null;
}
export interface AdmisionDetalle extends AdmisionResumen {
  cambios: CambioAdmision[];
  asignaciones: AsignacionPaciente[];
}
