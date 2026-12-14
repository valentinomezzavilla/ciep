import { z } from 'zod';
import {
  fechaSchema,
  MENSAJE_DOCUMENTO,
  documentoCompleto,
  opcional,
  personaShape,
  type PersonaDatos,
} from './personas';

export const TIPOS_PROFESIONAL = ['CENTRO', 'DAI', 'AMBOS'] as const;
export type TipoProfesional = (typeof TIPOS_PROFESIONAL)[number];
export const ESTADOS_PROFESIONAL = ['ACTIVO', 'INACTIVO'] as const;
export type EstadoProfesional = (typeof ESTADOS_PROFESIONAL)[number];

export const ETIQUETA_TIPO_PROFESIONAL: Record<TipoProfesional, string> = {
  CENTRO: 'Centro',
  DAI: 'DAI',
  AMBOS: 'Centro y DAI',
};

const profesionalShape = {
  ...personaShape,
  matricula: opcional(z.string().trim().max(40, 'Máximo 40 caracteres')),
  tipo: z.enum(TIPOS_PROFESIONAL),
  especialidadIds: z.array(z.uuid()).max(20).default([]),
  /** Usuario del sistema que se vincula a la ficha (habilita el alcance "propio"). */
  usuarioId: opcional(z.uuid()),
};

export const crearProfesionalSchema = z
  .object(profesionalShape)
  .refine((v) => documentoCompleto(v), { message: MENSAJE_DOCUMENTO, path: ['documentoNumero'] });
export type CrearProfesionalInput = z.infer<typeof crearProfesionalSchema>;

export const actualizarProfesionalSchema = z
  .object({ ...profesionalShape, especialidadIds: z.array(z.uuid()).max(20) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar')
  .refine((v) => documentoCompleto(v, true), {
    message: MENSAJE_DOCUMENTO,
    path: ['documentoNumero'],
  });
export type ActualizarProfesionalInput = z.infer<typeof actualizarProfesionalSchema>;

/** Lo único que un profesional puede editar de su propia ficha (matriz: "E sus datos de contacto"). */
export const CAMPOS_DE_CONTACTO = ['email', 'telefono', 'domicilio'] as const;

export const listarProfesionalesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  especialidadId: z.uuid().optional(),
  tipo: z.enum(TIPOS_PROFESIONAL).optional(),
  estado: z.enum(ESTADOS_PROFESIONAL).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
});

export const crearEspecialidadSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(80, 'Máximo 80 caracteres'),
});
export const actualizarEspecialidadSchema = z
  .object({ nombre: crearEspecialidadSchema.shape.nombre, activo: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');

const horaSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (HH:MM)');
export const minutosDeHora = (hora: string) =>
  Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
export const horaDeMinutos = (minutos: number) =>
  `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

export const franjaSchema = z
  .object({
    diaSemana: z.number().int().min(1).max(7),
    desde: horaSchema,
    /** "24:00" no existe: el fin del día es 23:59. */
    hasta: horaSchema,
  })
  .refine((f) => f.desde < f.hasta, {
    message: 'La hora de fin debe ser posterior a la de inicio',
    path: ['hasta'],
  });
export type FranjaInput = z.infer<typeof franjaSchema>;

/** RF-11: reemplaza toda la disponibilidad semanal. Las franjas de un mismo día no se superponen. */
export const reemplazarDisponibilidadSchema = z
  .object({ franjas: z.array(franjaSchema).max(70) })
  .refine(
    ({ franjas }) =>
      franjas.every((a, i) =>
        franjas.every(
          (b, j) =>
            i >= j || a.diaSemana !== b.diaSemana || a.hasta <= b.desde || b.hasta <= a.desde,
        ),
      ),
    { message: 'Hay franjas superpuestas en un mismo día', path: ['franjas'] },
  );

export const TIPOS_LICENCIA = ['LICENCIA', 'VACACIONES', 'EXCEPCION'] as const;
export type TipoLicencia = (typeof TIPOS_LICENCIA)[number];
export const ETIQUETA_TIPO_LICENCIA: Record<TipoLicencia, string> = {
  LICENCIA: 'Licencia',
  VACACIONES: 'Vacaciones',
  EXCEPCION: 'Excepción',
};

export const crearLicenciaSchema = z
  .object({
    tipo: z.enum(TIPOS_LICENCIA),
    desde: fechaSchema,
    hasta: fechaSchema,
    motivo: opcional(z.string().trim().max(300, 'Máximo 300 caracteres')),
  })
  .refine((l) => l.hasta >= l.desde, {
    message: 'La fecha de fin no puede ser anterior a la de inicio',
    path: ['hasta'],
  });
export type CrearLicenciaInput = z.infer<typeof crearLicenciaSchema>;

/** Respuestas. Con permiso de "datos básicos" solo llegan los campos sin `?` marcado como completo. */
export interface ProfesionalListado {
  id: string;
  nombre: string;
  apellido: string;
  tipo: TipoProfesional;
  estado: EstadoProfesional;
  especialidades: { id: string; nombre: string }[];
  /** Solo con permiso completo sobre profesionales. */
  matricula?: string | null;
  email?: string | null;
  telefono?: string | null;
  usuarioId?: string | null;
}

export interface ProfesionalDetalle extends ProfesionalListado {
  completo: boolean;
  /** Qué puede editar quien consulta (D-045): toda la ficha, solo su contacto o nada. */
  edicion?: 'TOTAL' | 'CONTACTO' | null;
  /** Puede registrar o anular licencias: edición total o, por la jerarquía del equipo, RF-62. */
  licencias?: boolean;
  datos?: PersonaDatos;
  usuario?: { id: string; correo: string } | null;
}

export interface Especialidad {
  id: string;
  nombre: string;
  activo: boolean;
}

export interface FranjaDisponibilidad {
  id: string;
  diaSemana: number;
  desde: string;
  hasta: string;
}

export interface LicenciaListada {
  id: string;
  tipo: TipoLicencia;
  desde: string;
  hasta: string;
  motivo: string | null;
  anulada: boolean;
}

export const NOMBRES_DIA = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
] as const;
