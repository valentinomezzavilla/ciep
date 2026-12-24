/**
 * Seed de la Fase 2 · Etapa D3 (A.7: todo ficticio). Genera las jornadas de las asignaciones de D2 con la
 * misma función que usa el sistema y deja ejemplos para recorrer:
 * - jornadas pasadas registradas (realizadas, una ausencia del paciente con motivo, novedades);
 * - la última jornada de Delfina sin registrar, todavía dentro del plazo (RN-D09);
 * - una licencia de Diego que deja jornadas sin cobertura y avisa a Lucía Líder (RF-D37);
 * - una suplencia de Agustina en una jornada de Lucas (RF-D35);
 * - una corrección del Líder con su historial.
 * Idempotente: si ya hay acompañamientos, no hace nada.
 */
import { hoyCordoba, sumarDias } from '@ciep/shared';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { crearCifradorClinico } from '../../../apps/api/src/core/crypto/clinico';
import type { Db } from '../../../apps/api/src/core/db';
import { alRegistrarLicencia } from '../../../apps/api/src/modules/dai-acompanamientos/generacion';

export async function sembrarD3(db: Db): Promise<string> {
  if (await db.selectFrom('acompanamiento').select('id').executeTakeFirst())
    return 'acompañamientos DAI (ya había)';
  const cifrador = crearCifradorClinico(
    Buffer.from(process.env.CLINICAL_ENCRYPTION_KEY ?? '', 'base64'),
  );
  const hoy = hoyCordoba();
  const horizonte = sumarDias(hoy, 28);
  const admin = (
    await db
      .selectFrom('usuario')
      .select('id')
      .where('correo', '=', 'admin@ciep.example')
      .executeTakeFirstOrThrow()
  ).id;
  const profesional = async (doc: string) => {
    const p = await db
      .selectFrom('persona')
      .innerJoin('profesional', 'profesional.persona_id', 'persona.id')
      .select(['persona.id', 'profesional.usuario_id'])
      .where('persona.documento_numero', '=', doc)
      .executeTakeFirstOrThrow();
    return { id: p.id, usuario: p.usuario_id ?? admin };
  };
  const delfina = await profesional('90000002');
  const lucia = await profesional('90000005');
  const agustina = await profesional('90300001');
  const diego = await profesional('90300004');

  // Todas las asignaciones, también la que quedó sin DAI: sus jornadas pasadas son historial.
  const asignaciones = await db.selectFrom('asignacion_dai').select(['id', 'desde']).execute();
  let generados = 0;
  for (const a of asignaciones) {
    const r = await sql<{ n: number }>`
      SELECT generar_acompanamientos(${a.id}::uuid, ${a.desde}::date, ${horizonte}::date) AS n
    `.execute(db);
    generados += r.rows[0]?.n ?? 0;
  }

  // Jornadas terminadas: se registran como realizadas por quien las cubrió, salvo la última de Delfina.
  const terminadas = await db
    .selectFrom('acompanamiento')
    .innerJoin('profesional', 'profesional.persona_id', 'acompanamiento.profesional_id')
    .select([
      'acompanamiento.id',
      'acompanamiento.profesional_id',
      'acompanamiento.inicio',
      'acompanamiento.fin',
      'profesional.usuario_id',
    ])
    .where('acompanamiento.estado', '=', 'PROGRAMADO')
    .where('acompanamiento.fin', '<', new Date())
    .where('acompanamiento.sin_cobertura_motivo', 'is', null)
    .orderBy('acompanamiento.inicio', 'desc')
    .execute();
  const pendienteDelfina = terminadas.find((t) => t.profesional_id === delfina.id);
  const deDelfina = terminadas.filter(
    (t) => t.profesional_id === delfina.id && t.id !== pendienteDelfina?.id,
  );
  const ausencia = deDelfina[1];
  const conNovedad = deDelfina[0];
  const corregida = terminadas.find((t) => t.profesional_id === diego.id);
  let registrados = 0;
  for (const t of terminadas) {
    if (t.id === pendienteDelfina?.id) continue;
    const esAusencia = t.id === ausencia?.id;
    const inicio = new Date(t.inicio as unknown as string);
    await db
      .updateTable('acompanamiento')
      .set({
        estado: 'REGISTRADO',
        resultado: esAusencia ? 'PACIENTE_AUSENTE' : 'REALIZADO',
        motivo_resultado_cifrado: esAusencia
          ? cifrador.cifrarTexto('Avisaron que no asistía (ficticio).', `acompanamiento:${t.id}`)
          : null,
        llegada_en: esAusencia ? null : new Date(inicio.getTime() - 5 * 60_000),
        salida_en: esAusencia ? null : new Date(t.fin as unknown as string),
        registrado_por: t.usuario_id ?? admin,
        registrado_en: new Date(t.fin as unknown as string),
      })
      .where('id', '=', t.id)
      .execute();
    registrados++;
  }

  // Novedades cifradas, de solo agregado (RF-D36).
  if (conNovedad) {
    for (const texto of [
      'Trabajamos la entrada al aula con anticipación visual (texto ficticio).',
      'La docente propone sumar un descanso a mitad de la mañana (texto ficticio).',
    ]) {
      const id = randomUUID();
      await db
        .insertInto('novedad_acompanamiento')
        .values({
          id,
          acompanamiento_id: conNovedad.id,
          texto_cifrado: cifrador.cifrarTexto(texto, `novedad_acompanamiento:${id}`),
          autor_id: conNovedad.usuario_id ?? admin,
        })
        .execute();
    }
  }

  // Corrección del Líder: Diego avisó que faltó a una jornada que figuraba realizada.
  if (corregida) {
    await db
      .updateTable('acompanamiento')
      .set({
        resultado: 'DAI_AUSENTE_CON_AVISO',
        motivo_resultado_cifrado: cifrador.cifrarTexto(
          'Avisó por la mañana (ficticio).',
          `acompanamiento:${corregida.id}`,
        ),
        llegada_en: null,
        salida_en: null,
      })
      .where('id', '=', corregida.id)
      .execute();
    await db
      .insertInto('correccion_acompanamiento')
      .values({
        acompanamiento_id: corregida.id,
        resultado_anterior: 'REALIZADO',
        resultado_nuevo: 'DAI_AUSENTE_CON_AVISO',
        motivo: 'Se cargó por error como realizada (ficticio)',
        corregido_por: lucia.usuario,
      })
      .execute();
  }

  // Licencia de Diego la semana próxima: sus jornadas quedan sin cobertura y se avisa a Lucía (RF-D37).
  const desdeLicencia = sumarDias(hoy, 7);
  const hastaLicencia = sumarDias(hoy, 13);
  const { id: licenciaId } = await db
    .insertInto('licencia')
    .values({
      profesional_id: diego.id,
      tipo: 'LICENCIA',
      desde: desdeLicencia,
      hasta: hastaLicencia,
      motivo: 'Licencia (ficticio)',
      creada_por: admin,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .transaction()
    .execute((trx) => alRegistrarLicencia(trx, diego.id, licenciaId, desdeLicencia, hastaLicencia));

  // Suplencia: Agustina cubre la próxima jornada de Lucas (RF-D35).
  const proxima = await db
    .selectFrom('acompanamiento')
    .select('id')
    .where('profesional_id', '=', delfina.id)
    .where('estado', '=', 'PROGRAMADO')
    .where('inicio', '>', new Date())
    .orderBy('inicio')
    .executeTakeFirst();
  if (proxima)
    await db
      .updateTable('acompanamiento')
      .set({ suplente_id: agustina.id, suplente_por: lucia.usuario, suplente_en: new Date() })
      .where('id', '=', proxima.id)
      .execute();

  return `D3: ${generados} jornadas generadas (${registrados} registradas, 1 licencia sin cobertura, 1 suplencia)`;
}
