import type { ActualizarVinculoInput, CrearVinculoInput, VinculoListado } from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { aFechaIso, hoyEnCordoba } from '../../core/time';
import {
  actualizarPersona,
  aPersonaDatos,
  CAMPOS_PERSONA,
  COLUMNAS_PERSONA,
  crearPersona,
  personasConDocumento,
  type CambiosPersona,
} from '../personas/personas.service';
import { exigirPacienteActivo } from './guardas';

const codigoDe = (err: unknown) => (err as { code?: string })?.code;

const vinculoSuperpuesto = () =>
  new ErrorApp(
    409,
    'VINCULO_SUPERPUESTO',
    'Esa persona ya está vinculada al paciente en ese período. Finalizá el vínculo anterior o editalo.',
  );

/** Vínculos del paciente (A2): los vigentes primero y después los finalizados. */
export async function listarVinculos(db: Db, pacienteId: string): Promise<VinculoListado[]> {
  const filas = await db
    .selectFrom('vinculo_paciente as v')
    .innerJoin('persona', 'persona.id', 'v.persona_id')
    .select([
      ...COLUMNAS_PERSONA,
      'v.id as vinculoId',
      'v.tipo_vinculo',
      'v.es_responsable_legal',
      'v.es_responsable_pago',
      'v.accede_portal',
      'v.recibe_avisos',
      'v.desde',
      'v.hasta',
      sql<boolean>`v.desde <= ${hoyEnCordoba()} and (v.hasta is null or v.hasta >= ${hoyEnCordoba()})`.as(
        'vigente',
      ),
    ])
    .where('v.paciente_id', '=', pacienteId)
    .orderBy('vigente', 'desc')
    .orderBy('v.desde', 'desc')
    .execute();
  return filas.map((f) => ({
    id: f.vinculoId,
    persona: aPersonaDatos(f),
    tipoVinculo: f.tipo_vinculo,
    esResponsableLegal: f.es_responsable_legal,
    esResponsablePago: f.es_responsable_pago,
    accedePortal: f.accede_portal,
    recibeAvisos: f.recibe_avisos,
    desde: aFechaIso(f.desde),
    hasta: aFechaIso(f.hasta),
    vigente: f.vigente,
  }));
}

async function obtenerVinculo(db: Db, pacienteId: string, vinculoId: string) {
  const v = (await listarVinculos(db, pacienteId)).find((x) => x.id === vinculoId);
  if (!v) throw noEncontrado('No se encontró el vínculo');
  return v;
}

/**
 * RF-21 · A2: vincula una persona (existente o nueva) con el paciente, con sus marcas y vigencia.
 * Si la persona es nueva y ya hay otra con ese documento, avisa (409) y se puede confirmar.
 */
export async function crearVinculo(
  db: Db,
  pacienteId: string,
  datos: CrearVinculoInput,
  actor: Actor,
): Promise<VinculoListado> {
  await exigirPacienteActivo(db, pacienteId);
  if (datos.personaId === pacienteId) {
    throw new ErrorApp(
      400,
      'VINCULO_CONSIGO_MISMO',
      'El paciente no puede vincularse consigo mismo',
    );
  }
  if (datos.persona?.documentoTipo && datos.persona.documentoNumero && !datos.confirmarDuplicado) {
    const candidatos = await personasConDocumento(
      db,
      datos.persona.documentoTipo,
      datos.persona.documentoNumero,
    );
    if (candidatos.length > 0) {
      throw new ErrorApp(
        409,
        'PERSONA_EXISTENTE',
        'Ya hay una persona con ese documento. Usala en lugar de cargarla de nuevo.',
        undefined,
        { candidatos },
      );
    }
  }
  try {
    const vinculoId = await db.transaction().execute(async (trx) => {
      let personaId = datos.personaId;
      if (personaId) {
        const existe = await trx
          .selectFrom('persona')
          .select('id')
          .where('id', '=', personaId)
          .executeTakeFirst();
        if (!existe) throw noEncontrado('No se encontró la persona');
      } else if (datos.persona) {
        personaId = await crearPersona(trx, datos.persona);
      }
      const fila = await trx
        .insertInto('vinculo_paciente')
        .values({
          paciente_id: pacienteId,
          persona_id: personaId!,
          tipo_vinculo: datos.tipoVinculo,
          es_responsable_legal: datos.esResponsableLegal,
          es_responsable_pago: datos.esResponsablePago,
          accede_portal: datos.accedePortal,
          recibe_avisos: datos.recibeAvisos,
          desde: datos.desde ?? hoyEnCordoba(),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'VINCULO_CREADO',
        actor,
        recurso: 'pacientes',
        recursoId: fila.id,
        pacienteId,
        detalle: {
          tipoVinculo: datos.tipoVinculo,
          esResponsableLegal: datos.esResponsableLegal,
          esResponsablePago: datos.esResponsablePago,
          personaNueva: !datos.personaId,
        },
      });
      return fila.id;
    });
    return await obtenerVinculo(db, pacienteId, vinculoId);
  } catch (err) {
    if (codigoDe(err) === '23P01') throw vinculoSuperpuesto();
    throw err;
  }
}

/** Cambia el tipo, las marcas, las fechas o el contacto de la persona vinculada. */
export async function actualizarVinculo(
  db: Db,
  pacienteId: string,
  vinculoId: string,
  cambios: ActualizarVinculoInput,
  actor: Actor,
): Promise<VinculoListado> {
  await exigirPacienteActivo(db, pacienteId);
  const actual = await obtenerVinculo(db, pacienteId, vinculoId);
  try {
    await db.transaction().execute(async (trx) => {
      const { persona, ...propios } = cambios;
      if (Object.keys(propios).length > 0) {
        const r = await trx
          .updateTable('vinculo_paciente')
          .set({
            ...(propios.tipoVinculo !== undefined && { tipo_vinculo: propios.tipoVinculo }),
            ...(propios.esResponsableLegal !== undefined && {
              es_responsable_legal: propios.esResponsableLegal,
            }),
            ...(propios.esResponsablePago !== undefined && {
              es_responsable_pago: propios.esResponsablePago,
            }),
            ...(propios.accedePortal !== undefined && { accede_portal: propios.accedePortal }),
            ...(propios.recibeAvisos !== undefined && { recibe_avisos: propios.recibeAvisos }),
            ...(propios.desde != null && { desde: propios.desde }),
            ...(propios.hasta !== undefined && { hasta: propios.hasta }),
            actualizado_en: sql<Date>`now()`,
          })
          .where('id', '=', vinculoId)
          .where('paciente_id', '=', pacienteId)
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) === 0) throw noEncontrado('No se encontró el vínculo');
      }
      let camposPersona: string[] = [];
      if (persona) {
        const cp: CambiosPersona = {};
        for (const c of CAMPOS_PERSONA) {
          const v = persona[c as keyof typeof persona];
          if (v !== undefined) cp[c] = v as string | null;
        }
        camposPersona = await actualizarPersona(trx, actual.persona.id, cp);
      }
      await auditar(trx, {
        accion: 'VINCULO_EDITADO',
        actor,
        recurso: 'pacientes',
        recursoId: vinculoId,
        pacienteId,
        detalle: { campos: Object.keys(propios), camposPersona },
      });
    });
  } catch (err) {
    if (codigoDe(err) === '23P01') throw vinculoSuperpuesto();
    throw err;
  }
  return obtenerVinculo(db, pacienteId, vinculoId);
}

/** El vínculo no se borra: se finaliza con una fecha de fin (por defecto hoy). */
export async function finalizarVinculo(
  db: Db,
  pacienteId: string,
  vinculoId: string,
  hasta: string | null | undefined,
  actor: Actor,
): Promise<VinculoListado> {
  const actual = await obtenerVinculo(db, pacienteId, vinculoId);
  if (actual.hasta && !actual.vigente) {
    throw new ErrorApp(409, 'ESTADO_INVALIDO', 'El vínculo ya está finalizado');
  }
  if (hasta && hasta < actual.desde) {
    throw new ErrorApp(400, 'VALIDACION', 'El fin no puede ser anterior al inicio del vínculo', {
      hasta: 'No puede ser anterior al inicio',
    });
  }
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('vinculo_paciente')
      .set({ hasta: hasta ?? hoyEnCordoba(), actualizado_en: sql<Date>`now()` })
      .where('id', '=', vinculoId)
      .where('paciente_id', '=', pacienteId)
      .execute();
    await auditar(trx, {
      accion: 'VINCULO_FINALIZADO',
      actor,
      recurso: 'pacientes',
      recursoId: vinculoId,
      pacienteId,
    });
  });
  return obtenerVinculo(db, pacienteId, vinculoId);
}
