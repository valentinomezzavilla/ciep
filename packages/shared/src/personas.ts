import { z } from 'zod';
import { correoSchema } from './acceso';

export const TIPOS_DOCUMENTO = ['DNI', 'LC', 'LE', 'CI', 'PASAPORTE', 'OTRO'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

/** "30.123.456" → "30123456". El documento se guarda sin puntos, guiones ni espacios. */
export const normalizarDocumento = (numero: string) => numero.replace(/[\s.-]/g, '').toUpperCase();

/** Los formularios mandan "" para un campo vacío: se trata como no informado. */
export const opcional = <T extends z.ZodType>(esquema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), esquema.nullish());

export const fechaSchema = z.iso.date('Ingresá una fecha válida');

/** Tolera un día de diferencia horaria; la fecha exacta en Córdoba la valida el servidor. */
const manana = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
export const fechaNacimientoSchema = fechaSchema
  .refine((f) => f >= '1900-01-01', 'La fecha de nacimiento no es válida')
  .refine((f) => f <= manana(), 'La fecha de nacimiento no puede ser futura');

const nombreSchema = z.string().trim().min(1, 'Obligatorio').max(100, 'Máximo 100 caracteres');

/** Datos de una persona (paciente, profesional o responsable). */
export const personaShape = {
  nombre: nombreSchema,
  apellido: nombreSchema,
  documentoTipo: opcional(z.enum(TIPOS_DOCUMENTO)),
  documentoNumero: opcional(
    z
      .string()
      .trim()
      .transform(normalizarDocumento)
      .pipe(z.string().min(3, 'Mínimo 3 caracteres').max(20, 'Máximo 20 caracteres')),
  ),
  fechaNacimiento: opcional(fechaNacimientoSchema),
  email: opcional(correoSchema),
  telefono: opcional(z.string().trim().max(40, 'Máximo 40 caracteres')),
  domicilio: opcional(z.string().trim().max(200, 'Máximo 200 caracteres')),
};

type CamposDocumento = { documentoTipo?: unknown; documentoNumero?: unknown };

/** El tipo y el número de documento van juntos o ninguno. En una edición solo se controla si se informó alguno. */
export const documentoCompleto = (v: CamposDocumento, esEdicion = false) => {
  const hayTipo = v.documentoTipo != null;
  const hayNumero = v.documentoNumero != null;
  if (esEdicion && v.documentoTipo === undefined && v.documentoNumero === undefined) return true;
  return hayTipo === hayNumero;
};
export const MENSAJE_DOCUMENTO = 'Indicá el tipo y el número de documento, o ninguno de los dos';

export const personaCrearSchema = z
  .object(personaShape)
  .refine((v) => documentoCompleto(v), { message: MENSAJE_DOCUMENTO, path: ['documentoNumero'] });
export type PersonaCrearInput = z.infer<typeof personaCrearSchema>;

/** Datos mínimos de una persona para búsquedas y avisos de duplicado (sin contacto ni domicilio). */
export interface PersonaResumen {
  id: string;
  nombre: string;
  apellido: string;
  documentoTipo: TipoDocumento | null;
  documentoNumero: string | null;
}

export interface PersonaDatos extends PersonaResumen {
  fechaNacimiento: string | null;
  email: string | null;
  telefono: string | null;
  domicilio: string | null;
}

export const buscarPersonasQuerySchema = z.object({
  q: z.string().trim().min(3, 'Escribí al menos 3 caracteres').max(100),
});
