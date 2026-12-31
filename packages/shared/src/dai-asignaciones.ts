import { z } from 'zod';
import { fechaSchema, opcional } from './personas';
import { franjaSchema, minutosDeHora } from './profesionales';

/**
 * Fase 2 · Etapa D2: solicitudes de acompañamiento, sugerencias y asignaciones por tramos
 * (RF-D20 a RF-D27, RF-D30). Plan en docs/fase-2-plan.md §4.2 y §6.2.
 */

const paginacion = {
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
};
const motivoSchema = z
  .string()
  .trim()
  .min(3, 'Mínimo 3 caracteres')
  .max(300, 'Máximo 300 caracteres');
const justificacionSchema = z
  .string()
  .trim()
  .min(10, 'Explicá en al menos 10 caracteres por qué se confirma igual')
  .max(500, 'Máximo 500 caracteres');

// ---------------------------------------------------------------- franjas

export interface Franja {
  diaSemana: number;
  desde: string;
  hasta: string;
}

/** Dos franjas del mismo día se superponen si una empieza antes de que termine la otra. */
export const franjasSeSuperponen = (a: Franja, b: Franja) =>
  a.diaSemana === b.diaSemana && a.desde < b.hasta && b.desde < a.hasta;

/** RN-D01: la franja cae entera dentro de alguna franja de disponibilidad del mismo día. */
export const franjaDentroDe = (f: Franja, disponibles: Franja[]) =>
  disponibles.some((d) => d.diaSemana === f.diaSemana && d.desde <= f.desde && f.hasta <= d.hasta);

export const minutosDeFranjas = (franjas: Franja[]) =>
  franjas.reduce((t, f) => t + minutosDeHora(f.hasta) - minutosDeHora(f.desde), 0);

const franjasSchema = (minimo: number) =>
  z
    .array(franjaSchema)
    .min(minimo, 'Cargá al menos una franja')
    .max(30, 'Máximo 30 franjas')
    .refine((l) => l.every((a, i) => l.every((b, j) => i >= j || !franjasSeSuperponen(a, b))), {
      message: 'Hay franjas superpuestas en un mismo día',
    });

// ---------------------------------------------------------------- solicitudes (RF-D20, RF-D26)

export const ORIGENES_SOLICITUD = ['FAMILIA', 'INSTITUCION', 'CENTRO', 'OTRO'] as const;
export type OrigenSolicitud = (typeof ORIGENES_SOLICITUD)[number];
export const ETIQUETA_ORIGEN_SOLICITUD: Record<OrigenSolicitud, string> = {
  FAMILIA: 'Familia',
  INSTITUCION: 'Institución',
  CENTRO: 'Derivación del Centro',
  OTRO: 'Otro',
};

export const ESTADOS_SOLICITUD = ['ABIERTA', 'CUBIERTA', 'CANCELADA'] as const;
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number];
export const ETIQUETA_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  ABIERTA: 'Abierta',
  CUBIERTA: 'Cubierta',
  CANCELADA: 'Cancelada',
};

const solicitudShape = {
  /** Sin institución, se toma la de la ficha del paciente. */
  institucionId: opcional(z.uuid()),
  origen: z.enum(ORIGENES_SOLICITUD),
  recibidaEl: fechaSchema,
  /** Puede tener datos clínicos: se guarda cifrada y su lectura se audita. */
  necesidad: z
    .string()
    .trim()
    .min(3, 'Contá brevemente qué se necesita')
    .max(2000, 'Máximo 2000 caracteres'),
  especialidadId: opcional(z.uuid()),
  franjas: franjasSchema(0).default([]),
  prioridad: z.number().int().min(1).max(5).default(3),
};

export const crearSolicitudSchema = z.object({ pacienteId: z.uuid(), ...solicitudShape });
export type CrearSolicitudInput = z.infer<typeof crearSolicitudSchema>;

export const actualizarSolicitudSchema = z
  .object({ ...solicitudShape, franjas: franjasSchema(0) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');
export type ActualizarSolicitudInput = z.infer<typeof actualizarSolicitudSchema>;

export const cancelarSolicitudSchema = z.object({ motivo: motivoSchema });

export const listarSolicitudesQuerySchema = z.object({
  estado: z.enum(ESTADOS_SOLICITUD).optional(),
  q: z.string().trim().max(100).optional(),
  ...paginacion,
});

export const buscarPacientesDaiQuerySchema = z.object({
  q: z.string().trim().min(2, 'Escribí al menos 2 letras').max(100),
});

interface Ref {
  id: string;
  nombre: string;
}
interface PersonaRef {
  id: string;
  nombre: string;
  apellido: string;
}

export interface SolicitudListado {
  id: string;
  paciente: PersonaRef;
  institucion: Ref;
  origen: OrigenSolicitud;
  recibidaEl: string;
  prioridad: number;
  estado: EstadoSolicitud;
  especialidad: Ref | null;
  franjas: Franja[];
}

export interface SolicitudDetalle extends SolicitudListado {
  necesidad: string;
  motivoCancelacion: string | null;
  asignaciones: { id: string; estado: EstadoAsignacion; desde: string; hasta: string | null }[];
}

/** RN-D17: lo que espera un DAI, solicitudes abiertas y asignaciones que quedaron sin cobertura. */
export interface SinCubrir {
  tipo: 'SOLICITUD' | 'ASIGNACION';
  id: string;
  paciente: PersonaRef;
  institucion: Ref;
  prioridad: number;
  /** Desde cuándo espera: la fecha de la solicitud o el día después del último tramo. */
  esperaDesde: string;
}

export interface PacienteParaSolicitud extends PersonaRef {
  institucion: Ref | null;
}

// ---------------------------------------------------------------- sugerencias (RF-D21, RN-D06)

export interface Sugerencia {
  profesional: PersonaRef;
  /** Franjas pedidas que caen dentro de su disponibilidad y no chocan con su cronograma vigente. */
  franjasCubiertas: number;
  franjasPedidas: number;
  cubreTodas: boolean;
  zonaCoincide: boolean;
  especialidadCoincide: boolean;
  documentacionVigente: boolean;
  minutosAsignados: number;
  minutosDisponibles: number;
}

export const sugerenciasQuerySchema = z.object({
  /** Franjas a evaluar en lugar de las pedidas, como JSON. */
  franjas: z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Franjas inválidas' });
        return z.NEVER;
      }
    })
    .pipe(franjasSchema(1).optional()),
});

// ---------------------------------------------------------------- asignaciones (RF-D22 a RF-D25, RF-D30)

export const ESTADOS_ASIGNACION = ['ACTIVA', 'SIN_COBERTURA', 'CERRADA'] as const;
export type EstadoAsignacion = (typeof ESTADOS_ASIGNACION)[number];
export const ETIQUETA_ESTADO_ASIGNACION: Record<EstadoAsignacion, string> = {
  ACTIVA: 'Activa',
  SIN_COBERTURA: 'Sin cobertura',
  CERRADA: 'Cerrada',
};

export const CODIGOS_ADVERTENCIA = [
  'FUERA_DE_DISPONIBILIDAD',
  'CHOQUE_ASIGNACION',
  'CHOQUE_TURNO',
  'LICENCIA',
  'DOCUMENTACION_VENCIDA',
] as const;
export type CodigoAdvertencia = (typeof CODIGOS_ADVERTENCIA)[number];
export const ETIQUETA_ADVERTENCIA: Record<CodigoAdvertencia, string> = {
  FUERA_DE_DISPONIBILIDAD: 'Fuera de su disponibilidad',
  CHOQUE_ASIGNACION: 'Choca con otra asignación',
  CHOQUE_TURNO: 'Choca con turnos del Centro',
  LICENCIA: 'Tiene licencia',
  DOCUMENTACION_VENCIDA: 'Documentación vencida',
};

/** RF-D23: lo que se advierte antes de confirmar. Ninguna impide asignar sola (RN-D03). */
export interface Advertencia {
  codigo: CodigoAdvertencia;
  mensaje: string;
}

export const validarAsignacionSchema = z.object({
  profesionalId: z.uuid(),
  desde: fechaSchema,
  franjas: franjasSchema(1),
  /** Al cambiar el cronograma o reemplazar: no se compara contra sí misma. */
  asignacionId: z.uuid().optional(),
});
export type ValidarAsignacionInput = z.infer<typeof validarAsignacionSchema>;

export const crearAsignacionSchema = z.object({
  solicitudId: z.uuid(),
  profesionalId: z.uuid(),
  desde: fechaSchema,
  franjas: franjasSchema(1),
  justificacion: opcional(justificacionSchema),
});
export type CrearAsignacionInput = z.infer<typeof crearAsignacionSchema>;

export const reemplazarDaiSchema = z.object({
  /** `null`: el tramo termina y la asignación queda sin cobertura (RN-D17). */
  profesionalId: z.uuid().nullable(),
  /** Primer día del nuevo DAI; el anterior termina el día antes (RN-D10). */
  fecha: fechaSchema,
  motivo: motivoSchema,
  justificacion: opcional(justificacionSchema),
});
export type ReemplazarDaiInput = z.infer<typeof reemplazarDaiSchema>;

export const cerrarAsignacionSchema = z.object({
  /** Último día de la asignación. */
  fecha: fechaSchema,
  motivo: motivoSchema,
});

export const cambiarCronogramaSchema = z.object({
  franjas: franjasSchema(1),
  desde: fechaSchema,
  justificacion: opcional(justificacionSchema),
});
export type CambiarCronogramaInput = z.infer<typeof cambiarCronogramaSchema>;

export const listarAsignacionesQuerySchema = z.object({
  pacienteId: z.uuid().optional(),
  profesionalId: z.uuid().optional(),
  institucionId: z.uuid().optional(),
  estado: z.enum(ESTADOS_ASIGNACION).optional(),
  ...paginacion,
});

export interface AsignacionListado {
  id: string;
  paciente: PersonaRef;
  institucion: Ref;
  estado: EstadoAsignacion;
  desde: string;
  hasta: string | null;
  /** DAI del tramo vigente hoy (o el próximo, si todavía no empezó). */
  profesional: PersonaRef | null;
  minutosSemana: number;
}

export interface TramoAsignacion {
  id: string;
  profesional: PersonaRef;
  desde: string;
  hasta: string | null;
  motivoInicio: string;
  motivoFin: string | null;
  advertencias: CodigoAdvertencia[];
  justificacion: string | null;
}

export interface FranjaCronograma extends Franja {
  id: string;
  vigenteDesde: string;
  vigenteHasta: string | null;
}

export interface AsignacionDetalle extends AsignacionListado {
  solicitudId: string;
  motivoCierre: string | null;
  tramos: TramoAsignacion[];
  /** Franjas vigentes hoy o que empiezan después. */
  cronograma: FranjaCronograma[];
  /** Franjas que ya dejaron de regir (historial del cronograma). */
  cronogramaAnterior: FranjaCronograma[];
  /** Reemplazar el DAI (`dai_asignaciones.editar`). */
  puedeEditar: boolean;
  puedeCerrar: boolean;
  puedeCambiarCronograma: boolean;
}

/** RF-D07 · RF-D27: los tramos de un DAI. El paciente solo figura si quien consulta puede verlo (RN-D10). */
export interface TramoDelDai {
  asignacionId: string;
  institucion: Ref;
  paciente: PersonaRef | null;
  desde: string;
  hasta: string | null;
  motivoFin: string | null;
}
