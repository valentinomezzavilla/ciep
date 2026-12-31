import { z } from 'zod';
import type { AdjuntoListado } from './adjuntos';

/**
 * Etapa 6 · Historial clínico (RF-30 a RF-37). El contenido viaja en claro solo dentro de la sesión
 * del usuario autorizado; en la base está cifrado (D-048). Ninguno de estos datos va a logs ni a
 * la auditoría (RNF-04).
 */

export const TIPOS_ENTRADA = ['EVOLUTIVA', 'INFORME'] as const;
export type TipoEntrada = (typeof TIPOS_ENTRADA)[number];
export const ETIQUETA_TIPO_ENTRADA: Record<TipoEntrada, string> = {
  EVOLUTIVA: 'Evolutiva',
  INFORME: 'Informe',
};

/** Filtro de la cronología (RF-35): las entradas, los adjuntos clínicos o los cambios del plan. */
export const TIPOS_CRONOLOGIA = ['EVOLUTIVA', 'INFORME', 'ADJUNTO', 'PLAN'] as const;
export type TipoCronologia = (typeof TIPOS_CRONOLOGIA)[number];

const fecha = z.iso.date('Fecha inválida');
const textoClinico = z
  .string()
  .trim()
  .min(3, 'Escribí al menos 3 caracteres')
  .max(20000, 'Máximo 20.000 caracteres');
const tituloSchema = z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150');
const motivoOpcional = z
  .string()
  .trim()
  .max(500, 'Máximo 500 caracteres')
  .optional()
  .transform((m) => (m ? m : undefined))
  .refine((m) => m === undefined || m.length >= 3, 'Mínimo 3 caracteres');

export const crearEntradaSchema = z.discriminatedUnion('tipo', [
  /** RN-07: la evolutiva es de un paciente presente en un turno finalizado. */
  z.object({
    tipo: z.literal('EVOLUTIVA'),
    turnoId: z.uuid('Elegí la sesión'),
    texto: textoClinico,
  }),
  z.object({
    tipo: z.literal('INFORME'),
    titulo: tituloSchema,
    texto: textoClinico,
    fecha,
    especialidadId: z.uuid().nullish(),
  }),
]);
export type CrearEntradaInput = z.input<typeof crearEntradaSchema>;

/** RN-08 con D-046 #8: el autor edita cuando quiera; cada edición es una versión nueva. */
export const editarEntradaSchema = z.object({
  titulo: tituloSchema.optional(),
  texto: textoClinico,
  motivo: motivoOpcional,
  /** Versión que el autor tenía abierta: si cambió mientras tanto, se rechaza (409). */
  versionBase: z.number().int().min(1).optional(),
});

export const archivarEntradaSchema = z.object({
  motivo: z.string().trim().min(3, 'Indicá el motivo').max(500, 'Máximo 500 caracteres'),
});

export const historialQuerySchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
  profesionalId: z.uuid().optional(),
  especialidadId: z.uuid().optional(),
  tipo: z.enum(TIPOS_CRONOLOGIA).optional(),
  incluirArchivadas: z.enum(['0', '1']).default('0'),
});
export type HistorialQuery = z.input<typeof historialQuerySchema>;

export interface PersonaBreve {
  id: string;
  nombre: string;
  apellido: string;
}

export interface EntradaHistorial {
  id: string;
  tipo: TipoEntrada;
  fecha: string;
  profesional: PersonaBreve;
  especialidad: { id: string; nombre: string } | null;
  turno: { id: string; hora: string } | null;
  titulo: string | null;
  texto: string;
  version: number;
  creadaEn: string;
  actualizadaEn: string;
  /** Quien la lee es su autor (puede editarla y sumarle archivos). */
  esAutor: boolean;
  archivada: { en: string; motivo: string } | null;
  adjuntos: AdjuntoListado[];
}

export type ItemCronologia =
  | { clase: 'ENTRADA'; fecha: string; entrada: EntradaHistorial }
  | { clase: 'ADJUNTO'; fecha: string; adjunto: AdjuntoListado }
  | {
      clase: 'PLAN';
      fecha: string;
      plan: { numero: number; autor: string; creadaEn: string; motivo: string | null };
    };

export type ModoAccesoClinico = 'todos' | 'propio' | 'jerarquia' | 'emergencia';

export interface SesionSinEvolutiva {
  turnoId: string;
  fecha: string;
  hora: string;
  tipo: string;
}

export interface HistorialPaciente {
  paciente: PersonaBreve & { archivado: boolean };
  modo: ModoAccesoClinico;
  /** Vencimiento del acceso de emergencia, si se lee por esa vía. */
  emergenciaVence: string | null;
  items: ItemCronologia[];
  /** RF-49: sesiones finalizadas de quien consulta con el paciente presente y sin evolutiva. */
  sesionesSinEvolutiva: SesionSinEvolutiva[];
  puede: { crear: boolean; exportar: boolean };
}

export interface VersionEntrada {
  numero: number;
  titulo: string | null;
  texto: string;
  autor: string;
  creadaEn: string;
  motivo: string | null;
}

// --- Plan terapéutico (RF-33) ---

export const ESTADOS_OBJETIVO = ['PENDIENTE', 'EN_CURSO', 'LOGRADO', 'SUSPENDIDO'] as const;
export type EstadoObjetivo = (typeof ESTADOS_OBJETIVO)[number];
export const ETIQUETA_ESTADO_OBJETIVO: Record<EstadoObjetivo, string> = {
  PENDIENTE: 'Pendiente',
  EN_CURSO: 'En curso',
  LOGRADO: 'Logrado',
  SUSPENDIDO: 'Suspendido',
};

export const objetivoPlanSchema = z.object({
  descripcion: z.string().trim().min(2, 'Mínimo 2 caracteres').max(500, 'Máximo 500'),
  estado: z.enum(ESTADOS_OBJETIVO).default('PENDIENTE'),
});
export type ObjetivoPlan = z.infer<typeof objetivoPlanSchema>;

export const guardarPlanSchema = z.object({
  resumen: z.string().trim().min(3, 'Escribí al menos 3 caracteres').max(4000, 'Máximo 4.000'),
  objetivos: z.array(objetivoPlanSchema).max(30, 'Máximo 30 objetivos').default([]),
  fechaRevision: fecha.nullish(),
  motivo: motivoOpcional,
  versionBase: z.number().int().min(1).optional(),
});
export type GuardarPlanInput = z.input<typeof guardarPlanSchema>;

/** Lo que se cifra en cada versión del plan. */
export interface ContenidoPlan {
  resumen: string;
  objetivos: ObjetivoPlan[];
}

export interface VersionPlanResumen {
  numero: number;
  autor: string;
  creadaEn: string;
  motivo: string | null;
  /** La versión es el plan inicial de esa admisión (A7, Etapa 4). */
  admisionId: string | null;
}

export interface PlanTerapeutico extends ContenidoPlan {
  id: string;
  version: number;
  fechaRevision: string | null;
  revisionVencida: boolean;
  actualizadoEn: string;
  actualizadoPor: string;
  versiones: VersionPlanResumen[];
}

export interface PlanDelPaciente {
  plan: PlanTerapeutico | null;
  /** Quien consulta puede guardar una versión nueva (crear o editar, según exista). */
  puedeGuardar: boolean;
}

export interface VersionPlan extends ContenidoPlan {
  numero: number;
  fechaRevision: string | null;
  autor: string;
  creadaEn: string;
  motivo: string | null;
  admisionId: string | null;
}

// --- Acceso de emergencia (RF-07, CU-13) ---

export const LARGO_MINIMO_MOTIVO_EMERGENCIA = 10;
export const solicitarEmergenciaSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(LARGO_MINIMO_MOTIVO_EMERGENCIA, 'Explicá el motivo (mínimo 10 caracteres)')
    .max(500, 'Máximo 500 caracteres'),
});

export const busquedaEmergenciaSchema = z.object({
  q: z.string().trim().min(3, 'Escribí al menos 3 caracteres').max(100),
});

/** CU-13 paso 1: solo los datos mínimos de identificación. */
export interface PacienteParaEmergencia extends PersonaBreve {
  /** Últimos tres dígitos del documento, para distinguir homónimos. */
  documentoFinal: string | null;
}

export interface AccesoEmergenciaVigente {
  pacienteId: string;
  nombre: string;
  apellido: string;
  venceEn: string;
}
