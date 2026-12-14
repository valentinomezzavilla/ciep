import { z } from 'zod';

/** Etapa 8 · Equipos, jerarquía, organigrama y comunicación (RF-60 a RF-66, RN-19, RN-20). */

export const TIPOS_EQUIPO = ['ESPECIALIDAD', 'CASO', 'AREA'] as const;
export type TipoEquipo = (typeof TIPOS_EQUIPO)[number];
export const ETIQUETA_TIPO_EQUIPO: Record<TipoEquipo, string> = {
  ESPECIALIDAD: 'Por especialidad',
  CASO: 'Por caso',
  AREA: 'Por área',
};

/**
 * RF-62: acciones de un superior sobre los integrantes que le reportan (directa o indirectamente),
 * configurables por equipo. Valores iniciales de la sección 11 de fase-1-centro.md. RN-20: nunca
 * superan los permisos del rol del superior (se exige además el permiso del rol, con cualquier alcance).
 */
export const ACCIONES_JERARQUIA = [
  'VER_AGENDA',
  'REASIGNAR_PACIENTES',
  'APROBAR_LICENCIA',
  'VER_EVOLUTIVAS',
  'EDITAR_EVOLUTIVAS',
] as const;
export type AccionJerarquia = (typeof ACCIONES_JERARQUIA)[number];

export const ACCION_JERARQUIA: Record<
  AccionJerarquia,
  { etiqueta: string; porDefecto: boolean; requiere: string }
> = {
  VER_AGENDA: {
    etiqueta: 'Ver su agenda',
    porDefecto: true,
    requiere: 'Agenda y turnos: ver',
  },
  REASIGNAR_PACIENTES: {
    etiqueta: 'Reasignar sus pacientes a otro integrante',
    porDefecto: true,
    requiere: 'Admisiones: editar',
  },
  APROBAR_LICENCIA: {
    etiqueta: 'Registrar su licencia o reemplazo',
    porDefecto: true,
    requiere: 'Profesionales: editar',
  },
  VER_EVOLUTIVAS: {
    etiqueta: 'Ver sus evolutivas',
    porDefecto: true,
    requiere: 'Historial clínico: ver',
  },
  EDITAR_EVOLUTIVAS: {
    etiqueta: 'Escribir en el historial de sus pacientes',
    porDefecto: false,
    requiere: 'Historial clínico: crear o editar',
  },
};

export interface IntegranteEquipo {
  profesionalId: string;
  usuarioId: string | null;
  nombre: string;
  apellido: string;
  especialidades: string[];
  cargo: string | null;
  superiorId: string | null;
  esLider: boolean;
  desde: string;
  activo: boolean;
}

export interface EquipoResumen {
  id: string;
  nombre: string;
  tipo: TipoEquipo;
  descripcion: string | null;
  estado: 'ACTIVO' | 'ARCHIVADO';
  lider: string | null;
  cantidadIntegrantes: number;
  soyIntegrante: boolean;
}

export interface EquipoDetalle extends EquipoResumen {
  integrantes: IntegranteEquipo[];
  acciones: { accion: AccionJerarquia; permitida: boolean; porDefecto: boolean }[];
  creadoEn: string;
  puede: {
    /** Nombre, tipo, integrantes y líder (alcance "todos"). */
    editarTodo: boolean;
    /** Cargos, "reporta a" y acciones (también el Líder de este equipo). */
    editarJerarquia: boolean;
    archivar: boolean;
    reasignar: boolean;
  };
}

const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

export const integranteInputSchema = z.object({
  profesionalId: z.uuid(),
  cargo: textoOpcional(60).refine((v) => v === null || v.length >= 2, 'Mínimo 2 caracteres'),
  superiorId: z.uuid().nullable().optional().default(null),
});
export type IntegranteInput = z.infer<typeof integranteInputSchema>;

/**
 * RN-19: un superior por integrante (un solo campo) y sin ciclos. Devuelve el primer problema o null.
 * La base lo vuelve a controlar con un trigger.
 */
export function problemaDeJerarquia(
  integrantes: { profesionalId: string; superiorId: string | null }[],
  liderId: string | null,
): string | null {
  const ids = new Set(integrantes.map((i) => i.profesionalId));
  if (ids.size !== integrantes.length) return 'Un profesional figura dos veces';
  if (liderId && !ids.has(liderId)) return 'El Líder tiene que ser integrante del equipo';
  const superior = new Map(integrantes.map((i) => [i.profesionalId, i.superiorId]));
  for (const i of integrantes) {
    if (!i.superiorId) continue;
    if (i.superiorId === i.profesionalId) return 'Nadie puede reportarse a sí mismo';
    if (!ids.has(i.superiorId)) return 'El superior tiene que ser integrante del equipo';
    if (i.profesionalId === liderId) return 'El Líder no reporta a otro integrante del equipo';
  }
  for (const i of integrantes) {
    const vistos = new Set<string>([i.profesionalId]);
    let actual = superior.get(i.profesionalId) ?? null;
    while (actual) {
      if (vistos.has(actual)) return 'La jerarquía no puede tener ciclos';
      vistos.add(actual);
      actual = superior.get(actual) ?? null;
    }
  }
  return null;
}

const accionesSchema = z
  .partialRecord(z.enum(ACCIONES_JERARQUIA), z.boolean())
  .optional()
  .default({});

const baseEquipo = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
  tipo: z.enum(TIPOS_EQUIPO).default('AREA'),
  descripcion: textoOpcional(300),
  liderId: z.uuid().nullable().optional().default(null),
  integrantes: z.array(integranteInputSchema).min(1, 'Sumá al menos un integrante').max(60),
  acciones: accionesSchema,
});
const jerarquiaValida = (e: z.infer<typeof baseEquipo>, ctx: z.RefinementCtx) => {
  const problema = problemaDeJerarquia(e.integrantes, e.liderId);
  if (problema) ctx.addIssue({ code: 'custom', message: problema, path: ['integrantes'] });
};
export const crearEquipoSchema = baseEquipo.superRefine(jerarquiaValida);
export const editarEquipoSchema = baseEquipo.superRefine(jerarquiaValida);
export type CrearEquipoInput = z.infer<typeof crearEquipoSchema>;

export const reasignarPacienteSchema = z
  .object({
    pacienteId: z.uuid(),
    deProfesionalId: z.uuid(),
    aProfesionalId: z.uuid(),
  })
  .refine((d) => d.deProfesionalId !== d.aProfesionalId, {
    message: 'Elegí otro integrante',
    path: ['aProfesionalId'],
  });

/** Pacientes de los integrantes que el usuario supervisa (RF-62), con datos mínimos. */
export interface PacienteSupervisado {
  pacienteId: string;
  nombre: string;
  apellido: string;
  profesionalId: string;
  profesional: string;
  equipoId: string;
  verHistorial: boolean;
  reasignar: boolean;
}

// ---- organigrama (RF-63, D-046 #4)

export interface NodoOrganigrama {
  id: string;
  nombre: string;
  detalle: string | null;
  esLider: boolean;
  hijos: NodoOrganigrama[];
}

/**
 * Arma el árbol de un equipo: el Líder arriba; cada integrante cuelga de su superior y, si no tiene,
 * del Líder (o queda arriba si el equipo no tiene Líder).
 */
export function arbolDeEquipo(
  integrantes: {
    profesionalId: string;
    nombre: string;
    apellido: string;
    cargo: string | null;
    superiorId: string | null;
    esLider: boolean;
  }[],
): NodoOrganigrama[] {
  const lider = integrantes.find((i) => i.esLider)?.profesionalId ?? null;
  const ids = new Set(integrantes.map((i) => i.profesionalId));
  const nodos = new Map<string, NodoOrganigrama>(
    integrantes.map((i) => [
      i.profesionalId,
      {
        id: i.profesionalId,
        nombre: `${i.nombre} ${i.apellido}`,
        detalle: i.cargo,
        esLider: i.esLider,
        hijos: [],
      },
    ]),
  );
  const raices: NodoOrganigrama[] = [];
  const ordenados = [...integrantes].sort((a, b) =>
    `${a.apellido} ${a.nombre}`.localeCompare(`${b.apellido} ${b.nombre}`, 'es'),
  );
  for (const i of ordenados) {
    const padre =
      i.superiorId && ids.has(i.superiorId)
        ? i.superiorId
        : i.profesionalId !== lider
          ? lider
          : null;
    if (padre) nodos.get(padre)!.hijos.push(nodos.get(i.profesionalId)!);
    else raices.push(nodos.get(i.profesionalId)!);
  }
  return raices;
}

export interface PersonaOrganigrama {
  usuarioId: string;
  nombre: string;
}

/** Organigrama del centro: sigue el orden de los roles (D-046 #4); Recepción va aparte. */
export interface OrganigramaCentro {
  niveles: { rol: string; personas: PersonaOrganigrama[] }[];
  equipos: { id: string; nombre: string; tipo: TipoEquipo; arbol: NodoOrganigrama[] }[];
  sinEquipo: { profesionalId: string; nombre: string }[];
  aparte: { rol: string; personas: PersonaOrganigrama[] }[];
}

// ---- comunicación (RF-64, RF-65)

export interface ConversacionResumen {
  id: string | null;
  tipo: 'EQUIPO' | 'DIRECTA';
  titulo: string;
  equipoId: string | null;
  usuarioId: string | null;
  ultimoMensajeEn: string | null;
  noLeidos: number;
}

export interface Mensaje {
  id: string;
  autorId: string;
  autor: string;
  texto: string;
  creadoEn: string;
  propio: boolean;
}

export interface ConversacionDetalle {
  id: string;
  tipo: 'EQUIPO' | 'DIRECTA';
  titulo: string;
  mensajes: Mensaje[];
  hayMas: boolean;
}

export const abrirConversacionSchema = z.union([
  z.object({ equipoId: z.uuid() }),
  z.object({ usuarioId: z.uuid() }),
]);

export const enviarMensajeSchema = z.object({
  texto: z.string().trim().min(1, 'Escribí un mensaje').max(4000, 'Máximo 4000 caracteres'),
});

export const listarMensajesQuerySchema = z.object({
  antesDe: z.iso.datetime({ offset: true }).optional(),
});

export interface Contacto {
  usuarioId: string;
  nombre: string;
  rol: string;
}

export interface Aviso {
  id: string;
  titulo: string;
  cuerpo: string;
  equipoId: string | null;
  equipo: string | null;
  autor: string;
  creadoEn: string;
  archivadoEn: string | null;
  puedeArchivar: boolean;
}

export const crearAvisoSchema = z.object({
  titulo: z.string().trim().min(3, 'Mínimo 3 caracteres').max(120, 'Máximo 120 caracteres'),
  cuerpo: z.string().trim().min(1, 'Escribí el aviso').max(4000, 'Máximo 4000 caracteres'),
  equipoId: z.uuid().nullable().optional().default(null),
});

export const listarAvisosQuerySchema = z.object({
  archivados: z.enum(['0', '1']).default('0'),
});
