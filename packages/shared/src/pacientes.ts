import { z } from 'zod';
import type { CoberturaListada } from './financiadores';
import {
  documentoCompleto,
  fechaSchema,
  MENSAJE_DOCUMENTO,
  opcional,
  personaShape,
  type PersonaDatos,
  type PersonaResumen,
} from './personas';

/** Mayoría de edad en Argentina (RN-11: un menor requiere responsable legal para el ingreso). */
export const EDAD_MAYORIA = 18;

const pacienteShape = {
  ...personaShape,
  /** Fase 2 (AD-D08): institución registrada. El texto de la Fase 1 queda de solo lectura. */
  institucionId: opcional(z.uuid()),
  observaciones: opcional(z.string().trim().max(1000, 'Máximo 1000 caracteres')),
};

export const crearPacienteSchema = z
  .object({ ...pacienteShape, confirmarDuplicado: z.boolean().default(false) })
  .refine((v) => documentoCompleto(v), { message: MENSAJE_DOCUMENTO, path: ['documentoNumero'] });
export type CrearPacienteInput = z.infer<typeof crearPacienteSchema>;

export const actualizarPacienteSchema = z
  .object(pacienteShape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar')
  .refine((v) => documentoCompleto(v, true), {
    message: MENSAJE_DOCUMENTO,
    path: ['documentoNumero'],
  });
export type ActualizarPacienteInput = z.infer<typeof actualizarPacienteSchema>;

export const listarPacientesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  archivados: z.enum(['0', '1']).default('0'),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
});

export const duplicadosQuerySchema = z.object({
  documentoTipo: z.enum(['DNI', 'LC', 'LE', 'CI', 'PASAPORTE', 'OTRO']),
  documentoNumero: z.string().trim().min(3).max(20),
});

export const archivarPacienteSchema = z.object({
  motivo: opcional(z.string().trim().max(300, 'Máximo 300 caracteres')),
});

export const TIPOS_VINCULO = [
  'MADRE',
  'PADRE',
  'TUTOR',
  'REPRESENTANTE_LEGAL',
  'ABUELO',
  'HERMANO',
  'PAREJA',
  'OTRO',
] as const;
export type TipoVinculo = (typeof TIPOS_VINCULO)[number];
export const ETIQUETA_TIPO_VINCULO: Record<TipoVinculo, string> = {
  MADRE: 'Madre',
  PADRE: 'Padre',
  TUTOR: 'Tutor/a',
  REPRESENTANTE_LEGAL: 'Representante legal',
  ABUELO: 'Abuelo/a',
  HERMANO: 'Hermano/a',
  PAREJA: 'Pareja',
  OTRO: 'Otro',
};

/** Las marcas son falsas por defecto al crear el vínculo; al editar, lo que no se informa no se toca. */
const marcasShape = {
  tipoVinculo: z.enum(TIPOS_VINCULO),
  esResponsableLegal: z.boolean(),
  esResponsablePago: z.boolean(),
  accedePortal: z.boolean(),
  recibeAvisos: z.boolean(),
  desde: opcional(fechaSchema),
};
const marcasPorDefecto = {
  esResponsableLegal: z.boolean().default(false),
  esResponsablePago: z.boolean().default(false),
  accedePortal: z.boolean().default(false),
  recibeAvisos: z.boolean().default(false),
};

/** A2: vincula a una persona existente (`personaId`) o crea una nueva (`persona`), con sus marcas y vigencia. */
export const crearVinculoSchema = z
  .object({
    ...marcasShape,
    ...marcasPorDefecto,
    personaId: z.uuid().optional(),
    persona: z.object(personaShape).optional(),
    confirmarDuplicado: z.boolean().default(false),
  })
  .refine((v) => (v.personaId ? 1 : 0) + (v.persona ? 1 : 0) === 1, {
    message: 'Elegí una persona existente o cargá una nueva',
    path: ['personaId'],
  })
  .refine((v) => !v.persona || documentoCompleto(v.persona), {
    message: MENSAJE_DOCUMENTO,
    path: ['persona', 'documentoNumero'],
  });
export type CrearVinculoInput = z.infer<typeof crearVinculoSchema>;

export const actualizarVinculoSchema = z
  .object({
    ...marcasShape,
    hasta: opcional(fechaSchema),
    /** Datos de contacto de la persona vinculada (p. ej. un teléfono nuevo del responsable). */
    persona: z.object(personaShape).partial().optional(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');
export type ActualizarVinculoInput = z.infer<typeof actualizarVinculoSchema>;

export interface VinculoListado {
  id: string;
  persona: PersonaDatos;
  tipoVinculo: string;
  esResponsableLegal: boolean;
  esResponsablePago: boolean;
  accedePortal: boolean;
  recibeAvisos: boolean;
  desde: string;
  hasta: string | null;
  vigente: boolean;
}

export interface PacienteListado extends PersonaResumen {
  archivado: boolean;
}

export interface PacienteDetalle {
  datos: PersonaDatos;
  /** Fase 2: institución registrada (AD-D08). */
  institucion: { id: string; nombre: string; archivada: boolean } | null;
  /** RF-22: texto original de la Fase 1, de solo lectura (se migró a `institucion`). */
  institucionEducativa: string | null;
  observaciones: string | null;
  archivado: boolean;
  archivadoEn: string | null;
  motivoArchivo: string | null;
  /** RN-11: lo usa la admisión (Etapa 4) para exigir responsable legal a un menor. */
  esMenor: boolean | null;
  tieneResponsableLegalVigente: boolean;
  vinculos: VinculoListado[];
  coberturas: CoberturaListada[];
}

/** RF-28: coincidencias por documento. Solo lo mínimo para decidir si es la misma persona. */
export interface PosibleDuplicado extends PersonaResumen {
  archivado: boolean;
}
