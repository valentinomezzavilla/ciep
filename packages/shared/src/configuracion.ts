import { z } from 'zod';
import { minutosDeHora } from './profesionales';

/**
 * Módulo "Configuración" (D-046): parámetros del sistema editables sin tocar código. Cada etapa suma
 * los suyos acá y su valor inicial en una migración. El servidor valida cada valor con su esquema.
 */
export const horaSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Usá el formato HH:MM (24 horas)');

export const franjaHorariaSchema = z
  .object({
    dia: z.number().int().min(1).max(7),
    desde: horaSchema,
    hasta: horaSchema,
  })
  .refine((f) => minutosDeHora(f.hasta) > minutosDeHora(f.desde), {
    message: 'La hora de cierre tiene que ser posterior a la de apertura',
    path: ['hasta'],
  });
export type FranjaHoraria = z.infer<typeof franjaHorariaSchema>;

const sinSuperponer = (franjas: FranjaHoraria[]) =>
  franjas.every((a, i) =>
    franjas.every(
      (b, j) =>
        i === j ||
        a.dia !== b.dia ||
        minutosDeHora(a.hasta) <= minutosDeHora(b.desde) ||
        minutosDeHora(b.hasta) <= minutosDeHora(a.desde),
    ),
  );

export const PARAMETROS_CONFIGURACION = {
  agenda_horario_centro: {
    grupo: 'Agenda',
    etiqueta: 'Horario de atención de la sede',
    ayuda:
      'Los turnos en la sede y los virtuales solo se agendan dentro de estas franjas (RN-04). Un día sin franjas queda cerrado.',
    esquema: z
      .array(franjaHorariaSchema)
      .max(28)
      .refine(sinSuperponer, 'Dos franjas del mismo día se superponen'),
  },
  agenda_intervalo_minutos: {
    grupo: 'Agenda',
    etiqueta: 'Intervalo de los horarios libres (minutos)',
    ayuda: 'Cada cuántos minutos se ofrecen horarios al agendar un turno.',
    esquema: z
      .number()
      .int()
      .refine((n) => [5, 10, 15, 20, 30, 60].includes(n), 'Elegí 5, 10, 15, 20, 30 o 60 minutos'),
  },
  admision_consentimientos_requeridos: {
    grupo: 'Admisiones',
    etiqueta: 'Consentimientos requeridos para el ingreso',
    ayuda:
      'Tipos de consentimiento que tienen que estar vigentes para completar el ingreso (RN-12).',
    esquema: z
      .array(z.string().trim().min(2, 'Mínimo 2 caracteres').max(100))
      .min(1, 'Tiene que haber al menos un consentimiento requerido')
      .max(20)
      .refine(
        (tipos) => new Set(tipos.map((t) => t.toUpperCase())).size === tipos.length,
        'Hay tipos repetidos',
      ),
  },
  acceso_emergencia_minutos: {
    grupo: 'Historial clínico',
    etiqueta: 'Duración del acceso de emergencia (minutos)',
    ayuda: 'Cuánto dura la lectura de emergencia de un paciente fuera del caseload (RF-07).',
    esquema: z.number().int().min(15, 'Mínimo 15 minutos').max(1440, 'Máximo 24 horas'),
  },
  alertas_notificar: {
    grupo: 'Alertas',
    etiqueta: 'Notificar las alertas nuevas en la app',
    ayuda:
      'Si está activo, cuando se abre una alerta de asistencia se avisa en la app a los profesionales del paciente y a sus Líderes. La alerta se ve siempre en la ficha del paciente y en Alertas (D-046 #2).',
    esquema: z.boolean(),
  },
  dai_documento_aviso_dias: {
    grupo: 'DAI',
    etiqueta: 'Aviso de vencimiento de la documentación de un DAI (días antes)',
    ayuda:
      'Con cuánta anticipación se avisa en la app que vence un título, seguro o certificado de un DAI (RN-D16).',
    esquema: z.number().int().min(1, 'Mínimo 1 día').max(180, 'Máximo 180 días'),
  },
  dai_bloquear_doc_vencida: {
    grupo: 'DAI',
    etiqueta: 'Impedir asignar un DAI con documentación vencida',
    ayuda:
      'Si está activo, un DAI con algún documento vencido no recibe asignaciones nuevas (RN-D16). Si no, solo se advierte.',
    esquema: z.boolean(),
  },
  dai_plazo_registro_horas: {
    grupo: 'DAI',
    etiqueta: 'Plazo para registrar un acompañamiento (horas)',
    ayuda:
      'Horas desde el fin de la jornada en que el DAI (o su suplente) puede registrarla. Después, solo la corrigen el Líder o el Administrador (RN-D09).',
    esquema: z.number().int().min(1, 'Mínimo 1 hora').max(720, 'Máximo 30 días'),
  },
  dai_sin_conexion_vencimiento_horas: {
    grupo: 'DAI',
    etiqueta: 'Horas que el celular guarda un registro hecho sin señal',
    ayuda:
      'Sin señal, el celular guarda cifrados solo la llegada, la salida y el "realizado" de la jornada. Si no se envían en este plazo, se descartan y el servidor los rechaza (RNF-D02, RNF-D03).',
    esquema: z.number().int().min(1, 'Mínimo 1 hora').max(48, 'Máximo 48 horas'),
  },
  dai_horizonte_semanas: {
    grupo: 'DAI',
    etiqueta: 'Semanas de acompañamientos que se generan por adelantado',
    ayuda:
      'El cronograma genera las jornadas hasta esta cantidad de semanas adelante; la tarea diaria va extendiendo el horizonte (RF-D31).',
    esquema: z.number().int().min(1, 'Mínimo 1 semana').max(12, 'Máximo 12 semanas'),
  },
} as const;

export type ClaveConfiguracion = keyof typeof PARAMETROS_CONFIGURACION;
export const CLAVES_CONFIGURACION = Object.keys(PARAMETROS_CONFIGURACION) as ClaveConfiguracion[];
export const esClaveConfiguracion = (clave: string): clave is ClaveConfiguracion =>
  clave in PARAMETROS_CONFIGURACION;

export interface ParametroConfiguracion {
  clave: ClaveConfiguracion;
  grupo: string;
  etiqueta: string;
  ayuda: string;
  valor: unknown;
  actualizadoEn: string;
  actualizadoPor: string | null;
}

export const editarParametroSchema = z.object({ valor: z.unknown() });

/** Tipos de turno (P4, A7). La evaluación de admisión es del sistema y no se crea otra. */
export interface TipoTurno {
  id: string;
  codigo: string;
  nombre: string;
  grupal: boolean;
  esEvaluacion: boolean;
  duracionMinutos: number;
  cupoMaximo: number | null;
  activo: boolean;
  esSistema: boolean;
}

const nombreTipoSchema = z.string().trim().min(2, 'Mínimo 2 caracteres').max(80);
const duracionSchema = z.number().int().min(10, 'Mínimo 10 minutos').max(480, 'Máximo 8 horas');
const cupoSchema = z.number().int().min(2, 'Mínimo 2 participantes').max(100);

export const crearTipoTurnoSchema = z
  .object({
    nombre: nombreTipoSchema,
    grupal: z.boolean().default(false),
    duracionMinutos: duracionSchema,
    cupoMaximo: cupoSchema.nullish(),
  })
  .refine((t) => t.grupal === (t.cupoMaximo != null), {
    message: 'Los tipos grupales llevan cupo; los individuales, no',
    path: ['cupoMaximo'],
  });
export type CrearTipoTurnoInput = z.infer<typeof crearTipoTurnoSchema>;

export const editarTipoTurnoSchema = z.object({
  nombre: nombreTipoSchema.optional(),
  duracionMinutos: duracionSchema.optional(),
  cupoMaximo: cupoSchema.optional(),
  activo: z.boolean().optional(),
});
export type EditarTipoTurnoInput = z.infer<typeof editarTipoTurnoSchema>;
