import { z } from 'zod';
import { fechaSchema, opcional } from './personas';

export const TIPOS_FINANCIADOR = [
  'OBRA_SOCIAL',
  'PREPAGA',
  'PROGRAMA_ESTATAL',
  'PARTICULAR',
] as const;
export type TipoFinanciador = (typeof TIPOS_FINANCIADOR)[number];
export const ETIQUETA_TIPO_FINANCIADOR: Record<TipoFinanciador, string> = {
  OBRA_SOCIAL: 'Obra social',
  PREPAGA: 'Prepaga',
  PROGRAMA_ESTATAL: 'Programa estatal',
  PARTICULAR: 'Particular',
};

const financiadorShape = {
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  tipo: z.enum(TIPOS_FINANCIADOR),
  cuit: opcional(
    z
      .string()
      .trim()
      .transform((c) => c.replace(/[\s-]/g, ''))
      .pipe(z.string().regex(/^\d{11}$/, 'El CUIT tiene 11 dígitos')),
  ),
};
export const crearFinanciadorSchema = z.object(financiadorShape);
export type CrearFinanciadorInput = z.infer<typeof crearFinanciadorSchema>;
export const actualizarFinanciadorSchema = z
  .object(financiadorShape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar');
export type ActualizarFinanciadorInput = z.infer<typeof actualizarFinanciadorSchema>;

export interface FinanciadorDetalle {
  id: string;
  nombre: string;
  tipo: TipoFinanciador;
  cuit: string | null;
  activo: boolean;
  esSistema: boolean;
}

/** Cobertura del paciente (A5), con vigencia. */
const coberturaShape = {
  financiadorId: z.uuid('Elegí un financiador'),
  plan: opcional(z.string().trim().max(100, 'Máximo 100 caracteres')),
  numeroAfiliado: opcional(z.string().trim().max(40, 'Máximo 40 caracteres')),
  vigenteDesde: fechaSchema,
  vigenteHasta: opcional(fechaSchema),
};
const ordenVigencia = (c: { vigenteDesde?: string; vigenteHasta?: string | null }) =>
  !c.vigenteDesde || !c.vigenteHasta || c.vigenteHasta >= c.vigenteDesde;
const MENSAJE_VIGENCIA = {
  message: 'El fin de la vigencia no puede ser anterior al inicio',
  path: ['vigenteHasta'],
};

export const crearCoberturaSchema = z
  .object(coberturaShape)
  .refine(ordenVigencia, MENSAJE_VIGENCIA);
export type CrearCoberturaInput = z.infer<typeof crearCoberturaSchema>;
export const actualizarCoberturaSchema = z
  .object(coberturaShape)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'No hay cambios para guardar')
  .refine(ordenVigencia, MENSAJE_VIGENCIA);
export type ActualizarCoberturaInput = z.infer<typeof actualizarCoberturaSchema>;
export const finalizarSchema = z.object({ hasta: opcional(fechaSchema) });

export interface CoberturaListada {
  id: string;
  financiador: { id: string; nombre: string; tipo: TipoFinanciador };
  plan: string | null;
  numeroAfiliado: string | null;
  vigenteDesde: string;
  vigenteHasta: string | null;
  /** Vigente hoy (hora de Córdoba). */
  vigente: boolean;
}
