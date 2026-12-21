import { exigirInstitucionActiva } from '../instituciones/instituciones.service';
import {
  EDAD_MAYORIA,
  type ActualizarPacienteInput,
  type CrearPacienteInput,
  type Pagina,
  type PacienteDetalle,
  type PacienteListado,
  type PosibleDuplicado,
  type TipoDocumento,
  normalizarDocumento,
} from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import {
  actualizarPersona,
  aPersonaDatos,
  aPersonaResumen,
  CAMPOS_PERSONA,
  COLUMNAS_PERSONA,
  crearPersona,
  type CambiosPersona,
} from '../personas/personas.service';
import { listarCoberturas } from './coberturas.service';
import { exigirPacienteActivo } from './guardas';
import { listarVinculos } from './vinculos.service';

const patron = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

/** RF-28: pacientes (también archivados) con el mismo documento. */
export async function pacientesConDocumento(
  db: Db,
  tipo: TipoDocumento,
  numero: string,
): Promise<PosibleDuplicado[]> {
  const filas = await db
    .selectFrom('paciente')
    .innerJoin('persona', 'persona.id', 'paciente.persona_id')
    .select([...COLUMNAS_PERSONA, 'paciente.archivado_en'])
    .where('persona.documento_tipo', '=', tipo)
    .where('persona.documento_numero', '=', normalizarDocumento(numero))
    .orderBy('persona.apellido')
    .limit(10)
    .execute();
  return filas.map((f) => ({ ...aPersonaResumen(f), archivado: f.archivado_en !== null }));
}

/** Listado con el mínimo dato: nombre y documento. Lo clínico no sale nunca de la ficha (RNF-04). */
export async function listarPacientes(
  db: Db,
  filtros: { q?: string; archivados: '0' | '1'; pagina: number; porPagina: number },
  alcance: string[] | null,
): Promise<Pagina<PacienteListado>> {
  const vacia = { items: [], total: 0, pagina: filtros.pagina, porPagina: filtros.porPagina };
  if (alcance && alcance.length === 0) return vacia;

  let consulta = db
    .selectFrom('paciente')
    .innerJoin('persona', 'persona.id', 'paciente.persona_id');
  consulta =
    filtros.archivados === '1'
      ? consulta.where('paciente.archivado_en', 'is not', null)
      : consulta.where('paciente.archivado_en', 'is', null);
  if (alcance) consulta = consulta.where('paciente.persona_id', 'in', alcance);
  if (filtros.q) {
    const p = patron(filtros.q);
    const doc = patron(normalizarDocumento(filtros.q));
    consulta = consulta.where((eb) =>
      eb.or([
        eb('persona.nombre', 'ilike', p),
        eb('persona.apellido', 'ilike', p),
        eb(sql`(persona.apellido || ' ' || persona.nombre)`, 'ilike', p),
        eb(sql`(persona.nombre || ' ' || persona.apellido)`, 'ilike', p),
        eb('persona.documento_numero', 'ilike', doc),
      ]),
    );
  }
  const { total } = await consulta
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = await consulta
    .select([...COLUMNAS_PERSONA, 'paciente.archivado_en'])
    .orderBy('persona.apellido')
    .orderBy('persona.nombre')
    .limit(filtros.porPagina)
    .offset((filtros.pagina - 1) * filtros.porPagina)
    .execute();
  return {
    items: filas.map((f) => ({ ...aPersonaResumen(f), archivado: f.archivado_en !== null })),
    total: Number(total),
    pagina: filtros.pagina,
    porPagina: filtros.porPagina,
  };
}

/** Ficha completa: datos, vínculos (A2) y coberturas (A5). Quien llama decide la autorización y la auditoría. */
export async function obtenerPaciente(db: Db, id: string): Promise<PacienteDetalle> {
  const fila = await db
    .selectFrom('paciente')
    .innerJoin('persona', 'persona.id', 'paciente.persona_id')
    .select([
      ...COLUMNAS_PERSONA,
      'paciente.institucion_educativa',
      'paciente.institucion_id',
      'paciente.observaciones',
      'paciente.archivado_en',
      'paciente.motivo_archivo',
      // RN-11: mayor de edad según la fecha de hoy en Córdoba; sin fecha de nacimiento no se puede saber.
      sql<
        boolean | null
      >`(persona.fecha_nacimiento + make_interval(years => ${EDAD_MAYORIA}))::date > (now() at time zone 'America/Argentina/Cordoba')::date`.as(
        'esMenor',
      ),
    ])
    .where('paciente.persona_id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró el paciente');
  const [vinculos, coberturas, institucion] = await Promise.all([
    listarVinculos(db, id),
    listarCoberturas(db, id),
    fila.institucion_id
      ? db
          .selectFrom('institucion')
          .select(['id', 'nombre', 'archivada_en'])
          .where('id', '=', fila.institucion_id)
          .executeTakeFirst()
      : undefined,
  ]);
  return {
    datos: aPersonaDatos(fila),
    institucion: institucion
      ? {
          id: institucion.id,
          nombre: institucion.nombre,
          archivada: institucion.archivada_en !== null,
        }
      : null,
    institucionEducativa: fila.institucion_educativa,
    observaciones: fila.observaciones,
    archivado: fila.archivado_en !== null,
    archivadoEn: fila.archivado_en ? fila.archivado_en.toISOString() : null,
    motivoArchivo: fila.motivo_archivo,
    esMenor: fila.esMenor,
    tieneResponsableLegalVigente: vinculos.some((v) => v.vigente && v.esResponsableLegal),
    vinculos,
    coberturas,
  };
}

/**
 * RF-20 · CU-04: alta de la ficha (persona + paciente). RF-28: si ya hay un paciente con ese documento se
 * avisa con un 409 y los datos mínimos de las coincidencias; se puede confirmar y crear igual.
 */
export async function crearPaciente(
  db: Db,
  datos: CrearPacienteInput,
  actor: Actor,
): Promise<PacienteDetalle> {
  if (datos.documentoTipo && datos.documentoNumero && !datos.confirmarDuplicado) {
    const candidatos = await pacientesConDocumento(db, datos.documentoTipo, datos.documentoNumero);
    if (candidatos.length > 0) {
      throw new ErrorApp(
        409,
        'POSIBLE_DUPLICADO',
        'Ya hay un paciente con ese documento. Revisá si es la misma persona.',
        undefined,
        { candidatos },
      );
    }
  }
  if (datos.institucionId) await exigirInstitucionActiva(db, datos.institucionId);
  const id = await db.transaction().execute(async (trx) => {
    const personaId = await crearPersona(trx, datos);
    await trx
      .insertInto('paciente')
      .values({
        persona_id: personaId,
        institucion_id: datos.institucionId ?? null,
        observaciones: datos.observaciones ?? null,
      })
      .execute();
    await auditar(trx, {
      accion: 'PACIENTE_CREADO',
      actor,
      recurso: 'pacientes',
      recursoId: personaId,
      pacienteId: personaId,
      detalle: { duplicadoConfirmado: datos.confirmarDuplicado },
    });
    return personaId;
  });
  return obtenerPaciente(db, id);
}

export async function actualizarPaciente(
  db: Db,
  id: string,
  cambios: ActualizarPacienteInput,
  actor: Actor,
): Promise<PacienteDetalle> {
  await exigirPacienteActivo(db, id);
  if (cambios.institucionId) await exigirInstitucionActiva(db, cambios.institucionId);
  await db.transaction().execute(async (trx) => {
    const cambiosPersona: CambiosPersona = {};
    for (const c of CAMPOS_PERSONA) {
      const v = cambios[c as keyof ActualizarPacienteInput];
      if (v !== undefined) cambiosPersona[c] = v as string | null;
    }
    await actualizarPersona(trx, id, cambiosPersona);
    if (cambios.institucionId !== undefined || cambios.observaciones !== undefined) {
      await trx
        .updateTable('paciente')
        .set({
          // El texto de la Fase 1 (institucion_educativa) queda de solo lectura (AD-D08).
          ...(cambios.institucionId !== undefined && { institucion_id: cambios.institucionId }),
          ...(cambios.observaciones !== undefined && { observaciones: cambios.observaciones }),
          actualizado_en: sql<Date>`now()`,
        })
        .where('persona_id', '=', id)
        .execute();
    }
    await auditar(trx, {
      accion: 'PACIENTE_EDITADO',
      actor,
      recurso: 'pacientes',
      recursoId: id,
      pacienteId: id,
      detalle: { campos: Object.keys(cambios) },
    });
  });
  return obtenerPaciente(db, id);
}

/** RF-29 · RN-18: baja lógica. La información se conserva y se puede reactivar. */
export async function archivarPaciente(
  db: Db,
  id: string,
  motivo: string | null | undefined,
  actor: Actor,
): Promise<PacienteDetalle> {
  await db.transaction().execute(async (trx) => {
    const fila = await trx
      .selectFrom('paciente')
      .select('archivado_en')
      .where('persona_id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!fila) throw noEncontrado('No se encontró el paciente');
    if (fila.archivado_en) {
      throw new ErrorApp(409, 'PACIENTE_ARCHIVADO', 'El paciente ya está archivado');
    }
    await trx
      .updateTable('paciente')
      .set({
        archivado_en: sql<Date>`now()`,
        archivado_por: actor.usuarioId,
        motivo_archivo: motivo ?? null,
        actualizado_en: sql<Date>`now()`,
      })
      .where('persona_id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'PACIENTE_ARCHIVADO',
      actor,
      recurso: 'pacientes',
      recursoId: id,
      pacienteId: id,
      detalle: { conMotivo: Boolean(motivo) },
    });
  });
  return obtenerPaciente(db, id);
}

export async function reactivarPaciente(
  db: Db,
  id: string,
  actor: Actor,
): Promise<PacienteDetalle> {
  await db.transaction().execute(async (trx) => {
    const fila = await trx
      .selectFrom('paciente')
      .select('archivado_en')
      .where('persona_id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!fila) throw noEncontrado('No se encontró el paciente');
    if (!fila.archivado_en)
      throw new ErrorApp(409, 'ESTADO_INVALIDO', 'El paciente no está archivado');
    await trx
      .updateTable('paciente')
      .set({
        archivado_en: null,
        archivado_por: null,
        motivo_archivo: null,
        actualizado_en: sql<Date>`now()`,
      })
      .where('persona_id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'PACIENTE_REACTIVADO',
      actor,
      recurso: 'pacientes',
      recursoId: id,
      pacienteId: id,
    });
  });
  return obtenerPaciente(db, id);
}
