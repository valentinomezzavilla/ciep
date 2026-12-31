import { z } from 'zod';

/** Códigos de portal (A9: la tabla admite códigos nuevos; estos son los conocidos). */
export const PORTALES = {
  CENTRO: 'CENTRO',
  DAI: 'DAI',
  ADMIN: 'ADMIN',
  FAMILIAS: 'FAMILIAS',
} as const;

export const ESTADOS_USUARIO = ['PENDIENTE', 'ACTIVO', 'INACTIVO'] as const;
export type EstadoUsuario = (typeof ESTADOS_USUARIO)[number];

export const ACCIONES = ['ver', 'crear', 'editar', 'archivar'] as const;
export type Accion = (typeof ACCIONES)[number];

/** Recursos con permisos usados en el código (el catálogo completo está en `permisos.ts`). */
export const RECURSOS = {
  USUARIOS: 'usuarios',
  AUDITORIA: 'auditoria',
  HISTORIAL_CLINICO: 'historial_clinico',
  PLAN_TERAPEUTICO: 'plan_terapeutico',
  PROFESIONALES: 'profesionales',
  PROFESIONALES_DATOS_BASICOS: 'profesionales_datos_basicos',
  PACIENTES: 'pacientes',
  FINANCIADORES: 'financiadores',
  ADJUNTOS: 'adjuntos',
  ADMISIONES: 'admisiones',
  AGENDA: 'agenda',
  ASISTENCIA: 'asistencia',
  CONSULTORIOS: 'consultorios',
  CONFIGURACION: 'configuracion',
  ALERTAS: 'alertas',
  REGLAS_ALERTA: 'reglas_alerta',
  EQUIPOS: 'equipos',
  MENSAJES: 'mensajes',
  REPORTES: 'reportes',
  // Fase 2 · portal DAI (docs/fase-2-plan.md §5)
  INSTITUCIONES: 'instituciones',
  DAI_DIRECTORIO: 'dai_directorio',
  DAI_DOMICILIO: 'dai_domicilio',
  DAI_DOCUMENTACION: 'dai_documentacion',
  DAI_SOLICITUDES: 'dai_solicitudes',
  DAI_ASIGNACIONES: 'dai_asignaciones',
  DAI_CRONOGRAMA: 'dai_cronograma',
  DAI_ACOMPANAMIENTOS: 'dai_acompanamientos',
  DAI_PACIENTES: 'dai_pacientes',
  DAI_PLAN: 'dai_plan',
  DAI_INFORMES: 'dai_informes',
  DAI_INFORMES_REVISION: 'dai_informes_revision',
  DAI_INFORMES_ENVIO: 'dai_informes_envio',
  DAI_COMUNICACIONES: 'dai_comunicaciones',
  DAI_REPORTES: 'dai_reportes',
  DAI_MAPA: 'dai_mapa',
} as const;

export const LARGO_MIN_PASSWORD = 12;

export const correoSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'El correo es demasiado largo')
  .pipe(z.email('Ingresá un correo válido'));

export const passwordSchema = z
  .string()
  .min(LARGO_MIN_PASSWORD, `La contraseña debe tener al menos ${LARGO_MIN_PASSWORD} caracteres`)
  .max(128, 'La contraseña es demasiado larga')
  .refine((valor) => valor.trim().length > 0, 'La contraseña no puede estar vacía');

const nombreSchema = z.string().trim().min(1, 'Obligatorio').max(100, 'Máximo 100 caracteres');

export const loginSchema = z.object({
  correo: correoSchema,
  password: z.string().min(1, 'Ingresá tu contraseña').max(128),
});

export const recuperarSchema = z.object({ correo: correoSchema });

export const restablecerSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export const accesoInputSchema = z.object({
  portal: z.string().regex(/^[A-Z_]{2,30}$/, 'Código de portal inválido'),
  rolId: z.uuid('Rol inválido'),
});
export type AccesoInput = z.infer<typeof accesoInputSchema>;

const accesosSinRepetirSchema = z
  .array(accesoInputSchema)
  .max(10)
  .refine(
    (accesos) => new Set(accesos.map((a) => a.portal)).size === accesos.length,
    'Un usuario solo puede tener un rol por portal',
  );

export const crearUsuarioSchema = z.object({
  correo: correoSchema,
  nombre: nombreSchema,
  apellido: nombreSchema,
  accesos: accesosSinRepetirSchema.default([]),
});
export type CrearUsuarioInput = z.infer<typeof crearUsuarioSchema>;

export const actualizarUsuarioSchema = z
  .object({
    correo: correoSchema.optional(),
    nombre: nombreSchema.optional(),
    apellido: nombreSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');
export type ActualizarUsuarioInput = z.infer<typeof actualizarUsuarioSchema>;

export const reemplazarAccesosSchema = z.object({ accesos: accesosSinRepetirSchema });

export const listarUsuariosQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  estado: z.enum(ESTADOS_USUARIO).optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(20),
});

/** Respuestas de la API (contratos compartidos con el frontend). */
export interface PortalDelUsuario {
  codigo: string;
  nombre: string;
  disponible: boolean;
  rol: { id: string; codigo: string; nombre: string };
  /** Permisos del rol en este portal, como "recurso.accion". Solo para ocultar opciones: el servidor decide. */
  permisos: string[];
  /** Alcance de cada permiso ("recurso.accion" → todos o propio). */
  alcances: Record<string, 'todos' | 'propio'>;
}

export interface SesionActual {
  usuario: { id: string; correo: string; nombre: string; apellido: string };
  /** Vacío mientras el segundo factor está pendiente: no se revelan los portales hasta completarlo. */
  portales: PortalDelUsuario[];
  csrfToken: string;
  /** A10: si no es null, la sesión solo puede completar el segundo factor. */
  segundoFactor: 'ENROLAR' | 'VERIFICAR' | null;
}

export interface UsuarioListado {
  id: string;
  correo: string;
  nombre: string;
  apellido: string;
  estado: EstadoUsuario;
  ultimoIngreso: string | null;
  /** Tiene el segundo factor activado (A10). */
  segundoFactorActivo: boolean;
  accesos: { portal: string; rolId: string; rol: string }[];
}

export interface Pagina<T> {
  items: T[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface RolCatalogo {
  id: string;
  codigo: string;
  nombre: string;
}

export interface PortalCatalogo {
  codigo: string;
  nombre: string;
  disponible: boolean;
}

export interface SesionListada {
  id: string;
  creadaEn: string;
  ultimaActividadEn: string;
  ip: string | null;
  userAgent: string | null;
  esActual: boolean;
}

export interface ErrorApi {
  error: {
    code: string;
    message: string;
    campos?: Record<string, string>;
    extra?: Record<string, unknown>;
  };
}
