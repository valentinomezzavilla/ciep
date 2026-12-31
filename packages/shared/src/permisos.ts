import { z } from 'zod';
import { ACCIONES, type Accion } from './acceso';

/** Alcance de un permiso: todos los registros o solo los propios (sus pacientes, su equipo, sus turnos). */
export const ALCANCES = ['todos', 'propio'] as const;
export type Alcance = (typeof ALCANCES)[number];

export interface RecursoDelCatalogo {
  recurso: string;
  etiqueta: string;
  acciones: readonly Accion[];
  /** Contenido clínico: se muestra aparte en la matriz y sus cambios se auditan con detalle (A1, RN-16, RN-17). */
  clinico?: boolean;
  /** Portal donde rige (para agrupar la matriz en Roles). Sin valor: portal CENTRO. */
  portal?: 'DAI';
}

/**
 * Catálogo recurso/acción (sección 11 de fase-1-centro.md). Las filas de `permiso` en la base lo
 * replican (hay un test que verifica que coinciden). Los módulos nuevos agregan sus recursos acá y en una migración.
 */
export const CATALOGO_PERMISOS: readonly RecursoDelCatalogo[] = [
  {
    recurso: 'usuarios',
    etiqueta: 'Usuarios y roles',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  { recurso: 'auditoria', etiqueta: 'Auditoría', acciones: ['ver'] },
  {
    recurso: 'reglas_alerta',
    etiqueta: 'Reglas de alerta (configuración)',
    acciones: ['ver', 'crear', 'editar'],
  },
  {
    recurso: 'profesionales',
    etiqueta: 'Profesionales (fichas)',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  {
    recurso: 'profesionales_datos_basicos',
    etiqueta: 'Profesionales (solo datos básicos)',
    acciones: ['ver'],
  },
  {
    recurso: 'pacientes',
    etiqueta: 'Pacientes (datos administrativos)',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  {
    recurso: 'admisiones',
    etiqueta: 'Admisiones y lista de espera',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  {
    recurso: 'adjuntos',
    etiqueta: 'Adjuntos del paciente (administrativos y consentimientos)',
    acciones: ['ver', 'crear', 'editar'],
  },
  {
    recurso: 'historial_clinico',
    etiqueta: 'Historial clínico (evolutivas, informes, adjuntos clínicos)',
    acciones: ['ver', 'crear', 'editar'],
    clinico: true,
  },
  {
    recurso: 'plan_terapeutico',
    etiqueta: 'Plan terapéutico',
    acciones: ['ver', 'crear', 'editar'],
    clinico: true,
  },
  {
    recurso: 'agenda',
    etiqueta: 'Agenda y turnos',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  {
    recurso: 'asistencia',
    etiqueta: 'Check-in y asistencia',
    acciones: ['ver', 'crear', 'editar'],
  },
  {
    recurso: 'alertas',
    etiqueta: 'Alertas de asistencia (gestión)',
    acciones: ['ver', 'crear', 'editar'],
  },
  {
    recurso: 'consultorios',
    etiqueta: 'Consultorios y salas',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  {
    recurso: 'equipos',
    etiqueta: 'Equipos y organigrama',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  {
    recurso: 'mensajes',
    etiqueta: 'Mensajes y avisos (archivar: avisos de otros)',
    acciones: ['ver', 'crear', 'archivar'],
  },
  {
    recurso: 'financiadores',
    etiqueta: 'Financiadores y coberturas (catálogo)',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
  },
  { recurso: 'reportes', etiqueta: 'Reportes', acciones: ['ver'] },
  {
    recurso: 'configuracion',
    etiqueta: 'Configuración (horarios, tipos de turno y parámetros)',
    acciones: ['ver', 'editar'],
  },
  // ---- Fase 2 · portal DAI (docs/fase-2-plan.md §5.1). Rigen solo en las rutas del portal DAI,
  // salvo `instituciones`, que también usa la ficha del paciente del Centro.
  {
    recurso: 'instituciones',
    etiqueta: 'Instituciones, contactos y requisitos',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_directorio',
    etiqueta: 'Directorio DAI (fichas, disponibilidad y zonas)',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_domicilio',
    etiqueta: 'Domicilio exacto del DAI',
    acciones: ['ver'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_documentacion',
    etiqueta: 'Documentación del DAI',
    acciones: ['ver', 'crear', 'archivar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_solicitudes',
    etiqueta: 'Solicitudes de acompañamiento',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_asignaciones',
    etiqueta: 'Asignaciones (reemplazar = editar, cerrar = archivar)',
    acciones: ['ver', 'crear', 'editar', 'archivar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_cronograma',
    etiqueta: 'Cronograma y agenda DAI',
    acciones: ['ver', 'crear', 'editar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_acompanamientos',
    etiqueta: 'Acompañamientos (crear = registrar; editar = suplente o corrección)',
    acciones: ['ver', 'crear', 'editar'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_pacientes',
    etiqueta: 'Datos mínimos del paciente acompañado',
    acciones: ['ver'],
    portal: 'DAI',
  },
  {
    recurso: 'dai_plan',
    etiqueta: 'Plan de acompañamiento',
    acciones: ['ver', 'crear', 'editar'],
    clinico: true,
    portal: 'DAI',
  },
  {
    recurso: 'dai_informes',
    etiqueta: 'Informes de seguimiento',
    acciones: ['ver', 'crear', 'editar'],
    clinico: true,
    portal: 'DAI',
  },
  {
    recurso: 'dai_informes_revision',
    etiqueta: 'Revisión de informes (aprobar o devolver)',
    acciones: ['editar'],
    clinico: true,
    portal: 'DAI',
  },
  {
    recurso: 'dai_informes_envio',
    etiqueta: 'Envío de informes a institución y familia',
    acciones: ['ver', 'crear'],
    clinico: true,
    portal: 'DAI',
  },
  {
    recurso: 'dai_comunicaciones',
    etiqueta: 'Comunicaciones con institución y familia',
    acciones: ['ver', 'crear', 'archivar'],
    clinico: true,
    portal: 'DAI',
  },
  { recurso: 'dai_reportes', etiqueta: 'Reportes DAI', acciones: ['ver'], portal: 'DAI' },
  {
    recurso: 'dai_mapa',
    etiqueta: 'Mapa de DAI e instituciones (editar = marcar un punto a mano)',
    acciones: ['ver', 'editar'],
    portal: 'DAI',
  },
];

export const RECURSOS_CLINICOS = CATALOGO_PERMISOS.filter((r) => r.clinico).map((r) => r.recurso);

export const permisoValido = (recurso: string, accion: string): boolean =>
  CATALOGO_PERMISOS.some(
    (r) => r.recurso === recurso && (r.acciones as readonly string[]).includes(accion),
  );

export interface PermisoAsignado {
  recurso: string;
  accion: Accion;
  alcance: Alcance;
}

export interface RolDetalle {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  requiere2fa: boolean;
  esSistema: boolean;
  activo: boolean;
  cantidadUsuarios: number;
  permisos: PermisoAsignado[];
}

const permisoAsignadoSchema = z
  .object({
    recurso: z.string().min(1).max(60),
    accion: z.enum(ACCIONES),
    alcance: z.enum(ALCANCES),
  })
  .refine((p) => permisoValido(p.recurso, p.accion), 'Ese recurso no admite esa acción');

const permisosSinRepetirSchema = z
  .array(permisoAsignadoSchema)
  .max(200)
  .refine(
    (permisos) => new Set(permisos.map((p) => `${p.recurso}.${p.accion}`)).size === permisos.length,
    'Hay permisos repetidos',
  );

const nombreRolSchema = z
  .string()
  .trim()
  .min(2, 'Mínimo 2 caracteres')
  .max(60, 'Máximo 60 caracteres');
const descripcionRolSchema = z.string().trim().max(300, 'Máximo 300 caracteres').nullish();

export const crearRolSchema = z.object({
  nombre: nombreRolSchema,
  descripcion: descripcionRolSchema,
  requiere2fa: z.boolean().default(false),
  permisos: permisosSinRepetirSchema,
});
export type CrearRolInput = z.infer<typeof crearRolSchema>;

export const actualizarRolSchema = z.object({
  nombre: nombreRolSchema,
  descripcion: descripcionRolSchema,
  requiere2fa: z.boolean(),
  permisos: permisosSinRepetirSchema,
});
export type ActualizarRolInput = z.infer<typeof actualizarRolSchema>;

/** Segundo factor (A10). */
export type SegundoFactorPendiente = 'ENROLAR' | 'VERIFICAR';

export const codigo2faSchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(6, 'Ingresá el código')
    .max(20, 'El código es demasiado largo')
    .regex(/^[A-Za-z0-9 -]+$/, 'El código solo lleva letras, números y guiones'),
});

export interface Enrolamiento2fa {
  /** Secreto en base32, para cargarlo a mano en la app de autenticación. */
  secreto: string;
  /** URI otpauth:// para generar el QR. */
  uri: string;
}

export interface ConfirmacionEnrolamiento2fa {
  /** Se muestran una sola vez. En la base solo queda su hash. */
  codigosRespaldo: string[];
}

/** Auditoría (RF-08). */
export const CATEGORIAS_AUDITORIA = [
  'ACCESO',
  'CAMBIO',
  'LECTURA_CLINICA',
  'EXPORTACION',
  'EMERGENCIA',
  'SEGURIDAD',
] as const;
export type CategoriaAuditoria = (typeof CATEGORIAS_AUDITORIA)[number];

export const RESULTADOS_AUDITORIA = ['OK', 'FALLIDO', 'DENEGADO'] as const;
export type ResultadoAuditoria = (typeof RESULTADOS_AUDITORIA)[number];

/** Acciones auditadas, con su categoría y la etiqueta que se muestra. */
export const ACCIONES_AUDITORIA = {
  ADMISION_CREADA: { categoria: 'CAMBIO', etiqueta: 'Admisión creada' },
  ADMISION_ESTADO: { categoria: 'CAMBIO', etiqueta: 'Estado de admisión cambiado' },
  ADMISION_CONSULTADA: { categoria: 'ACCESO', etiqueta: 'Admisión consultada' },
  ASIGNACION_CREADA: { categoria: 'CAMBIO', etiqueta: 'Profesional asignado' },
  ASIGNACION_FINALIZADA: { categoria: 'CAMBIO', etiqueta: 'Asignación finalizada' },
  CONSENTIMIENTO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Consentimiento registrado' },
  CONSENTIMIENTO_REVOCADO: { categoria: 'CAMBIO', etiqueta: 'Consentimiento revocado' },
  CONSENTIMIENTO_CONSULTADO: { categoria: 'ACCESO', etiqueta: 'Consentimiento consultado' },
  ADJUNTO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Adjunto del paciente cargado' },
  ADJUNTO_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Adjunto del paciente archivado' },
  ADJUNTOS_CONSULTADOS: { categoria: 'ACCESO', etiqueta: 'Adjuntos del paciente consultados' },
  ADJUNTO_DESCARGADO: { categoria: 'ACCESO', etiqueta: 'Archivo adjunto descargado' },
  PLAN_INICIAL_CREADO: { categoria: 'CAMBIO', etiqueta: 'Plan inicial registrado' },
  LOGIN_OK: { categoria: 'ACCESO', etiqueta: 'Ingreso al sistema' },
  LOGIN_FALLIDO: { categoria: 'ACCESO', etiqueta: 'Intento de ingreso fallido' },
  LOGOUT: { categoria: 'ACCESO', etiqueta: 'Cierre de sesión' },
  SESION_CERRADA: { categoria: 'ACCESO', etiqueta: 'Sesión cerrada de forma remota' },
  PASSWORD_RECUPERACION_SOLICITADA: {
    categoria: 'ACCESO',
    etiqueta: 'Recuperación de contraseña solicitada',
  },
  PASSWORD_DEFINIDA: { categoria: 'ACCESO', etiqueta: 'Contraseña definida' },
  AUDITORIA_CONSULTADA: { categoria: 'ACCESO', etiqueta: 'Consulta de la auditoría' },
  SEGUNDO_FACTOR_ENROLADO: { categoria: 'SEGURIDAD', etiqueta: 'Segundo factor activado' },
  SEGUNDO_FACTOR_OK: { categoria: 'SEGURIDAD', etiqueta: 'Segundo factor verificado' },
  SEGUNDO_FACTOR_FALLIDO: { categoria: 'SEGURIDAD', etiqueta: 'Segundo factor fallido' },
  SEGUNDO_FACTOR_CODIGO_RESPALDO: { categoria: 'SEGURIDAD', etiqueta: 'Código de respaldo usado' },
  SEGUNDO_FACTOR_REINICIADO: { categoria: 'SEGURIDAD', etiqueta: 'Segundo factor reiniciado' },
  PERMISO_DENEGADO: { categoria: 'SEGURIDAD', etiqueta: 'Acceso denegado por permisos' },
  USUARIO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Usuario creado' },
  USUARIO_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Usuario editado' },
  USUARIO_ACCESOS_CAMBIADOS: { categoria: 'CAMBIO', etiqueta: 'Accesos de usuario cambiados' },
  USUARIO_DESACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Usuario desactivado' },
  USUARIO_ACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Usuario reactivado' },
  USUARIO_INVITACION_REENVIADA: { categoria: 'CAMBIO', etiqueta: 'Invitación reenviada' },
  USUARIO_SESIONES_CERRADAS: { categoria: 'CAMBIO', etiqueta: 'Sesiones de un usuario cerradas' },
  ROL_CREADO: { categoria: 'CAMBIO', etiqueta: 'Rol creado' },
  ROL_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Rol y permisos editados' },
  ROL_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Rol archivado' },
  ROL_REACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Rol reactivado' },
  PROFESIONAL_CREADO: { categoria: 'CAMBIO', etiqueta: 'Profesional creado' },
  PROFESIONAL_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Profesional editado' },
  PROFESIONAL_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Profesional archivado' },
  PROFESIONAL_REACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Profesional reactivado' },
  PROFESIONAL_DISPONIBILIDAD_CAMBIADA: {
    categoria: 'CAMBIO',
    etiqueta: 'Disponibilidad de profesional cambiada',
  },
  LICENCIA_REGISTRADA: { categoria: 'CAMBIO', etiqueta: 'Licencia registrada' },
  LICENCIA_ANULADA: { categoria: 'CAMBIO', etiqueta: 'Licencia anulada' },
  ESPECIALIDAD_CREADA: { categoria: 'CAMBIO', etiqueta: 'Especialidad creada' },
  ESPECIALIDAD_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Especialidad editada' },
  FINANCIADOR_CREADO: { categoria: 'CAMBIO', etiqueta: 'Financiador creado' },
  FINANCIADOR_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Financiador editado' },
  FINANCIADOR_DESACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Financiador desactivado' },
  FINANCIADOR_REACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Financiador reactivado' },
  PACIENTE_CREADO: { categoria: 'CAMBIO', etiqueta: 'Paciente creado' },
  PACIENTE_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Paciente editado' },
  PACIENTE_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Paciente archivado' },
  PACIENTE_REACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Paciente reactivado' },
  PACIENTE_FICHA_CONSULTADA: { categoria: 'ACCESO', etiqueta: 'Ficha de paciente consultada' },
  VINCULO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Vínculo con el paciente creado' },
  VINCULO_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Vínculo con el paciente editado' },
  VINCULO_FINALIZADO: { categoria: 'CAMBIO', etiqueta: 'Vínculo con el paciente finalizado' },
  COBERTURA_CREADA: { categoria: 'CAMBIO', etiqueta: 'Cobertura creada' },
  COBERTURA_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Cobertura editada' },
  COBERTURA_FINALIZADA: { categoria: 'CAMBIO', etiqueta: 'Cobertura finalizada' },
  LUGAR_CREADO: { categoria: 'CAMBIO', etiqueta: 'Lugar creado' },
  LUGAR_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Lugar editado' },
  CONSULTORIO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Consultorio creado' },
  CONSULTORIO_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Consultorio editado' },
  CONSULTORIO_DESACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Consultorio desactivado' },
  CONSULTORIO_REACTIVADO: { categoria: 'CAMBIO', etiqueta: 'Consultorio reactivado' },
  CONFIGURACION_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Parámetro de configuración editado' },
  TIPO_TURNO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Tipo de turno creado' },
  TIPO_TURNO_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Tipo de turno editado' },
  TURNO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Turno agendado' },
  TURNO_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Turno editado' },
  TURNO_REPROGRAMADO: { categoria: 'CAMBIO', etiqueta: 'Turno reprogramado' },
  TURNO_CANCELADO: { categoria: 'CAMBIO', etiqueta: 'Turno cancelado' },
  TURNO_PARTICIPANTE_AGREGADO: { categoria: 'CAMBIO', etiqueta: 'Paciente agregado a un turno' },
  TURNO_PARTICIPANTE_QUITADO: { categoria: 'CAMBIO', etiqueta: 'Paciente quitado de un turno' },
  TURNO_LLEGADA: { categoria: 'CAMBIO', etiqueta: 'Llegada registrada (check-in)' },
  TURNO_INICIADO: { categoria: 'CAMBIO', etiqueta: 'Atención iniciada' },
  TURNO_FINALIZADO: { categoria: 'CAMBIO', etiqueta: 'Turno finalizado' },
  TURNO_AUSENTE: { categoria: 'CAMBIO', etiqueta: 'Ausencia registrada' },
  LECTURA_CLINICA: { categoria: 'LECTURA_CLINICA', etiqueta: 'Lectura de contenido clínico' },
  ACCESO_EMERGENCIA: { categoria: 'EMERGENCIA', etiqueta: 'Acceso de emergencia a un paciente' },
  EXPORTACION: { categoria: 'EXPORTACION', etiqueta: 'Exportación de datos' },
  ENTRADA_CLINICA_CREADA: { categoria: 'CAMBIO', etiqueta: 'Entrada del historial clínico creada' },
  ENTRADA_CLINICA_EDITADA: {
    categoria: 'CAMBIO',
    etiqueta: 'Entrada del historial clínico editada',
  },
  ENTRADA_CLINICA_ARCHIVADA: {
    categoria: 'CAMBIO',
    etiqueta: 'Entrada del historial clínico archivada',
  },
  PLAN_TERAPEUTICO_GUARDADO: { categoria: 'CAMBIO', etiqueta: 'Plan terapéutico guardado' },
  EMERGENCIA_BUSQUEDA: {
    categoria: 'EMERGENCIA',
    etiqueta: 'Búsqueda de pacientes para acceso de emergencia',
  },
  ALERTA_ABIERTA: { categoria: 'CAMBIO', etiqueta: 'Alerta de asistencia abierta' },
  ALERTA_CERRADA: { categoria: 'CAMBIO', etiqueta: 'Alerta de asistencia cerrada' },
  ALERTA_GESTION: { categoria: 'CAMBIO', etiqueta: 'Gestión de una alerta registrada' },
  ALERTA_CONSULTADA: { categoria: 'ACCESO', etiqueta: 'Alerta y sus gestiones consultadas' },
  REGLA_ALERTA_CREADA: { categoria: 'CAMBIO', etiqueta: 'Regla de alerta creada' },
  REGLA_ALERTA_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Regla de alerta editada' },
  // Etapa 8 (RF-60 a RF-65).
  EQUIPO_CREADO: { categoria: 'CAMBIO', etiqueta: 'Equipo creado' },
  EQUIPO_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Equipo editado' },
  EQUIPO_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Equipo archivado' },
  PACIENTE_REASIGNADO: { categoria: 'CAMBIO', etiqueta: 'Paciente reasignado dentro del equipo' },
  MENSAJE_ENVIADO: { categoria: 'CAMBIO', etiqueta: 'Mensaje enviado' },
  AVISO_PUBLICADO: { categoria: 'CAMBIO', etiqueta: 'Aviso publicado' },
  AVISO_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Aviso archivado' },
  // Fase 2 · D1 (RF-D01 a RF-D14).
  ZONA_CREADA: { categoria: 'CAMBIO', etiqueta: 'Zona creada' },
  ZONA_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Zona editada' },
  INSTITUCION_CREADA: { categoria: 'CAMBIO', etiqueta: 'Institución creada' },
  INSTITUCION_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Institución editada' },
  INSTITUCION_ARCHIVADA: { categoria: 'CAMBIO', etiqueta: 'Institución archivada' },
  INSTITUCION_REACTIVADA: { categoria: 'CAMBIO', etiqueta: 'Institución reactivada' },
  CONTACTO_INSTITUCION_CREADO: { categoria: 'CAMBIO', etiqueta: 'Contacto de institución creado' },
  CONTACTO_INSTITUCION_EDITADO: {
    categoria: 'CAMBIO',
    etiqueta: 'Contacto de institución editado',
  },
  CONTACTO_INSTITUCION_ARCHIVADO: {
    categoria: 'CAMBIO',
    etiqueta: 'Contacto de institución archivado',
  },
  REQUISITO_INSTITUCION_CREADO: {
    categoria: 'CAMBIO',
    etiqueta: 'Requisito de institución creado',
  },
  REQUISITO_INSTITUCION_ARCHIVADO: {
    categoria: 'CAMBIO',
    etiqueta: 'Requisito de institución archivado',
  },
  DAI_CREADO: { categoria: 'CAMBIO', etiqueta: 'DAI dado de alta' },
  DAI_PERFIL_CREADO: { categoria: 'CAMBIO', etiqueta: 'Perfil DAI agregado a un profesional' },
  DAI_EDITADO: { categoria: 'CAMBIO', etiqueta: 'Ficha DAI editada' },
  DAI_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'DAI archivado' },
  DAI_REACTIVADO: { categoria: 'CAMBIO', etiqueta: 'DAI reactivado' },
  DAI_DOMICILIO_CONSULTADO: { categoria: 'ACCESO', etiqueta: 'Domicilio de un DAI consultado' },
  MAPA_DAI_CONSULTADO: { categoria: 'ACCESO', etiqueta: 'Mapa con domicilios de DAI consultado' },
  MAPA_DIRECCIONES_BUSCADAS: {
    categoria: 'CAMBIO',
    etiqueta: 'Direcciones buscadas para el mapa',
  },
  MAPA_PUNTO_MARCADO: { categoria: 'CAMBIO', etiqueta: 'Punto del mapa marcado a mano' },
  DOCUMENTO_DAI_CREADO: { categoria: 'CAMBIO', etiqueta: 'Documento de un DAI cargado' },
  DOCUMENTO_DAI_ARCHIVADO: { categoria: 'CAMBIO', etiqueta: 'Documento de un DAI archivado' },
  DOCUMENTO_DAI_DESCARGADO: { categoria: 'ACCESO', etiqueta: 'Documento de un DAI descargado' },
  SOLICITUD_DAI_CREADA: { categoria: 'CAMBIO', etiqueta: 'Solicitud de acompañamiento registrada' },
  SOLICITUD_DAI_EDITADA: { categoria: 'CAMBIO', etiqueta: 'Solicitud de acompañamiento editada' },
  SOLICITUD_DAI_CANCELADA: {
    categoria: 'CAMBIO',
    etiqueta: 'Solicitud de acompañamiento cancelada',
  },
  ASIGNACION_DAI_CREADA: { categoria: 'CAMBIO', etiqueta: 'DAI asignado' },
  ASIGNACION_DAI_REEMPLAZADA: {
    categoria: 'CAMBIO',
    etiqueta: 'DAI reemplazado en una asignación',
  },
  ASIGNACION_DAI_CERRADA: { categoria: 'CAMBIO', etiqueta: 'Asignación DAI cerrada' },
  CRONOGRAMA_DAI_CAMBIADO: {
    categoria: 'CAMBIO',
    etiqueta: 'Cronograma de una asignación cambiado',
  },
  ACOMPANAMIENTO_LLEGADA: { categoria: 'CAMBIO', etiqueta: 'Llegada del DAI registrada' },
  ACOMPANAMIENTO_SALIDA: { categoria: 'CAMBIO', etiqueta: 'Salida del DAI registrada' },
  ACOMPANAMIENTO_REGISTRADO: { categoria: 'CAMBIO', etiqueta: 'Acompañamiento registrado' },
  ACOMPANAMIENTO_CORREGIDO: { categoria: 'CAMBIO', etiqueta: 'Acompañamiento corregido' },
  ACOMPANAMIENTO_SUPLENTE: {
    categoria: 'CAMBIO',
    etiqueta: 'Suplente asignado a un acompañamiento',
  },
  ACOMPANAMIENTO_SUPLENTE_QUITADO: {
    categoria: 'CAMBIO',
    etiqueta: 'Suplente quitado de un acompañamiento',
  },
  NOVEDAD_ACOMPANAMIENTO_CREADA: { categoria: 'CAMBIO', etiqueta: 'Novedad de un acompañamiento' },
} as const satisfies Record<string, { categoria: CategoriaAuditoria; etiqueta: string }>;
export type AccionAuditoria = keyof typeof ACCIONES_AUDITORIA;

export const consultarAuditoriaQuerySchema = z
  .object({
    usuarioId: z.uuid('Usuario inválido').optional(),
    pacienteId: z.uuid('Paciente inválido').optional(),
    accion: z
      .string()
      .refine((a) => a in ACCIONES_AUDITORIA, 'Acción desconocida')
      .optional(),
    categoria: z.enum(CATEGORIAS_AUDITORIA).optional(),
    resultado: z.enum(RESULTADOS_AUDITORIA).optional(),
    /** Día (AAAA-MM-DD) en hora de Córdoba, inclusive. */
    desde: z.iso.date('Fecha inválida').optional(),
    hasta: z.iso.date('Fecha inválida').optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    porPagina: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => !q.desde || !q.hasta || q.desde <= q.hasta, {
    message: 'La fecha "desde" no puede ser posterior a "hasta"',
    path: ['desde'],
  });
export type ConsultarAuditoriaQuery = z.infer<typeof consultarAuditoriaQuerySchema>;

export interface EventoAuditoriaListado {
  id: string;
  ocurrioEn: string;
  usuario: { id: string; nombre: string; apellido: string; correo: string } | null;
  accion: string;
  categoria: CategoriaAuditoria;
  resultado: ResultadoAuditoria;
  portal: string | null;
  recurso: string | null;
  recursoId: string | null;
  pacienteId: string | null;
  ip: string | null;
  detalle: Record<string, unknown>;
}
