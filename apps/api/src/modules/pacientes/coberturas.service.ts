import type {
  ActualizarCoberturaInput,
  CoberturaListada,
  CrearCoberturaInput,
  TipoFinanciador,
} from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { aFechaIso, hoyEnCordoba } from '../../core/time';
import { exigirPacienteActivo } from './guardas';

const codigoDe = (err: unknown) => (err as { code?: string })?.code;

const coberturaSuperpuesta = () =>
  new ErrorApp(
    409,
    'COBERTURA_SUPERPUESTA',
    'El paciente ya tiene una cobertura de ese financiador en ese período. Finalizá la anterior o editala.',
  );

/** Coberturas del paciente (A5): la vigente primero, luego las anteriores. */
export async function listarCoberturas(db: Db, pacienteId: string): Promise<CoberturaListada[]> {
  const filas = await db
    .selectFrom('cobertura_paciente as c')
    .innerJoin('financiador as f', 'f.id', 'c.financiador_id')
    .select([
      'c.id',
      'c.plan',
      'c.numero_afiliado',
      'c.vigente_desde',
      'c.vigente_hasta',
      'f.id as financiadorId',
      'f.nombre as financiadorNombre',
      'f.tipo as financiadorTipo',
      sql<boolean>`c.vigente_desde <= ${hoyEnCordoba()} and (c.vigente_hasta is null or c.vigente_hasta >= ${hoyEnCordoba()})`.as(
        'vigente',
      ),
    ])
    .where('c.paciente_id', '=', pacienteId)
    .orderBy('vigente', 'desc')
    .orderBy('c.vigente_desde', 'desc')
    .execute();
  return filas.map((f) => ({
    id: f.id,
    financiador: {
      id: f.financiadorId,
      nombre: f.financiadorNombre,
      tipo: f.financiadorTipo as TipoFinanciador,
    },
    plan: f.plan,
    numeroAfiliado: f.numero_afiliado,
    vigenteDesde: aFechaIso(f.vigente_desde),
    vigenteHasta: aFechaIso(f.vigente_hasta),
    vigente: f.vigente,
  }));
}

async function obtenerCobertura(db: Db, pacienteId: string, coberturaId: string) {
  const c = (await listarCoberturas(db, pacienteId)).find((x) => x.id === coberturaId);
  if (!c) throw noEncontrado('No se encontró la cobertura');
  return c;
}

async function exigirFinanciadorActivo(db: Db, financiadorId: string) {
  const f = await db
    .selectFrom('financiador')
    .select('activo')
    .where('id', '=', financiadorId)
    .executeTakeFirst();
  if (!f) {
    throw new ErrorApp(400, 'FINANCIADOR_INVALIDO', 'El financiador elegido no existe', {
      financiadorId: 'No existe',
    });
  }
  if (!f.activo) {
    throw new ErrorApp(400, 'FINANCIADOR_INACTIVO', 'El financiador está desactivado', {
      financiadorId: 'Está desactivado',
    });
  }
}

export async function crearCobertura(
  db: Db,
  pacienteId: string,
  datos: CrearCoberturaInput,
  actor: Actor,
): Promise<CoberturaListada> {
  await exigirPacienteActivo(db, pacienteId);
  await exigirFinanciadorActivo(db, datos.financiadorId);
  try {
    const id = await db.transaction().execute(async (trx) => {
      const fila = await trx
        .insertInto('cobertura_paciente')
        .values({
          paciente_id: pacienteId,
          financiador_id: datos.financiadorId,
          plan: datos.plan ?? null,
          numero_afiliado: datos.numeroAfiliado ?? null,
          vigente_desde: datos.vigenteDesde,
          vigente_hasta: datos.vigenteHasta ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'COBERTURA_CREADA',
        actor,
        recurso: 'pacientes',
        recursoId: fila.id,
        pacienteId,
        detalle: { financiadorId: datos.financiadorId },
      });
      return fila.id;
    });
    return await obtenerCobertura(db, pacienteId, id);
  } catch (err) {
    if (codigoDe(err) === '23P01') throw coberturaSuperpuesta();
    throw err;
  }
}

export async function actualizarCobertura(
  db: Db,
  pacienteId: string,
  coberturaId: string,
  cambios: ActualizarCoberturaInput,
  actor: Actor,
): Promise<CoberturaListada> {
  await exigirPacienteActivo(db, pacienteId);
  const actual = await obtenerCobertura(db, pacienteId, coberturaId);
  if (cambios.financiadorId && cambios.financiadorId !== actual.financiador.id) {
    await exigirFinanciadorActivo(db, cambios.financiadorId);
  }
  const desde = cambios.vigenteDesde ?? actual.vigenteDesde;
  const hasta = cambios.vigenteHasta === undefined ? actual.vigenteHasta : cambios.vigenteHasta;
  if (hasta && hasta < desde) {
    throw new ErrorApp(400, 'VALIDACION', 'El fin de la vigencia no puede ser anterior al inicio', {
      vigenteHasta: 'No puede ser anterior al inicio',
    });
  }
  try {
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable('cobertura_paciente')
        .set({
          ...(cambios.financiadorId !== undefined && { financiador_id: cambios.financiadorId }),
          ...(cambios.plan !== undefined && { plan: cambios.plan }),
          ...(cambios.numeroAfiliado !== undefined && { numero_afiliado: cambios.numeroAfiliado }),
          ...(cambios.vigenteDesde !== undefined && { vigente_desde: cambios.vigenteDesde }),
          ...(cambios.vigenteHasta !== undefined && { vigente_hasta: cambios.vigenteHasta }),
          actualizada_en: sql<Date>`now()`,
        })
        .where('id', '=', coberturaId)
        .where('paciente_id', '=', pacienteId)
        .execute();
      await auditar(trx, {
        accion: 'COBERTURA_EDITADA',
        actor,
        recurso: 'pacientes',
        recursoId: coberturaId,
        pacienteId,
        detalle: { campos: Object.keys(cambios) },
      });
    });
  } catch (err) {
    if (codigoDe(err) === '23P01') throw coberturaSuperpuesta();
    throw err;
  }
  return obtenerCobertura(db, pacienteId, coberturaId);
}

/** La cobertura no se borra (la facturación futura la necesita): se finaliza con una fecha de fin (por defecto hoy). */
export async function finalizarCobertura(
  db: Db,
  pacienteId: string,
  coberturaId: string,
  hasta: string | null | undefined,
  actor: Actor,
): Promise<CoberturaListada> {
  await exigirPacienteActivo(db, pacienteId);
  const actual = await obtenerCobertura(db, pacienteId, coberturaId);
  if (hasta && hasta < actual.vigenteDesde) {
    throw new ErrorApp(400, 'VALIDACION', 'El fin no puede ser anterior al inicio de la vigencia', {
      hasta: 'No puede ser anterior al inicio',
    });
  }
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('cobertura_paciente')
      .set({ vigente_hasta: hasta ?? hoyEnCordoba(), actualizada_en: sql<Date>`now()` })
      .where('id', '=', coberturaId)
      .where('paciente_id', '=', pacienteId)
      .execute();
    await auditar(trx, {
      accion: 'COBERTURA_FINALIZADA',
      actor,
      recurso: 'pacientes',
      recursoId: coberturaId,
      pacienteId,
    });
  });
  return obtenerCobertura(db, pacienteId, coberturaId);
}
