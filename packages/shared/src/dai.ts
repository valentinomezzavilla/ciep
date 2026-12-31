import { z } from 'zod';
import { correoSchema } from './acceso';
import { archivoAdjuntoSchema } from './adjuntos';
import {
  documentoCompleto,
  fechaSchema,
  MENSAJE_DOCUMENTO,
  opcional,
  personaShape,
  type PersonaDatos,
} from './personas';
import type { FranjaDisponibilidad } from './profesionales';

/**
 * Fase 2 · Etapa D1: zonas, instituciones y directorio DAI (RF-D01 a RF-D08, RF-D10 a RF-D14).
 * Plan en docs/fase-2-plan.md (D-054).
 */

const motivoSchema = z
  .string()
  .trim()
  .min(3, 'Mínimo 3 caracteres')
  .max(300, 'Máximo 300 caracteres');
export const archivarConMotivoSchema = z.object({ motivo: motivoSchema });

const paginacion = {
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
};
const booleanoQuery = z
  .enum(['0', '1'])
  .optional()
  .transform((v) => v === '1');

// ---------------------------------------------------------------- zonas

export interface Zona {
  id: string;
  nombre: string;
  activa: boolean;
}
const nombreZona = z.string().trim().min(2, 'Mínimo 2 caracteres').max(80, 'Máximo 80 caracteres');
export const crearZonaSchema = z.object({ nombre: nombreZona });
export const actualizarZonaSchema = z
  .object({ nombre: nombreZona, activa: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');

// ---------------------------------------------------------------- instituciones

export const TIPOS_INSTITUCION = [
  'JARDIN',
  'ESCUELA_COMUN',
  'ESCUELA_ESPECIAL',
  'OTRA',
  'SIN_CLASIFICAR',
] as const;
export type TipoInstitucion = (typeof TIPOS_INSTITUCION)[number];
export const ETIQUETA_TIPO_INSTITUCION: Record<TipoInstitucion, string> = {
  JARDIN: 'Jardín',
  ESCUELA_COMUN: 'Escuela común',
  ESCUELA_ESPECIAL: 'Escuela especial',
  OTRA: 'Otra',
  SIN_CLASIFICAR: 'Sin clasificar',
};

const nombreInstitucion = z
  .string()
  .trim()
  .min(2, 'Mínimo 2 caracteres')
  .max(150, 'Máximo 150 caracteres');
const institucionShape = {
  nombre: nombreInstitucion,
  tipo: z.enum(TIPOS_INSTITUCION),
  domicilio: opcional(z.string().trim().max(200, 'Máximo 200 caracteres')),
  zonaId: opcional(z.uuid()),
  observaciones: opcional(z.string().trim().max(1000, 'Máximo 1000 caracteres')),
};
export const crearInstitucionSchema = z.object(institucionShape);
export type CrearInstitucionInput = z.infer<typeof crearInstitucionSchema>;
export const actualizarInstitucionSchema = z
  .object(institucionShape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');
export type ActualizarInstitucionInput = z.infer<typeof actualizarInstitucionSchema>;
/** Alta rápida desde la ficha del paciente del Centro: solo el nombre. */
export const crearInstitucionRapidaSchema = z.object({ nombre: nombreInstitucion });

export const listarInstitucionesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  tipo: z.enum(TIPOS_INSTITUCION).optional(),
  zonaId: z.uuid().optional(),
  archivadas: booleanoQuery,
  ...paginacion,
});
export const opcionesInstitucionQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
});

const contactoShape = {
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  cargo: opcional(z.string().trim().max(100, 'Máximo 100 caracteres')),
  telefono: opcional(z.string().trim().max(40, 'Máximo 40 caracteres')),
  correo: opcional(correoSchema),
};
export const crearContactoInstitucionSchema = z.object(contactoShape);
export type CrearContactoInstitucionInput = z.infer<typeof crearContactoInstitucionSchema>;
export const actualizarContactoInstitucionSchema = z
  .object(contactoShape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');

export const crearRequisitoInstitucionSchema = z.object({
  descripcion: z.string().trim().min(2, 'Mínimo 2 caracteres').max(300, 'Máximo 300 caracteres'),
});

export interface InstitucionListado {
  id: string;
  nombre: string;
  tipo: TipoInstitucion;
  zona: { id: string; nombre: string } | null;
  archivada: boolean;
  /** Pacientes no archivados que tienen esta institución en su ficha. */
  cantidadPacientes: number;
}
export interface ContactoInstitucion {
  id: string;
  nombre: string;
  cargo: string | null;
  telefono: string | null;
  correo: string | null;
}
export interface RequisitoInstitucion {
  id: string;
  descripcion: string;
}
export interface InstitucionDetalle extends InstitucionListado {
  domicilio: string | null;
  observaciones: string | null;
  creadaPorMigracion: boolean;
  motivoArchivo: string | null;
  contactos: ContactoInstitucion[];
  requisitos: RequisitoInstitucion[];
}
/** RF-D13. Los DAI vinculados se suman con las asignaciones (Etapa D2). */
export interface VinculadosInstitucion {
  pacientes: { id: string; nombre: string; apellido: string }[];
  dai: { id: string; nombre: string; apellido: string }[];
}
export interface InstitucionOpcion {
  id: string;
  nombre: string;
  tipo: TipoInstitucion;
}

// ---------------------------------------------------------------- directorio DAI

/** RN-D05: estado calculado, nunca cargado a mano. */
export const ESTADOS_DAI = ['DISPONIBLE', 'PARCIAL', 'ASIGNADO', 'INACTIVO'] as const;
export type EstadoDai = (typeof ESTADOS_DAI)[number];
export const ETIQUETA_ESTADO_DAI: Record<EstadoDai, string> = {
  DISPONIBLE: 'Disponible',
  PARCIAL: 'Parcialmente asignado',
  ASIGNADO: 'Asignado',
  INACTIVO: 'Inactivo',
};

/**
 * RN-D05: inactivo (ficha inactiva o perfil archivado); disponible (sin asignaciones activas);
 * asignado (el cronograma vigente cubre toda su disponibilidad); parcialmente asignado (el resto).
 */
export function estadoDai(d: {
  activo: boolean;
  minutosDisponibles: number;
  minutosAsignados: number;
}): EstadoDai {
  if (!d.activo) return 'INACTIVO';
  if (d.minutosAsignados <= 0) return 'DISPONIBLE';
  if (d.minutosAsignados >= d.minutosDisponibles) return 'ASIGNADO';
  return 'PARCIAL';
}

export const TIPOS_PROFESIONAL_DAI = ['DAI', 'AMBOS'] as const;

const perfilShape = {
  formacion: opcional(z.string().trim().max(300, 'Máximo 300 caracteres')),
  titulo: opcional(z.string().trim().max(150, 'Máximo 150 caracteres')),
  experienciaAnios: opcional(z.number().int().min(0).max(70)),
  experiencia: opcional(z.string().trim().max(1000, 'Máximo 1000 caracteres')),
  radioKm: opcional(z.number().int().min(0).max(500)),
  observaciones: opcional(z.string().trim().max(1000, 'Máximo 1000 caracteres')),
};
export const perfilDaiSchema = z.object(perfilShape);
export type PerfilDaiInput = z.infer<typeof perfilDaiSchema>;

const zonaIdsSchema = z.array(z.uuid()).max(50);

/** CU-D01: alta de un DAI nuevo (persona + profesional DAI + perfil + zonas) en una transacción. */
export const crearDaiSchema = z
  .object({
    ...personaShape,
    matricula: opcional(z.string().trim().max(40, 'Máximo 40 caracteres')),
    especialidadIds: z.array(z.uuid()).max(20).default([]),
    zonaIds: zonaIdsSchema.default([]),
    perfil: perfilDaiSchema.default({}),
  })
  .refine((v) => documentoCompleto(v), { message: MENSAJE_DOCUMENTO, path: ['documentoNumero'] });
export type CrearDaiInput = z.infer<typeof crearDaiSchema>;

/** Datos de la ficha que se editan desde el portal DAI. Con alcance propio, solo el contacto. */
export const actualizarDaiSchema = z
  .object({
    ...personaShape,
    matricula: opcional(z.string().trim().max(40, 'Máximo 40 caracteres')),
    especialidadIds: z.array(z.uuid()).max(20),
    zonaIds: zonaIdsSchema,
    perfil: perfilDaiSchema.partial(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar')
  .refine((v) => documentoCompleto(v, true), {
    message: MENSAJE_DOCUMENTO,
    path: ['documentoNumero'],
  });
export type ActualizarDaiInput = z.infer<typeof actualizarDaiSchema>;

const horaQuery = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (HH:MM)');

/** RF-D05: búsqueda y filtros por especialidad, edad, zona, disponibilidad y estado. */
export const listarDaiQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    especialidadId: z.uuid().optional(),
    zonaId: z.uuid().optional(),
    edadMin: z.coerce.number().int().min(0).max(120).optional(),
    edadMax: z.coerce.number().int().min(0).max(120).optional(),
    /** Disponibilidad: el DAI tiene una franja ese día que cubre de `desde` a `hasta`. */
    diaSemana: z.coerce.number().int().min(1).max(7).optional(),
    desde: horaQuery.optional(),
    hasta: horaQuery.optional(),
    estado: z.enum(ESTADOS_DAI).optional(),
    ...paginacion,
  })
  .refine((v) => !v.edadMin || !v.edadMax || v.edadMin <= v.edadMax, {
    message: 'La edad mínima es mayor que la máxima',
    path: ['edadMax'],
  })
  .refine((v) => (v.desde || v.hasta ? v.diaSemana !== undefined : true), {
    message: 'Elegí el día para buscar por horario',
    path: ['diaSemana'],
  })
  .refine((v) => !v.desde || !v.hasta || v.desde < v.hasta, {
    message: 'La hora de fin debe ser posterior a la de inicio',
    path: ['hasta'],
  });
export type ListarDaiQuery = z.infer<typeof listarDaiQuerySchema>;

export interface DaiListado {
  id: string;
  nombre: string;
  apellido: string;
  edad: number | null;
  especialidades: { id: string; nombre: string }[];
  zonas: { id: string; nombre: string }[];
  estado: EstadoDai;
  /** Minutos semanales de disponibilidad y de cronograma vigente (RN-D05). */
  minutosDisponibles: number;
  minutosAsignados: number;
  /** RN-D16: tiene algún documento vigente (no archivado) ya vencido. */
  documentacionVencida: boolean;
  /** Sin franjas o sin zonas no recibe sugerencias (D-054, P1). */
  datosIncompletos: boolean;
}

export interface PerfilDai {
  formacion: string | null;
  titulo: string | null;
  experienciaAnios: number | null;
  experiencia: string | null;
  radioKm: number | null;
  observaciones: string | null;
  archivado: boolean;
  motivoArchivo: string | null;
}

export interface DaiDetalle extends DaiListado {
  tipo: 'DAI' | 'AMBOS';
  profesionalActivo: boolean;
  matricula: string | null;
  email: string | null;
  telefono: string | null;
  /** Documento y fecha de nacimiento: solo con edición total (mínimo dato para el resto). */
  datos?: PersonaDatos;
  /** RN-D15: domicilio exacto, solo con `dai_domicilio.ver`. Sin permiso, el campo no llega. */
  domicilio?: string | null;
  perfil: PerfilDai;
  disponibilidad: FranjaDisponibilidad[];
  /** Qué puede editar quien consulta: toda la ficha, solo su contacto y disponibilidad, o nada. */
  edicion: 'TOTAL' | 'CONTACTO' | null;
  puedeVerDocumentos: boolean;
  puedeCargarDocumentos: boolean;
  puedeArchivarDocumentos: boolean;
  puedeArchivar: boolean;
}

/** Profesionales del Centro (tipo CENTRO) que pueden sumar un perfil DAI. */
export interface ProfesionalSinPerfilDai {
  id: string;
  nombre: string;
  apellido: string;
}

// ---------------------------------------------------------------- documentación (RF-D06)

export const TIPOS_DOCUMENTO_DAI = [
  'TITULO',
  'CERTIFICADO',
  'SEGURO',
  'ANTECEDENTES',
  'OTRO',
] as const;
export type TipoDocumentoDai = (typeof TIPOS_DOCUMENTO_DAI)[number];
export const ETIQUETA_TIPO_DOCUMENTO_DAI: Record<TipoDocumentoDai, string> = {
  TITULO: 'Título',
  CERTIFICADO: 'Certificado',
  SEGURO: 'Seguro',
  ANTECEDENTES: 'Certificado de antecedentes',
  OTRO: 'Otro',
};

export const crearDocumentoDaiSchema = z.object({
  tipo: z.enum(TIPOS_DOCUMENTO_DAI),
  descripcion: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  venceEl: opcional(fechaSchema),
  archivo: archivoAdjuntoSchema,
});
export type CrearDocumentoDaiInput = z.infer<typeof crearDocumentoDaiSchema>;

export interface DocumentoDai {
  id: string;
  tipo: TipoDocumentoDai;
  descripcion: string;
  venceEl: string | null;
  vencido: boolean;
  nombreArchivo: string;
  tamano: number;
  cargadoEn: string;
  archivado: boolean;
  motivoArchivo: string | null;
}
