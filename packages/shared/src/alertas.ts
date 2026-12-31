import { z } from 'zod';
import { horaSchema } from './configuracion';

/** Etapa 7 · Asistencia, alertas y notificaciones (RF-50 a RF-56, RN-13, RN-14, A3, A4). */

export const TIPOS_REGLA_ALERTA = ['FALTAS_CONSECUTIVAS', 'DIAS_SIN_ASISTIR'] as const;
export type TipoReglaAlerta = (typeof TIPOS_REGLA_ALERTA)[number];
export const ETIQUETA_TIPO_REGLA: Record<TipoReglaAlerta, string> = {
  FALTAS_CONSECUTIVAS: 'Faltas consecutivas',
  DIAS_SIN_ASISTIR: 'Días sin asistir',
};
/** Límites del umbral por tipo (iguales a los de la base). */
export const UMBRAL_REGLA: Record<TipoReglaAlerta, { min: number; max: number }> = {
  FALTAS_CONSECUTIVAS: { min: 1, max: 20 },
  DIAS_SIN_ASISTIR: { min: 7, max: 365 },
};

export interface ReglaAlerta {
  id: string;
  nombre: string;
  tipo: TipoReglaAlerta;
  umbral: number;
  cuentaAusenciasConAviso: boolean;
  activa: boolean;
  alertasAbiertas: number;
  actualizadaEn: string;
  actualizadaPor: string | null;
}

const umbralValido = (r: { tipo: TipoReglaAlerta; umbral: number }) =>
  r.umbral >= UMBRAL_REGLA[r.tipo].min && r.umbral <= UMBRAL_REGLA[r.tipo].max;
const mensajeUmbral = {
  message: 'Faltas: de 1 a 20. Días sin asistir: de 7 a 365.',
  path: ['umbral'],
};

export const crearReglaAlertaSchema = z
  .object({
    nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(80, 'Máximo 80 caracteres'),
    tipo: z.enum(TIPOS_REGLA_ALERTA),
    umbral: z.number().int('Tiene que ser un número entero'),
    cuentaAusenciasConAviso: z.boolean().default(true),
    activa: z.boolean().default(true),
  })
  .refine(umbralValido, mensajeUmbral);
export type CrearReglaAlertaInput = z.infer<typeof crearReglaAlertaSchema>;

/** El tipo no cambia: cambiaría el sentido de las alertas ya abiertas. */
export const editarReglaAlertaSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(80, 'Máximo 80 caracteres'),
  umbral: z.number().int('Tiene que ser un número entero'),
  cuentaAusenciasConAviso: z.boolean(),
  activa: z.boolean(),
});
export type EditarReglaAlertaInput = z.infer<typeof editarReglaAlertaSchema>;

export const ESTADOS_ALERTA = ['ABIERTA', 'CERRADA'] as const;
export type EstadoAlerta = (typeof ESTADOS_ALERTA)[number];
export const CIERRES_ALERTA = ['RETOMO_ASISTENCIA', 'BAJA_POR_ABANDONO', 'SIN_EFECTO'] as const;
export type CierreAlerta = (typeof CIERRES_ALERTA)[number];
export const ETIQUETA_CIERRE: Record<CierreAlerta, string> = {
  RETOMO_ASISTENCIA: 'Retomó la asistencia',
  BAJA_POR_ABANDONO: 'Baja por abandono',
  SIN_EFECTO: 'Cerrada sin efecto',
};
export const MEDIOS_GESTION = ['LLAMADO', 'MENSAJE', 'CORREO', 'ENTREVISTA', 'OTRO'] as const;
export type MedioGestion = (typeof MEDIOS_GESTION)[number];
export const ETIQUETA_MEDIO: Record<MedioGestion, string> = {
  LLAMADO: 'Llamado',
  MENSAJE: 'Mensaje',
  CORREO: 'Correo',
  ENTREVISTA: 'Entrevista',
  OTRO: 'Otro',
};

export interface AlertaResumen {
  id: string;
  paciente: { id: string; nombre: string; apellido: string };
  regla: { id: string; nombre: string; tipo: TipoReglaAlerta; umbral: number };
  valor: number;
  estado: EstadoAlerta;
  abiertaEn: string;
  cierre: CierreAlerta | null;
  cerradaEn: string | null;
  gestiones: number;
  ultimaGestionEn: string | null;
}

export interface GestionAlerta {
  id: string;
  medio: MedioGestion;
  resultado: string;
  realizadaEn: string;
  registradaPor: string;
  registradaEn: string;
}

export interface AlertaDetalle extends AlertaResumen {
  motivoCierre: string | null;
  cerradaPor: string | null;
  gestionesDetalle: GestionAlerta[];
  /** Admisión vigente del paciente, para la baja por abandono. */
  admision: { id: string; estado: string } | null;
  puede: { gestionar: boolean; cerrar: boolean; darDeBaja: boolean };
}

export const listarAlertasQuerySchema = z.object({
  estado: z.enum(ESTADOS_ALERTA).default('ABIERTA'),
  pacienteId: z.uuid().optional(),
});

export const registrarGestionSchema = z.object({
  medio: z.enum(MEDIOS_GESTION),
  resultado: z.string().trim().min(3, 'Mínimo 3 caracteres').max(1000, 'Máximo 1000 caracteres'),
  fecha: z.iso.date('Fecha inválida'),
  hora: horaSchema,
});
export type RegistrarGestionInput = z.infer<typeof registrarGestionSchema>;

/** RF-56: cerrar sin efecto (con motivo) o iniciar la baja por abandono (cambia la admisión a BAJA). */
export const cerrarAlertaSchema = z.object({
  cierre: z.enum(['SIN_EFECTO', 'BAJA_POR_ABANDONO']),
  motivo: z.string().trim().min(3, 'Mínimo 3 caracteres').max(500, 'Máximo 500 caracteres'),
});
export type CerrarAlertaInput = z.infer<typeof cerrarAlertaSchema>;

/** RF-51: indicadores de asistencia del paciente. */
export interface ResumenAsistencia {
  presentes: number;
  ausentesConAviso: number;
  ausentesSinAviso: number;
  canceladosCentro: number;
  /** Presentes sobre (presentes + ausencias); `null` si todavía no hay registros. */
  porcentaje: number | null;
  rachaFaltas: number;
  ultimaAsistencia: string | null;
  riesgoAbandono: boolean;
  alertas: AlertaResumen[];
  recientes: {
    turnoId: string;
    fecha: string;
    hora: string;
    profesional: string;
    resultado: string;
  }[];
}

// ---------------------------------------------------------------------------------------------
// Notificaciones en la app (A3/A4, RF-66)

export interface Notificacion {
  id: string;
  tipo: string;
  titulo: string;
  cuerpo: string | null;
  enlace: string | null;
  paciente: { id: string; nombre: string; apellido: string } | null;
  creadaEn: string;
  leida: boolean;
}

export const listarNotificacionesQuerySchema = z.object({
  soloNoLeidas: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  antesDe: z.iso.datetime({ offset: true }).optional(),
});
