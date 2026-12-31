import { z } from 'zod';
import { diasEntre } from './fechas';
import { fechaSchema, opcional } from './personas';

/**
 * Fase 2 · Etapa D3: acompañamientos generados desde el cronograma, agenda, registro de la jornada,
 * suplencias, novedades y correcciones (RF-D31 a RF-D37; RN-D02, RN-D07 a RN-D09). Plan §4.3 y §6.3.
 */

export const ESTADOS_ACOMPANAMIENTO = ['PROGRAMADO', 'REGISTRADO', 'CANCELADO'] as const;
export type EstadoAcompanamiento = (typeof ESTADOS_ACOMPANAMIENTO)[number];

/** RN-D08: cada jornada termina en uno de estos resultados. */
export const RESULTADOS_ACOMPANAMIENTO = [
  'REALIZADO',
  'PACIENTE_AUSENTE',
  'SUSPENDIDO_INSTITUCION',
  'DAI_AUSENTE_CON_AVISO',
  'DAI_AUSENTE_SIN_AVISO',
] as const;
export type ResultadoAcompanamiento = (typeof RESULTADOS_ACOMPANAMIENTO)[number];
export const ETIQUETA_RESULTADO: Record<ResultadoAcompanamiento, string> = {
  REALIZADO: 'Realizado',
  PACIENTE_AUSENTE: 'Paciente ausente',
  SUSPENDIDO_INSTITUCION: 'Suspendido por la institución',
  DAI_AUSENTE_CON_AVISO: 'DAI ausente con aviso',
  DAI_AUSENTE_SIN_AVISO: 'DAI ausente sin aviso',
};
/**
 * D-057: el DAI registra lo que pasó en la jornada. Las ausencias del DAI las registran el Líder o el
 * Administrador al corregir (o la tarea diaria, si la jornada quedó sin cubrir).
 */
export const RESULTADOS_DEL_DAI = [
  'REALIZADO',
  'PACIENTE_AUSENTE',
  'SUSPENDIDO_INSTITUCION',
] as const satisfies readonly ResultadoAcompanamiento[];

export const MOTIVOS_SIN_COBERTURA = [
  'LICENCIA',
  'CONFLICTO_TURNO',
  'CONFLICTO_ACOMPANAMIENTO',
] as const;
export type MotivoSinCobertura = (typeof MOTIVOS_SIN_COBERTURA)[number];
export const ETIQUETA_SIN_COBERTURA: Record<MotivoSinCobertura, string> = {
  LICENCIA: 'El DAI tiene licencia',
  CONFLICTO_TURNO: 'El DAI tiene un turno del Centro',
  CONFLICTO_ACOMPANAMIENTO: 'El DAI tiene otro acompañamiento',
};

/** Días máximos que abarca una consulta de la agenda (una vista de mes con sus bordes). */
export const DIAS_MAXIMOS_AGENDA = 62;

export const agendaDaiQuerySchema = z
  .object({
    desde: fechaSchema,
    hasta: fechaSchema,
    profesionalId: z.uuid('DAI inválido').optional(),
    institucionId: z.uuid('Institución inválida').optional(),
    pacienteId: z.uuid('Paciente inválido').optional(),
  })
  .refine((v) => v.hasta >= v.desde, {
    message: 'La fecha final es anterior a la inicial',
    path: ['hasta'],
  })
  .refine((v) => diasEntre(v.desde, v.hasta) < DIAS_MAXIMOS_AGENDA, {
    message: `Elegí un período de hasta ${DIAS_MAXIMOS_AGENDA} días`,
    path: ['hasta'],
  });
export type AgendaDaiQuery = z.infer<typeof agendaDaiQuerySchema>;

const motivoSchema = z
  .string()
  .trim()
  .min(3, 'Mínimo 3 caracteres')
  .max(300, 'Máximo 300 caracteres');

const exigeMotivo = (v: { resultado: ResultadoAcompanamiento; motivoResultado?: string | null }) =>
  v.resultado === 'REALIZADO' || !!v.motivoResultado;

/** RF-D33 · RN-D08: lo registra el titular o el suplente, dentro del plazo (RN-D09). */
export const registrarResultadoSchema = z
  .object({
    resultado: z.enum(RESULTADOS_DEL_DAI, 'Elegí el resultado'),
    motivoResultado: opcional(motivoSchema),
  })
  .refine(exigeMotivo, { message: 'Contá brevemente el motivo', path: ['motivoResultado'] });
export type RegistrarResultadoInput = z.infer<typeof registrarResultadoSchema>;

/** RN-D09: fuera de plazo (o para registrar una ausencia del DAI) corrigen el Líder o el Administrador. */
export const corregirAcompanamientoSchema = z
  .object({
    resultado: z.enum(RESULTADOS_ACOMPANAMIENTO, 'Elegí el resultado'),
    motivoResultado: opcional(motivoSchema),
    motivo: motivoSchema,
  })
  .refine(exigeMotivo, { message: 'Contá brevemente el motivo', path: ['motivoResultado'] });
export type CorregirAcompanamientoInput = z.infer<typeof corregirAcompanamientoSchema>;

/** RF-D36: novedades breves. */
export const novedadAcompanamientoSchema = z.object({
  texto: z
    .string()
    .trim()
    .min(2, 'Escribí la novedad')
    .max(1000, 'Máximo 1000 caracteres: es una novedad breve'),
});

/** RF-D35 · CU-D09. */
export const suplenteSchema = z.object({ profesionalId: z.uuid('Elegí un DAI') });

/** Id y nombre para mostrar (persona, institución). */
export interface Referencia {
  id: string;
  nombre: string;
}

/** Fila de la agenda (RF-D32). `paciente` es null si quien consulta ya no puede verlo (RN-D10, RN-D14). */
export interface AcompanamientoAgenda {
  id: string;
  asignacionId: string;
  fecha: string;
  desde: string;
  hasta: string;
  estado: EstadoAcompanamiento;
  resultado: ResultadoAcompanamiento | null;
  titular: Referencia;
  suplente: Referencia | null;
  sinCobertura: MotivoSinCobertura | null;
  institucion: Referencia;
  paciente: Referencia | null;
  /** Pasó el plazo sin registro (RN-D09). */
  vencido: boolean;
  /** Quien consulta puede registrar la jornada ahora (titular o suplente, dentro del plazo). */
  puedeRegistrar: boolean;
}

export interface NovedadAcompanamiento {
  id: string;
  texto: string;
  autor: string;
  creadaEn: string;
}

export interface CorreccionAcompanamiento {
  resultadoAnterior: ResultadoAcompanamiento | null;
  resultadoNuevo: ResultadoAcompanamiento;
  motivo: string;
  por: string;
  en: string;
}

export interface AcompanamientoDetalle extends AcompanamientoAgenda {
  llegadaEn: string | null;
  salidaEn: string | null;
  registradoEn: string | null;
  registradoPor: string | null;
  registroAutomatico: boolean;
  motivoResultado: string | null;
  /** Hasta cuándo se puede registrar (RN-D09). */
  plazoHasta: string;
  motivoCancelacion: string | null;
  novedades: NovedadAcompanamiento[];
  correcciones: CorreccionAcompanamiento[];
  puedeCorregir: boolean;
  puedeSuplente: boolean;
  puedeAgregarNovedad: boolean;
}

/** P3: lo mínimo del paciente que ve el DAI. */
/** CU-D09: DAI libre para cubrir una jornada puntual. */
export interface CandidatoSuplente {
  id: string;
  nombre: string;
  documentacionVencida: boolean;
}

export interface PacienteDaiListado {
  id: string;
  nombre: string;
  apellido: string;
  edad: number | null;
  instituciones: string[];
}

export interface VinculoParaDai {
  nombre: string;
  relacion: string;
  telefono: string | null;
}

export interface AsignacionDelPaciente {
  id: string;
  institucion: Referencia;
  dai: Referencia | null;
  desde: string;
  hasta: string | null;
  estado: string;
  franjas: { diaSemana: number; desde: string; hasta: string }[];
}

export interface PacienteDaiDetalle extends PacienteDaiListado {
  asignaciones: AsignacionDelPaciente[];
  vinculos: VinculoParaDai[];
}

// ---------------------------------------------------------------- D4 · celular y sin conexión

/** RNF-D01: jornada de la vista Hoy, con lo que ya se marcó. */
export interface JornadaHoy extends AcompanamientoAgenda {
  llegadaEn: string | null;
  salidaEn: string | null;
}

/** RNF-D01: lo que el DAI tiene que hacer hoy y lo que le quedó sin registrar dentro del plazo. */
export interface HoyDai {
  fecha: string;
  jornadas: JornadaHoy[];
  pendientes: JornadaHoy[];
  /** RNF-D03: cuánto guarda el celular un registro hecho sin señal. */
  horasSinConexion: number;
}

/** Tope de ítems por envío (una semana de jornadas sobra). */
export const MAX_SINCRONIZACION = 50;

const instante = z.iso.datetime({ offset: true, message: 'Fecha y hora inválidas' });

/**
 * RNF-D02 · RNF-D03: lo que el celular guardó sin señal. Solo el id, las horas y "realizado": un resultado
 * con motivo, o una novedad, pueden tener datos del paciente y no se guardan en el dispositivo (D-058).
 */
export const itemSincronizacionSchema = z
  .object({
    acompanamientoId: z.uuid('Identificador inválido'),
    llegadaEn: instante.nullish(),
    salidaEn: instante.nullish(),
    resultado: z.literal('REALIZADO').nullish(),
    horaDispositivo: instante,
  })
  .refine((v) => v.llegadaEn || v.salidaEn || v.resultado, {
    message: 'No hay nada para enviar',
    path: ['resultado'],
  });

export const sincronizarSchema = z
  .object({ items: z.array(itemSincronizacionSchema).min(1).max(MAX_SINCRONIZACION) })
  .refine((v) => new Set(v.items.map((i) => i.acompanamientoId)).size === v.items.length, {
    message: 'Hay jornadas repetidas en el envío',
    path: ['items'],
  });
export type ItemSincronizacion = z.infer<typeof itemSincronizacionSchema>;

export interface ResultadoSincronizacion {
  acompanamientoId: string;
  estado: 'ACEPTADO' | 'RECHAZADO';
  codigo?: string;
  mensaje?: string;
}
