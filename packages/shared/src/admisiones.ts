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
export const consentimientoSchema = z
  .object({
    firmanteId: z.uuid(),
    tipo: z.string().trim().min(2).max(100),
    desde: z.iso.date(),
    hasta: z.iso.date().optional(),
    adjunto: z.object({
      nombre: z.string().trim().min(1).max(120),
      contenido: z
        .string()
        .regex(/^[A-Za-z0-9+/]+={0,2}$/)
        .max(7000000),
      mime: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
    }),
  })
  .refine((d) => !d.hasta || d.hasta >= d.desde, 'Vigencia inválida');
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
export interface ConsentimientoResumen {
  id: string;
  tipo: string;
  firmanteId: string;
  desde: string;
  hasta: string | null;
  revocado: boolean;
  nombreAdjunto: string;
}
export interface AdmisionDetalle extends AdmisionResumen {
  cambios: CambioAdmision[];
  asignaciones: AsignacionPaciente[];
}
