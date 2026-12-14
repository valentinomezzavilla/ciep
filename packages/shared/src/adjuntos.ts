import { z } from 'zod';

/**
 * "Adjuntar otros" (D-043): adjuntos del paciente, con nota de texto, archivo o ambos.
 * La categoría define quién los ve: ADMINISTRATIVO y CONSENTIMIENTO con el permiso `adjuntos`;
 * CLINICO con `historial_clinico` y lectura auditada (RN-17). CONSENTIMIENTO además registra
 * firmante, tipo y vigencia, que el ingreso exige (RF-26, RN-11, RN-12).
 */
export const CATEGORIAS_ADJUNTO = ['ADMINISTRATIVO', 'CLINICO', 'CONSENTIMIENTO'] as const;
export type CategoriaAdjunto = (typeof CATEGORIAS_ADJUNTO)[number];
export const ETIQUETA_CATEGORIA_ADJUNTO: Record<CategoriaAdjunto, string> = {
  ADMINISTRATIVO: 'Administrativo',
  CLINICO: 'Clínico',
  CONSENTIMIENTO: 'Consentimiento',
};
/** Recurso de permisos que gobierna cada categoría. */
export const RECURSO_DE_CATEGORIA: Record<CategoriaAdjunto, 'adjuntos' | 'historial_clinico'> = {
  ADMINISTRATIVO: 'adjuntos',
  CLINICO: 'historial_clinico',
  CONSENTIMIENTO: 'adjuntos',
};

export const TAMANO_MAXIMO_ADJUNTO = 20 * 1024 * 1024;
const LARGO_MAXIMO_BASE64 = Math.ceil(TAMANO_MAXIMO_ADJUNTO / 3) * 4;

/**
 * Tipos admitidos por extensión. El servidor además comprueba la firma del contenido y guarda el
 * tipo que detecta, no el que declara el navegador. Siempre se descargan; nunca se muestran inline.
 */
export const TIPOS_ADJUNTO: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  txt: 'text/plain',
  csv: 'text/csv',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wav: 'audio/wav',
};
export const ACEPTA_ADJUNTO = Object.keys(TIPOS_ADJUNTO)
  .map((e) => `.${e}`)
  .join(',');
export const extensionDe = (nombre: string) => nombre.split('.').pop()?.toLowerCase() ?? '';

const nombreArchivoSchema = z
  .string()
  .trim()
  .min(1)
  .max(150, 'El nombre del archivo es demasiado largo')
  .refine((n) => !/[\\/\p{Cc}]/u.test(n), 'Nombre de archivo inválido')
  .refine((n) => extensionDe(n) in TIPOS_ADJUNTO, 'Ese tipo de archivo no está admitido');

export const archivoAdjuntoSchema = z.object({
  nombre: nombreArchivoSchema,
  contenido: z
    .string()
    .max(LARGO_MAXIMO_BASE64, 'El archivo supera los 20 MB')
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Archivo inválido'),
});

const textoOpcional = z
  .string()
  .trim()
  .max(10000, 'Máximo 10.000 caracteres')
  .optional()
  .transform((t) => (t ? t : undefined));

const comunes = {
  titulo: z.string().trim().min(2, 'Mínimo 2 caracteres').max(150, 'Máximo 150 caracteres'),
  texto: textoOpcional,
  archivo: archivoAdjuntoSchema.optional(),
};

export const datosConsentimientoSchema = z
  .object({
    tipo: z.string().trim().min(2).max(100),
    firmanteId: z.uuid('Elegí quién firma'),
    desde: z.iso.date('Fecha inválida'),
    hasta: z.iso.date('Fecha inválida').optional(),
  })
  .refine((d) => !d.hasta || d.hasta >= d.desde, {
    message: 'La vigencia termina antes de empezar',
    path: ['hasta'],
  });

export const crearAdjuntoSchema = z
  .discriminatedUnion('categoria', [
    z.object({ categoria: z.literal('ADMINISTRATIVO'), ...comunes }),
    z.object({
      categoria: z.literal('CLINICO'),
      ...comunes,
      /** RF-32: el adjunto clínico puede pertenecer a una entrada del historial (de su autor). */
      entradaId: z.uuid().optional(),
    }),
    z.object({
      categoria: z.literal('CONSENTIMIENTO'),
      ...comunes,
      archivo: archivoAdjuntoSchema,
      consentimiento: datosConsentimientoSchema,
    }),
  ])
  .refine((d) => d.texto !== undefined || d.archivo !== undefined, {
    message: 'Escribí una nota o adjuntá un archivo',
    path: ['texto'],
  });
export type CrearAdjuntoInput = z.input<typeof crearAdjuntoSchema>;

export interface ConsentimientoDeAdjunto {
  id: string;
  tipo: string;
  firmante: string;
  desde: string;
  hasta: string | null;
  revocado: boolean;
  vigente: boolean;
}

export interface AdjuntoListado {
  id: string;
  categoria: CategoriaAdjunto;
  titulo: string;
  texto: string | null;
  archivo: { nombre: string; mime: string; tamano: number } | null;
  registradoEn: string;
  registradoPor: string;
  archivado: boolean;
  motivoArchivo: string | null;
  consentimiento: ConsentimientoDeAdjunto | null;
  /** Entrada del historial a la que pertenece (solo clínicos). */
  entradaId: string | null;
}

export interface FirmanteConsentimiento {
  id: string;
  nombre: string;
  apellido: string;
}
