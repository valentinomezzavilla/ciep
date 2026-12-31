import { z } from 'zod';
import { horaSchema } from './configuracion';

/** Etapa 5 · Agenda y turnos (RF-40 a RF-49). */

export const TIPOS_LUGAR = ['SEDE', 'EXTERNO'] as const;
export type TipoLugar = (typeof TIPOS_LUGAR)[number];
export const ETIQUETA_TIPO_LUGAR: Record<TipoLugar, string> = {
  SEDE: 'Sede',
  EXTERNO: 'Lugar externo',
};

export const TIPOS_CONSULTORIO = ['CONSULTORIO', 'SALA'] as const;
export type TipoConsultorio = (typeof TIPOS_CONSULTORIO)[number];
export const ETIQUETA_TIPO_CONSULTORIO: Record<TipoConsultorio, string> = {
  CONSULTORIO: 'Consultorio',
  SALA: 'Sala',
};

export interface Consultorio {
  id: string;
  lugarId: string;
  nombre: string;
  tipo: TipoConsultorio;
  capacidad: number;
  observaciones: string | null;
  activo: boolean;
}

export interface Lugar {
  id: string;
  nombre: string;
  tipo: TipoLugar;
  direccion: string | null;
  activo: boolean;
  consultorios: Consultorio[];
}

const nombreSchema = z.string().trim().min(2, 'Mínimo 2 caracteres').max(80);

export const crearLugarSchema = z.object({
  nombre: nombreSchema,
  tipo: z.enum(TIPOS_LUGAR),
  direccion: z.string().trim().max(200).nullish(),
});
export const editarLugarSchema = z.object({
  nombre: nombreSchema.optional(),
  direccion: z.string().trim().max(200).nullish(),
  activo: z.boolean().optional(),
});

export const crearConsultorioSchema = z.object({
  lugarId: z.uuid('Lugar inválido'),
  nombre: z.string().trim().min(1, 'Ingresá un nombre').max(80),
  tipo: z.enum(TIPOS_CONSULTORIO).default('CONSULTORIO'),
  capacidad: z.number().int().min(1).max(100).default(1),
  observaciones: z.string().trim().max(300).nullish(),
});
export const editarConsultorioSchema = z.object({
  nombre: z.string().trim().min(1).max(80).optional(),
  tipo: z.enum(TIPOS_CONSULTORIO).optional(),
  capacidad: z.number().int().min(1).max(100).optional(),
  observaciones: z.string().trim().max(300).nullish(),
});

export const MODALIDADES = ['PRESENCIAL', 'VIRTUAL'] as const;
export type Modalidad = (typeof MODALIDADES)[number];
export const ETIQUETA_MODALIDAD: Record<Modalidad, string> = {
  PRESENCIAL: 'Presencial',
  VIRTUAL: 'Virtual',
};

/** Sección 12.2: ciclo de vida del turno. Cancelado y reprogramado liberan el horario. */
export const ESTADOS_TURNO = [
  'PROGRAMADO',
  'EN_ESPERA',
  'EN_ATENCION',
  'FINALIZADO',
  'AUSENTE',
  'CANCELADO',
  'REPROGRAMADO',
] as const;
export type EstadoTurno = (typeof ESTADOS_TURNO)[number];
export const ETIQUETA_ESTADO_TURNO: Record<EstadoTurno, string> = {
  PROGRAMADO: 'Programado',
  EN_ESPERA: 'En espera',
  EN_ATENCION: 'En atención',
  FINALIZADO: 'Finalizado',
  AUSENTE: 'Ausente',
  CANCELADO: 'Cancelado',
  REPROGRAMADO: 'Reprogramado',
};
export const ESTADOS_TURNO_ACTIVOS: readonly EstadoTurno[] = [
  'PROGRAMADO',
  'EN_ESPERA',
  'EN_ATENCION',
  'FINALIZADO',
  'AUSENTE',
];

/** RN-09: resultado de asistencia por paciente. La cancelación del centro no cuenta como falta. */
export const RESULTADOS_ASISTENCIA = [
  'PRESENTE',
  'AUSENTE_CON_AVISO',
  'AUSENTE_SIN_AVISO',
  'CANCELADO_CENTRO',
] as const;
export type ResultadoAsistencia = (typeof RESULTADOS_ASISTENCIA)[number];
export const ETIQUETA_ASISTENCIA: Record<ResultadoAsistencia, string> = {
  PRESENTE: 'Presente',
  AUSENTE_CON_AVISO: 'Ausente con aviso',
  AUSENTE_SIN_AVISO: 'Ausente sin aviso',
  CANCELADO_CENTRO: 'Cancelado por el centro',
};

export const ORIGENES_CANCELACION = ['CENTRO', 'PACIENTE'] as const;
export type OrigenCancelacion = (typeof ORIGENES_CANCELACION)[number];

/** RN-06: una ocurrencia o esta y las siguientes de la serie. */
export const ALCANCES_SERIE = ['ESTE', 'SIGUIENTES'] as const;
export type AlcanceSerie = (typeof ALCANCES_SERIE)[number];

const fechaSchema = z.iso.date('Fecha inválida');
const motivoSchema = z
  .string()
  .trim()
  .min(3, 'Indicá el motivo (mínimo 3 caracteres)')
  .max(500, 'Máximo 500 caracteres');
/** RF-46 / D-046: enlace de la videollamada (Google Meet u otro, siempre https). */
export const enlaceSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^https:\/\/\S+$/, 'El enlace tiene que empezar con https://');

export const MAXIMO_DIAS_SERIE = 366;

export const crearTurnoSchema = z
  .object({
    tipoTurnoId: z.uuid('Elegí el tipo de turno'),
    profesionalId: z.uuid('Elegí el profesional'),
    especialidadId: z.uuid().nullish(),
    pacienteIds: z
      .array(z.uuid())
      .min(1, 'Elegí al menos un paciente')
      .max(100)
      .refine((ids) => new Set(ids).size === ids.length, 'Hay pacientes repetidos'),
    /** Cobertura elegida por paciente (A6). Si el paciente tiene una sola vigente, se toma esa. */
    coberturas: z.record(z.uuid(), z.uuid()).optional(),
    modalidad: z.enum(MODALIDADES),
    consultorioId: z.uuid().nullish(),
    enlace: enlaceSchema.nullish(),
    fecha: fechaSchema,
    hora: horaSchema,
    duracionMinutos: z.number().int().min(10).max(480).optional(),
    observaciones: z.string().trim().max(300).nullish(),
    /** A7: admisión a la que corresponde una evaluación. */
    admisionId: z.uuid().nullish(),
    recurrencia: z
      .object({
        frecuenciaSemanas: z.number().int().min(1).max(4),
        /** La serie termina en una fecha o al completar una cantidad de sesiones (la primera incluida). */
        hasta: fechaSchema.optional(),
        cantidad: z
          .number('Indicá la cantidad de sesiones')
          .int('Indicá un número entero')
          .min(2, 'Una serie tiene al menos 2 sesiones')
          .max(53, 'Una serie puede durar hasta un año')
          .optional(),
      })
      .refine((r) => (r.hasta === undefined) !== (r.cantidad === undefined), {
        message: 'Indicá hasta qué fecha se repite o cuántas sesiones son',
        path: ['hasta'],
      })
      .nullish(),
    /** Si hay ocurrencias de la serie con conflicto, crear el resto igual. */
    omitirConflictos: z.boolean().default(false),
  })
  .refine((t) => (t.modalidad === 'PRESENCIAL') === !!t.consultorioId, {
    message: 'Los turnos presenciales llevan consultorio; los virtuales, no',
    path: ['consultorioId'],
  })
  .refine((t) => !t.recurrencia?.hasta || t.recurrencia.hasta > t.fecha, {
    message: 'La serie tiene que terminar después del primer turno',
    path: ['recurrencia', 'hasta'],
  });
export type CrearTurnoInput = z.infer<typeof crearTurnoSchema>;

/** Cambios que no mueven el horario (RN-06: una ocurrencia o la serie). */
export const editarTurnoSchema = z
  .object({
    alcance: z.enum(ALCANCES_SERIE).default('ESTE'),
    modalidad: z.enum(MODALIDADES).optional(),
    consultorioId: z.uuid().nullish(),
    enlace: enlaceSchema.nullish(),
    observaciones: z.string().trim().max(300).nullish(),
  })
  .refine(
    (t) => t.modalidad === undefined || (t.modalidad === 'PRESENCIAL') === !!t.consultorioId,
    {
      message: 'Los turnos presenciales llevan consultorio; los virtuales, no',
      path: ['consultorioId'],
    },
  );
export type EditarTurnoInput = z.infer<typeof editarTurnoSchema>;

/** RN-05: reprogramar crea un turno nuevo y conserva el original. */
export const reprogramarTurnoSchema = z
  .object({
    alcance: z.enum(ALCANCES_SERIE).default('ESTE'),
    fecha: fechaSchema,
    hora: horaSchema,
    duracionMinutos: z.number().int().min(10).max(480).optional(),
    profesionalId: z.uuid().optional(),
    modalidad: z.enum(MODALIDADES).optional(),
    consultorioId: z.uuid().nullish(),
    enlace: enlaceSchema.nullish(),
    motivo: motivoSchema,
  })
  .refine(
    (t) => t.modalidad === undefined || (t.modalidad === 'PRESENCIAL') === !!t.consultorioId,
    {
      message: 'Los turnos presenciales llevan consultorio; los virtuales, no',
      path: ['consultorioId'],
    },
  );
export type ReprogramarTurnoInput = z.infer<typeof reprogramarTurnoSchema>;

export const cancelarTurnoSchema = z.object({
  alcance: z.enum(ALCANCES_SERIE).default('ESTE'),
  origen: z.enum(ORIGENES_CANCELACION),
  motivo: motivoSchema,
});
export type CancelarTurnoInput = z.infer<typeof cancelarTurnoSchema>;

export const llegadaSchema = z.object({ pacienteId: z.uuid().optional() });

export const finalizarTurnoSchema = z.object({
  /** A6: quién atendió, si no fue el profesional del turno. */
  profesionalAtendioId: z.uuid().optional(),
  asistencias: z
    .array(
      z.object({
        pacienteId: z.uuid(),
        resultado: z.enum(['PRESENTE', 'AUSENTE_CON_AVISO', 'AUSENTE_SIN_AVISO']),
      }),
    )
    .max(100)
    .optional(),
});
export type FinalizarTurnoInput = z.infer<typeof finalizarTurnoSchema>;

export const ausenteSchema = z.object({ conAviso: z.boolean() });

export const agregarParticipanteSchema = z.object({
  pacienteId: z.uuid(),
  coberturaId: z.uuid().nullish(),
});
export const quitarParticipanteSchema = z.object({ motivo: motivoSchema });

export const listarTurnosQuerySchema = z
  .object({
    desde: fechaSchema,
    hasta: fechaSchema,
    profesionalId: z.uuid().optional(),
    consultorioId: z.uuid().optional(),
    pacienteId: z.uuid().optional(),
    incluirCancelados: z
      .enum(['0', '1'])
      .optional()
      .transform((v) => v === '1'),
  })
  .refine((q) => q.desde <= q.hasta, {
    message: 'La fecha "desde" no puede ser posterior a "hasta"',
    path: ['desde'],
  });

export const horariosLibresQuerySchema = z.object({
  profesionalId: z.uuid(),
  fecha: fechaSchema,
  duracionMinutos: z.coerce.number().int().min(10).max(480),
  modalidad: z.enum(MODALIDADES),
  consultorioId: z.uuid().optional(),
  pacienteIds: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(',') : []))
    .pipe(z.array(z.uuid()).max(100)),
  /** Turno que se reprograma: no cuenta como ocupado. */
  excluirTurnoId: z.uuid().optional(),
});

export interface ParticipanteTurno {
  pacienteId: string;
  nombre: string;
  apellido: string;
  activo: boolean;
  llegadaEn: string | null;
  asistencia: ResultadoAsistencia | null;
  /** Nombre del financiador elegido o copiado al registrar la asistencia (A6). */
  cobertura: string | null;
}

export interface TurnoListado {
  id: string;
  fecha: string;
  hora: string;
  horaFin: string;
  inicio: string;
  fin: string;
  estado: EstadoTurno;
  modalidad: Modalidad;
  tipo: { id: string; nombre: string; grupal: boolean; esEvaluacion: boolean };
  profesional: { id: string; nombre: string; apellido: string };
  consultorio: { id: string; nombre: string; lugar: string } | null;
  participantes: ParticipanteTurno[];
  serieId: string | null;
}

export interface TurnoDetalle extends TurnoListado {
  especialidad: { id: string; nombre: string } | null;
  enlace: string | null;
  observaciones: string | null;
  admisionId: string | null;
  motivoCambio: string | null;
  origenCancelacion: OrigenCancelacion | null;
  cambioEn: string | null;
  reprogramadoDesde: string | null;
  reprogramadoA: string | null;
  iniciadoEn: string | null;
  finalizadoEn: string | null;
  profesionalAtendio: { id: string; nombre: string; apellido: string } | null;
  serie: { frecuenciaSemanas: number; fechaFin: string } | null;
  /** RF-49: un turno finalizado habilita la evolutiva (Etapa 6). */
  habilitaEvolutiva: boolean;
}

export interface ConflictoAgenda {
  fecha: string;
  hora: string;
  motivo: string;
}

export interface HorarioLibre {
  hora: string;
  consultorios: { id: string; nombre: string; lugar: string }[];
}

export interface ResultadoCrearTurno {
  ids: string[];
  omitidos: ConflictoAgenda[];
}

export interface ParametrosAgenda {
  horarioCentro: { dia: number; desde: string; hasta: string }[];
  intervaloMinutos: number;
  tiposTurno: {
    id: string;
    nombre: string;
    grupal: boolean;
    esEvaluacion: boolean;
    duracionMinutos: number;
    cupoMaximo: number | null;
  }[];
  lugares: Lugar[];
}
