import { randomUUID } from 'node:crypto';
import {
  horaDeMinutos,
  RECURSOS,
  ZONA_HORARIA,
  type AccionAuditoria,
  type AcompanamientoAgenda,
  type AcompanamientoDetalle,
  type CandidatoSuplente,
  type AgendaDaiQuery,
  type AsignacionDelPaciente,
  type CorregirAcompanamientoInput,
  type EstadoAcompanamiento,
  type HoyDai,
  type ItemSincronizacion,
  type JornadaHoy,
  type MotivoSinCobertura,
  type PacienteDaiDetalle,
  type PacienteDaiListado,
  type RegistrarResultadoInput,
  type ResultadoAcompanamiento,
  type ResultadoSincronizacion,
} from '@ciep/shared';
import { sql, type RawBuilder } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { CifradorClinico } from '../../core/crypto/clinico';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado, prohibido } from '../../core/http/errores';
import { aFechaIso, enCordoba, hoyEnCordoba } from '../../core/time';
import { leerParametro } from '../configuracion/configuracion.service';
import { candidatosDai } from '../dai-directorio/dai-directorio.service';
import {
  bloquearDocVencida,
  exigirDaiAsignable,
  profesionalEnAlcance,
  visibleSql as asignacionVisibleSql,
  type AlcanceAsignaciones,
} from '../dai-asignaciones/dai-asignaciones.service';
import { notificar } from '../notificaciones/notificaciones.service';
import { motivoTitularSql } from './generacion';

/**
 * Fase 2 · D3. Agenda, registro de la jornada, suplencias, novedades y correcciones
 * (RF-D32 a RF-D37; RN-D02, RN-D08, RN-D09, RN-D10, RN-D14). Pacientes del DAI con lo mínimo (P3).
 *
 * Quién ve qué (plan §5.2, D-057):
 * - el DAI ve sus jornadas (como titular o suplente); el paciente, solo mientras tiene un tramo vigente
 *   hoy en esa asignación o, como suplente, desde el día de la jornada hasta que vence el plazo;
 * - el Líder, las de los DAI de sus equipos; el Administrador, Dirección y Recepción, todas.
 * Registra quien cubre la jornada (el suplente, si lo hay), dentro del plazo (RN-D09). Corrigen el Líder
 * o el Administrador, nunca sobre una jornada propia.
 */

const conflicto = (codigo: string, mensaje: string) => new ErrorApp(409, codigo, mensaje);
/** Las escrituras de este módulo siempre las hace un usuario con sesión. */
const usuarioDe_ = (actor: Actor): string => {
  if (!actor.usuarioId) throw prohibido();
  return actor.usuarioId;
};
const CONTEXTO_MOTIVO = (id: string) => `acompanamiento:${id}`;
const CONTEXTO_NOVEDAD = (id: string) => `novedad_acompanamiento:${id}`;

/** Lo que el usuario puede hacer con los acompañamientos (lo arman las rutas con sus permisos). */
export interface ContextoAcompanamientos {
  /** Alcance de lectura. */
  ver: AlcanceAsignaciones;
  /** Ficha DAI del usuario, si tiene. */
  propio: string | null;
  /** Tiene `crear` (registrar la jornada). */
  registrar: boolean;
  /** Alcance de `editar` (suplente y corrección), si lo tiene. */
  editar: AlcanceAsignaciones | null;
}

async function plazoHoras(db: Db): Promise<number> {
  return Number(await leerParametro(db, 'dai_plazo_registro_horas', 48)) || 48;
}

// ---------------------------------------------------------------- condiciones sobre `x` (acompanamiento)

const listaSql = (ids: string[]) => sql.join(ids);

function visibleSql(alc: AlcanceAsignaciones): RawBuilder<boolean> {
  if (alc === 'todos') return sql<boolean>`true`;
  const ids = [...new Set([alc.propio, ...alc.equipo].filter((x): x is string => !!x))];
  if (!ids.length) return sql<boolean>`false`;
  return sql<boolean>`(x.profesional_id IN (${listaSql(ids)}) OR x.suplente_id IN (${listaSql(ids)}))`;
}

const ventanaSql = (plazo: number) => sql<boolean>`(
  now() >= (x.fecha::timestamp AT TIME ZONE ${ZONA_HORARIA})
  AND now() <= x.fin + make_interval(hours => ${plazo}))`;

/** RN-D10 · RN-D14: si quien consulta puede ver al paciente de la jornada. */
function pacienteVisibleSql(alc: AlcanceAsignaciones, plazo: number): RawBuilder<boolean> {
  if (alc === 'todos') return sql<boolean>`true`;
  const condiciones = [];
  if (alc.equipo.length)
    condiciones.push(
      sql`(x.profesional_id IN (${listaSql(alc.equipo)}) OR x.suplente_id IN (${listaSql(alc.equipo)}))`,
    );
  if (alc.propio) {
    condiciones.push(sql`EXISTS (SELECT 1 FROM tramo_asignacion t
      WHERE t.asignacion_id = x.asignacion_id AND t.profesional_id = ${alc.propio}
        AND t.desde <= ${hoyEnCordoba()} AND (t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()}))`);
    condiciones.push(sql`(x.suplente_id = ${alc.propio} AND x.fecha <= ${hoyEnCordoba()}
      AND now() <= x.fin + make_interval(hours => ${plazo}))`);
  }
  if (!condiciones.length) return sql<boolean>`false`;
  return sql<boolean>`(${sql.join(condiciones, sql` OR `)})`;
}

/** Quien cubre la jornada: el suplente; si no hay, el titular cuando no está sin cobertura. */
const ocupanteSql = sql<string | null>`CASE WHEN x.suplente_id IS NOT NULL THEN x.suplente_id
  WHEN x.sin_cobertura_motivo IS NULL THEN x.profesional_id END`;

/** El usuario puede registrar ahora: cubre la jornada, está en plazo y ve al paciente (RN-D09). */
function puedeRegistrarSql(c: ContextoAcompanamientos, plazo: number): RawBuilder<boolean> {
  if (!c.registrar || !c.propio) return sql<boolean>`false`;
  return sql<boolean>`(${ocupanteSql} = ${c.propio} AND ${ventanaSql(plazo)}
    AND ${pacienteVisibleSql({ propio: c.propio, equipo: [] }, plazo)})`;
}

function base(db: Db) {
  return db
    .selectFrom('acompanamiento as x')
    .innerJoin('asignacion_dai as a', 'a.id', 'x.asignacion_id')
    .innerJoin('institucion as i', 'i.id', 'a.institucion_id')
    .innerJoin('persona as pt', 'pt.id', 'x.profesional_id')
    .leftJoin('persona as ps', 'ps.id', 'x.suplente_id')
    .innerJoin('persona as pp', 'pp.id', 'a.paciente_id');
}

function columnas(c: ContextoAcompanamientos, plazo: number) {
  return [
    'x.id',
    'x.asignacion_id',
    'x.fecha',
    'x.inicio',
    'x.fin',
    'x.estado',
    'x.resultado',
    'x.profesional_id',
    'x.suplente_id',
    'x.sin_cobertura_motivo',
    'i.id as institucion_id',
    'i.nombre as institucion_nombre',
    'pt.nombre as titular_nombre',
    'pt.apellido as titular_apellido',
    'ps.nombre as suplente_nombre',
    'ps.apellido as suplente_apellido',
    'a.paciente_id',
    'pp.nombre as paciente_nombre',
    'pp.apellido as paciente_apellido',
    pacienteVisibleSql(c.ver, plazo).as('paciente_visible'),
    puedeRegistrarSql(c, plazo).as('puede_registrar'),
    sql<boolean>`(x.estado = 'PROGRAMADO' AND now() > x.fin + make_interval(hours => ${plazo}))`.as(
      'vencido',
    ),
  ] as const;
}

interface FilaAgenda {
  id: string;
  asignacion_id: string;
  fecha: unknown;
  inicio: Date;
  fin: Date;
  estado: string;
  resultado: string | null;
  profesional_id: string;
  suplente_id: string | null;
  sin_cobertura_motivo: string | null;
  institucion_id: string;
  institucion_nombre: string;
  titular_nombre: string;
  titular_apellido: string;
  suplente_nombre: string | null;
  suplente_apellido: string | null;
  paciente_id: string;
  paciente_nombre: string;
  paciente_apellido: string;
  paciente_visible: boolean;
  puede_registrar: boolean;
  vencido: boolean;
}

const aAgenda = (f: FilaAgenda): AcompanamientoAgenda => ({
  id: f.id,
  asignacionId: f.asignacion_id,
  fecha: aFechaIso(f.fecha as string),
  desde: enCordoba(f.inicio).hora,
  hasta: enCordoba(new Date(f.fin)).minutos === 0 ? '24:00' : enCordoba(f.fin).hora,
  estado: f.estado as EstadoAcompanamiento,
  resultado: f.resultado as ResultadoAcompanamiento | null,
  titular: { id: f.profesional_id, nombre: `${f.titular_apellido}, ${f.titular_nombre}` },
  suplente: f.suplente_id
    ? { id: f.suplente_id, nombre: `${f.suplente_apellido}, ${f.suplente_nombre}` }
    : null,
  sinCobertura: f.sin_cobertura_motivo as MotivoSinCobertura | null,
  institucion: { id: f.institucion_id, nombre: f.institucion_nombre },
  paciente: f.paciente_visible
    ? { id: f.paciente_id, nombre: `${f.paciente_apellido}, ${f.paciente_nombre}` }
    : null,
  vencido: f.vencido,
  puedeRegistrar: f.puede_registrar,
});

/** Tope de filas de una consulta de agenda (una vista de mes de todo el DAI). */
const TOPE_AGENDA = 3000;

/** RF-D32 · CU-D07: agenda por período, con filtros por DAI, institución y paciente. */
export async function agenda(
  db: Db,
  q: AgendaDaiQuery,
  c: ContextoAcompanamientos,
): Promise<{ items: AcompanamientoAgenda[]; truncado: boolean }> {
  const plazo = await plazoHoras(db);
  let consulta = base(db)
    .select(columnas(c, plazo))
    .where('x.estado', '<>', 'CANCELADO')
    .where(sql<boolean>`x.fecha BETWEEN ${q.desde}::date AND ${q.hasta}::date`)
    .where(visibleSql(c.ver));
  if (q.profesionalId)
    consulta = consulta.where((eb) =>
      eb.or([
        eb('x.profesional_id', '=', q.profesionalId!),
        eb('x.suplente_id', '=', q.profesionalId!),
      ]),
    );
  if (q.institucionId) consulta = consulta.where('a.institucion_id', '=', q.institucionId);
  if (q.pacienteId)
    consulta = consulta
      .where('a.paciente_id', '=', q.pacienteId)
      .where(pacienteVisibleSql(c.ver, plazo));
  const filas = await consulta
    .orderBy('x.inicio')
    .orderBy('x.id')
    .limit(TOPE_AGENDA + 1)
    .execute();
  return {
    items: filas.slice(0, TOPE_AGENDA).map((f) => aAgenda(f as FilaAgenda)),
    truncado: filas.length > TOPE_AGENDA,
  };
}

/** Plan §4.3 · CU-D09: jornadas futuras que nadie cubre, para que el Líder asigne un suplente. */
export async function sinCobertura(
  db: Db,
  c: ContextoAcompanamientos,
): Promise<AcompanamientoAgenda[]> {
  const plazo = await plazoHoras(db);
  const filas = await base(db)
    .select(columnas(c, plazo))
    .where('x.estado', '=', 'PROGRAMADO')
    .where('x.sin_cobertura_motivo', 'is not', null)
    .where('x.suplente_id', 'is', null)
    .where(sql<boolean>`x.fin > now()`)
    .where(visibleSql(c.ver))
    .orderBy('x.inicio')
    .limit(500)
    .execute();
  return filas.map((f) => aAgenda(f as FilaAgenda));
}

// ---------------------------------------------------------------- ficha

interface Estado {
  id: string;
  asignacionId: string;
  pacienteId: string;
  titular: string;
  suplente: string | null;
  estado: EstadoAcompanamiento;
  resultado: string | null;
  inicio: Date;
  fin: Date;
  llegadaEn: Date | null;
  salidaEn: Date | null;
  /** Comienzo del día de la jornada en Córdoba: desde ahí se puede registrar. */
  inicioDia: Date;
  pacienteVisible: boolean;
  puedeRegistrar: boolean;
  enVentana: boolean;
  ocupante: string | null;
}

async function estadoDe(
  db: Db,
  id: string,
  c: ContextoAcompanamientos,
  plazo: number,
  bloquear = false,
): Promise<Estado> {
  let q = db
    .selectFrom('acompanamiento as x')
    .innerJoin('asignacion_dai as a', 'a.id', 'x.asignacion_id')
    .select([
      'x.id',
      'x.asignacion_id',
      'a.paciente_id',
      'x.profesional_id',
      'x.suplente_id',
      'x.estado',
      'x.resultado',
      'x.inicio',
      'x.fin',
      'x.llegada_en',
      'x.salida_en',
      sql<Date>`(x.fecha::timestamp AT TIME ZONE ${ZONA_HORARIA})`.as('inicio_dia'),
      visibleSql(c.ver).as('visible'),
      pacienteVisibleSql(c.ver, plazo).as('paciente_visible'),
      puedeRegistrarSql(c, plazo).as('puede_registrar'),
      ventanaSql(plazo).as('en_ventana'),
      ocupanteSql.as('ocupante'),
    ])
    .where('x.id', '=', id);
  if (bloquear) q = q.forUpdate('x');
  const f = await q.executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró el acompañamiento');
  if (!f.visible) throw prohibido();
  return {
    id: f.id,
    asignacionId: f.asignacion_id,
    pacienteId: f.paciente_id,
    titular: f.profesional_id,
    suplente: f.suplente_id,
    estado: f.estado as EstadoAcompanamiento,
    resultado: f.resultado,
    inicio: f.inicio as Date,
    fin: f.fin as Date,
    llegadaEn: f.llegada_en as Date | null,
    salidaEn: f.salida_en as Date | null,
    inicioDia: new Date(f.inicio_dia),
    pacienteVisible: f.paciente_visible,
    puedeRegistrar: f.puede_registrar,
    enVentana: f.en_ventana,
    ocupante: f.ocupante,
  };
}

/** Corrige o asigna suplente quien tiene `editar` sobre el titular, nunca sobre una jornada propia. */
function puedeEditar(c: ContextoAcompanamientos, e: Estado) {
  if (!c.editar) return false;
  if (c.propio && (c.propio === e.titular || c.propio === e.suplente)) return false;
  return (
    profesionalEnAlcance(c.editar, e.titular) ||
    (!!e.suplente && profesionalEnAlcance(c.editar, e.suplente))
  );
}

const puedeCorregirE = (c: ContextoAcompanamientos, e: Estado, ahora: number) =>
  puedeEditar(c, e) && e.estado !== 'CANCELADO' && ahora >= e.inicio.getTime();
const puedeSuplenteE = (c: ContextoAcompanamientos, e: Estado, ahora: number) =>
  puedeEditar(c, e) && e.estado === 'PROGRAMADO' && ahora < e.fin.getTime();
/** RF-D36: quien cubre la jornada en plazo, o quien la puede corregir. */
const puedeNovedadE = (c: ContextoAcompanamientos, e: Estado, ahora: number) =>
  e.estado !== 'CANCELADO' &&
  ((c.registrar && !!c.propio && e.ocupante === c.propio && e.enVentana && e.pacienteVisible) ||
    puedeCorregirE(c, e, ahora));

const nombreUsuario = (alias: 'u') =>
  sql<
    string | null
  >`(SELECT coalesce(pe.apellido || ', ' || pe.nombre, ${sql.ref(`${alias}.correo`)})
    FROM persona pe JOIN profesional p ON p.persona_id = pe.id
    WHERE p.usuario_id = ${sql.ref(`${alias}.id`)} LIMIT 1)`;

/**
 * Ficha de la jornada. Si quien consulta ya no ve al paciente (RN-D10), no recibe el motivo ni las
 * novedades. Si los recibe, la ruta audita la lectura clínica.
 */
export async function obtenerAcompanamiento(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  c: ContextoAcompanamientos,
): Promise<AcompanamientoDetalle> {
  const plazo = await plazoHoras(db);
  const e = await estadoDe(db, id, c, plazo);
  const f = (await base(db)
    .leftJoin('usuario as ur', 'ur.id', 'x.registrado_por')
    .select([
      ...columnas(c, plazo),
      'x.llegada_en',
      'x.salida_en',
      'x.registrado_en',
      'x.registro_automatico',
      'x.motivo_resultado_cifrado',
      'x.motivo_cancelacion',
      sql<string | null>`(SELECT coalesce(pe.apellido || ', ' || pe.nombre, ur.correo)
        FROM persona pe JOIN profesional p ON p.persona_id = pe.id
        WHERE p.usuario_id = ur.id LIMIT 1)`.as('registrado_por_nombre'),
      'ur.correo as registrado_por_correo',
    ])
    .where('x.id', '=', id)
    .executeTakeFirstOrThrow()) as FilaAgenda & {
    llegada_en: Date | null;
    salida_en: Date | null;
    registrado_en: Date | null;
    registro_automatico: boolean;
    motivo_resultado_cifrado: Buffer | null;
    motivo_cancelacion: string | null;
    registrado_por_nombre: string | null;
    registrado_por_correo: string | null;
  };

  const [novedades, correcciones] = await Promise.all([
    e.pacienteVisible
      ? db
          .selectFrom('novedad_acompanamiento as n')
          .innerJoin('usuario as u', 'u.id', 'n.autor_id')
          .select([
            'n.id',
            'n.texto_cifrado',
            'n.creada_en',
            'u.correo',
            nombreUsuario('u').as('autor'),
          ])
          .where('n.acompanamiento_id', '=', id)
          .orderBy('n.creada_en')
          .execute()
      : Promise.resolve([]),
    db
      .selectFrom('correccion_acompanamiento as k')
      .innerJoin('usuario as u', 'u.id', 'k.corregido_por')
      .select([
        'k.resultado_anterior',
        'k.resultado_nuevo',
        'k.motivo',
        'k.corregido_en',
        'u.correo',
        nombreUsuario('u').as('por'),
      ])
      .where('k.acompanamiento_id', '=', id)
      .orderBy('k.corregido_en')
      .execute(),
  ]);

  const ahora = Date.now();
  return {
    ...aAgenda(f),
    llegadaEn: f.llegada_en ? new Date(f.llegada_en).toISOString() : null,
    salidaEn: f.salida_en ? new Date(f.salida_en).toISOString() : null,
    registradoEn: f.registrado_en ? new Date(f.registrado_en).toISOString() : null,
    registradoPor: f.registro_automatico
      ? 'Registro automático (jornada sin cubrir)'
      : (f.registrado_por_nombre ?? f.registrado_por_correo),
    registroAutomatico: f.registro_automatico,
    motivoResultado:
      e.pacienteVisible && f.motivo_resultado_cifrado
        ? cifrador.descifrarTexto(f.motivo_resultado_cifrado, CONTEXTO_MOTIVO(id))
        : null,
    plazoHasta: new Date(e.fin.getTime() + plazo * 3_600_000).toISOString(),
    motivoCancelacion: f.motivo_cancelacion,
    novedades: novedades.map((n) => ({
      id: n.id,
      texto: cifrador.descifrarTexto(n.texto_cifrado, CONTEXTO_NOVEDAD(n.id)),
      autor: n.autor ?? n.correo,
      creadaEn: new Date(n.creada_en as Date).toISOString(),
    })),
    correcciones: correcciones.map((k) => ({
      resultadoAnterior: k.resultado_anterior as ResultadoAcompanamiento | null,
      resultadoNuevo: k.resultado_nuevo as ResultadoAcompanamiento,
      motivo: k.motivo,
      por: k.por ?? k.correo,
      en: new Date(k.corregido_en as Date).toISOString(),
    })),
    puedeCorregir: puedeCorregirE(c, e, ahora),
    puedeSuplente: puedeSuplenteE(c, e, ahora),
    puedeAgregarNovedad: puedeNovedadE(c, e, ahora),
  };
}

/** Para la ruta: si la ficha trae datos del paciente (motivo y novedades) y hay que auditar la lectura. */
export async function lecturaClinica(db: Db, id: string, c: ContextoAcompanamientos) {
  const e = await estadoDe(db, id, c, await plazoHoras(db));
  return e.pacienteVisible ? e.pacienteId : null;
}

// ---------------------------------------------------------------- registro (RF-D33, RF-D34, RN-D09)

function exigirRegistrar(e: Estado) {
  if (e.estado === 'CANCELADO')
    throw conflicto('ACOMPANAMIENTO_CANCELADO', 'El acompañamiento fue cancelado');
  if (!e.puedeRegistrar) {
    if (e.enVentana) throw prohibido();
    if (Date.now() < e.fin.getTime())
      throw conflicto('TODAVIA_NO', 'Todavía no es el día de esta jornada');
    throw conflicto(
      'FUERA_DE_PLAZO',
      'Fuera del plazo para registrar: pedile al Líder que lo corrija',
    );
  }
}

/** RF-D34 · P9: llegada con un toque. Solo la primera vale. */
export async function registrarLlegada(
  db: Db,
  id: string,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<void> {
  const plazo = await plazoHoras(db);
  await db.transaction().execute(async (trx) => {
    const e = await estadoDe(trx, id, c, plazo, true);
    exigirRegistrar(e);
    if (e.llegadaEn) throw conflicto('LLEGADA_REGISTRADA', 'La llegada ya estaba registrada');
    await trx
      .updateTable('acompanamiento')
      .set({ llegada_en: sql<Date>`now()` })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'ACOMPANAMIENTO_LLEGADA',
      actor,
      recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
      recursoId: id,
      pacienteId: e.pacienteId,
    });
  });
}

export async function registrarSalida(
  db: Db,
  id: string,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<void> {
  const plazo = await plazoHoras(db);
  await db.transaction().execute(async (trx) => {
    const e = await estadoDe(trx, id, c, plazo, true);
    exigirRegistrar(e);
    const r = await trx
      .updateTable('acompanamiento')
      .set({ salida_en: sql<Date>`now()` })
      .where('id', '=', id)
      .where('salida_en', 'is', null)
      .executeTakeFirst();
    if (!Number(r.numUpdatedRows))
      throw conflicto('SALIDA_REGISTRADA', 'La salida ya estaba registrada');
    await auditar(trx, {
      accion: 'ACOMPANAMIENTO_SALIDA',
      actor,
      recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
      recursoId: id,
      pacienteId: e.pacienteId,
    });
  });
}

/** A6 · P12: copia de la cobertura vigente el día de la jornada (si hay una sola, o la principal). */
async function copiaDeCobertura(trx: Db, pacienteId: string, fecha: Date) {
  const dia = enCordoba(fecha).fecha;
  const vigentes = await trx
    .selectFrom('cobertura_paciente as cp')
    .innerJoin('financiador as f', 'f.id', 'cp.financiador_id')
    .select(['cp.id', 'cp.financiador_id', 'f.nombre', 'cp.plan', 'cp.numero_afiliado'])
    .where('cp.paciente_id', '=', pacienteId)
    .where(
      sql<boolean>`cp.vigente_desde <= ${dia}::date AND (cp.vigente_hasta IS NULL OR cp.vigente_hasta >= ${dia}::date)`,
    )
    .execute();
  const usada = vigentes.length === 1 ? vigentes[0] : undefined;
  return {
    cobertura_paciente_id: usada?.id ?? null,
    cobertura_financiador_id: usada?.financiador_id ?? null,
    cobertura_financiador_nombre: usada?.nombre ?? null,
    cobertura_plan: usada?.plan ?? null,
    cobertura_numero_afiliado: usada?.numero_afiliado ?? null,
    cobertura_registrada_en: sql<Date>`now()`,
  };
}

/** RF-D33 · RN-D08 · RN-D09: el resultado, una sola vez; después solo se corrige. */
export async function registrarResultado(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  datos: RegistrarResultadoInput,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<void> {
  const plazo = await plazoHoras(db);
  await db.transaction().execute(async (trx) => {
    const e = await estadoDe(trx, id, c, plazo, true);
    exigirRegistrar(e);
    if (e.estado !== 'PROGRAMADO')
      throw conflicto(
        'YA_REGISTRADO',
        'El acompañamiento ya está registrado: para cambiarlo, pedile al Líder que lo corrija',
      );
    await trx
      .updateTable('acompanamiento')
      .set({
        estado: 'REGISTRADO',
        resultado: datos.resultado,
        motivo_resultado_cifrado:
          datos.resultado !== 'REALIZADO' && datos.motivoResultado
            ? cifrador.cifrarTexto(datos.motivoResultado, CONTEXTO_MOTIVO(id))
            : null,
        registrado_por: actor.usuarioId,
        registrado_en: sql<Date>`now()`,
        ...(await copiaDeCobertura(trx, e.pacienteId, e.inicio)),
      })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'ACOMPANAMIENTO_REGISTRADO',
      actor,
      recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
      recursoId: id,
      pacienteId: e.pacienteId,
      detalle: { resultado: datos.resultado, campos: datos.motivoResultado ? ['motivo'] : [] },
    });
  });
}

/** RN-D09: el Líder o el Administrador registran o corrigen desde que empezó la jornada, con motivo. */
export async function corregirAcompanamiento(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  datos: CorregirAcompanamientoInput,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<void> {
  const plazo = await plazoHoras(db);
  await db.transaction().execute(async (trx) => {
    const e = await estadoDe(trx, id, c, plazo, true);
    if (!puedeEditar(c, e)) throw prohibido();
    if (e.estado === 'CANCELADO')
      throw conflicto('ACOMPANAMIENTO_CANCELADO', 'El acompañamiento fue cancelado');
    if (Date.now() < e.inicio.getTime())
      throw conflicto('NO_EMPEZO', 'La jornada todavía no empezó');
    const actual = await trx
      .selectFrom('acompanamiento')
      .select(['registrado_en', 'cobertura_registrada_en'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('correccion_acompanamiento')
      .values({
        acompanamiento_id: id,
        resultado_anterior: e.resultado,
        resultado_nuevo: datos.resultado,
        motivo: datos.motivo,
        corregido_por: usuarioDe_(actor),
      })
      .execute();
    await trx
      .updateTable('acompanamiento')
      .set({
        estado: 'REGISTRADO',
        resultado: datos.resultado,
        motivo_resultado_cifrado:
          datos.resultado !== 'REALIZADO' && datos.motivoResultado
            ? cifrador.cifrarTexto(datos.motivoResultado, CONTEXTO_MOTIVO(id))
            : null,
        ...(actual.registrado_en
          ? {}
          : { registrado_por: actor.usuarioId, registrado_en: sql<Date>`now()` }),
        ...(actual.cobertura_registrada_en
          ? {}
          : await copiaDeCobertura(trx, e.pacienteId, e.inicio)),
      })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'ACOMPANAMIENTO_CORREGIDO',
      actor,
      recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
      recursoId: id,
      pacienteId: e.pacienteId,
      detalle: { resultadoAnterior: e.resultado, resultado: datos.resultado },
    });
  });
}

/** RF-D36: novedades breves, cifradas. Solo agregado. */
export async function agregarNovedad(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  texto: string,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<string> {
  const plazo = await plazoHoras(db);
  const novedadId = randomUUID();
  await db.transaction().execute(async (trx) => {
    const e = await estadoDe(trx, id, c, plazo);
    if (!puedeNovedadE(c, e, Date.now())) {
      if (e.estado === 'CANCELADO')
        throw conflicto('ACOMPANAMIENTO_CANCELADO', 'El acompañamiento fue cancelado');
      if (c.propio && e.ocupante === c.propio && !e.enVentana)
        throw conflicto('FUERA_DE_PLAZO', 'Fuera del plazo para cargar novedades de esta jornada');
      throw prohibido();
    }
    await trx
      .insertInto('novedad_acompanamiento')
      .values({
        id: novedadId,
        acompanamiento_id: id,
        texto_cifrado: cifrador.cifrarTexto(texto, CONTEXTO_NOVEDAD(novedadId)),
        autor_id: usuarioDe_(actor),
      })
      .execute();
    await auditar(trx, {
      accion: 'NOVEDAD_ACOMPANAMIENTO_CREADA',
      actor,
      recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
      recursoId: id,
      pacienteId: e.pacienteId,
      detalle: { novedadId },
    });
  });
  return novedadId;
}

// ---------------------------------------------------------------- suplencias (RF-D35, CU-D09)

async function usuarioDe(db: Db, profesionalId: string) {
  const f = await db
    .selectFrom('profesional')
    .select('usuario_id')
    .where('persona_id', '=', profesionalId)
    .executeTakeFirst();
  return f?.usuario_id ? [f.usuario_id] : [];
}

const errorSuplenteOcupado = () =>
  conflicto('SUPLENTE_OCUPADO', 'El suplente tiene un turno o un acompañamiento en ese horario');

/**
 * CU-D09: DAI que pueden cubrir la jornada: dentro del alcance de quien asigna, activos, sin licencia ese
 * día y libres en ese horario (ni turnos ni otro acompañamiento). La asignación vuelve a verificarlo todo.
 */
export async function candidatosSuplente(
  db: Db,
  id: string,
  c: ContextoAcompanamientos,
): Promise<CandidatoSuplente[]> {
  const plazo = await plazoHoras(db);
  const e = await estadoDe(db, id, c, plazo);
  if (!puedeEditar(c, e)) throw prohibido();
  if (!puedeSuplenteE(c, e, Date.now())) return [];
  const alcance =
    c.editar === 'todos' || !c.editar
      ? undefined
      : [...new Set([c.editar.propio, ...c.editar.equipo].filter((x): x is string => !!x))];
  let candidatos = (await candidatosDai(db, alcance)).filter(
    (d) => d.id !== e.titular && d.id !== e.suplente && d.id !== c.propio,
  );
  if (await bloquearDocVencida(db)) candidatos = candidatos.filter((d) => !d.documentacionVencida);
  if (!candidatos.length) return [];
  const ids = candidatos.map((d) => d.id);
  const fecha = enCordoba(e.inicio).fecha;
  const [conLicencia, ocupados] = await Promise.all([
    db
      .selectFrom('licencia')
      .select('profesional_id')
      .where('profesional_id', 'in', ids)
      .where('anulada_en', 'is', null)
      .where(sql<boolean>`${fecha}::date BETWEEN desde AND hasta`)
      .execute(),
    db
      .selectFrom('ocupacion_profesional')
      .select('profesional_id')
      .where('profesional_id', 'in', ids)
      .where(
        sql<boolean>`rango && tstzrange(${e.inicio.toISOString()}::timestamptz, ${e.fin.toISOString()}::timestamptz)`,
      )
      .execute(),
  ]);
  const fuera = new Set([...conLicencia, ...ocupados].map((x) => x.profesional_id));
  return candidatos
    .filter((d) => !fuera.has(d.id))
    .map((d) => ({
      id: d.id,
      nombre: `${d.apellido}, ${d.nombre}`,
      documentacionVencida: d.documentacionVencida,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

export async function asignarSuplente(
  db: Db,
  id: string,
  suplenteId: string,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<void> {
  const plazo = await plazoHoras(db);
  const pre = await estadoDe(db, id, c, plazo);
  if (!puedeEditar(c, pre)) throw prohibido();
  if (c.editar !== 'todos' && c.editar && !profesionalEnAlcance(c.editar, suplenteId))
    throw prohibido();
  if (suplenteId === pre.titular)
    throw new ErrorApp(400, 'VALIDACION', 'Revisá los datos ingresados', {
      profesionalId: 'El suplente tiene que ser otro DAI',
    });
  if (c.propio === suplenteId) throw prohibido();
  await exigirDaiAsignable(db, suplenteId);

  try {
    await db.transaction().execute(async (trx) => {
      const e = await estadoDe(trx, id, c, plazo, true);
      if (!puedeSuplenteE(c, e, Date.now()))
        throw conflicto(
          'NO_ADMITE_SUPLENTE',
          'Solo se asigna suplente a una jornada programada que todavía no terminó',
        );
      const fecha = enCordoba(e.inicio).fecha;
      const licencia = await trx
        .selectFrom('licencia')
        .select('id')
        .where('profesional_id', '=', suplenteId)
        .where('anulada_en', 'is', null)
        .where(sql<boolean>`${fecha}::date BETWEEN desde AND hasta`)
        .executeTakeFirst();
      if (licencia) throw conflicto('SUPLENTE_CON_LICENCIA', 'El suplente tiene licencia ese día');
      const ocupado = await trx
        .selectFrom('ocupacion_profesional')
        .select('id')
        .where('profesional_id', '=', suplenteId)
        .where(
          sql<boolean>`rango && tstzrange(${e.inicio.toISOString()}::timestamptz, ${e.fin.toISOString()}::timestamptz)`,
        )
        .executeTakeFirst();
      if (ocupado) throw errorSuplenteOcupado();
      await trx
        .updateTable('acompanamiento')
        .set({ suplente_id: suplenteId, suplente_por: actor.usuarioId, suplente_en: sql`now()` })
        .where('id', '=', id)
        .execute();
      await auditar(trx, {
        accion: 'ACOMPANAMIENTO_SUPLENTE',
        actor,
        recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
        recursoId: id,
        pacienteId: e.pacienteId,
        detalle: { suplenteId, suplenteAnteriorId: e.suplente },
      });
      await notificar(trx, {
        usuarioIds: await usuarioDe(trx, suplenteId),
        tipo: 'DAI_SUPLENCIA',
        titulo: 'Te asignaron un acompañamiento como suplente',
        cuerpo: 'Entrá al portal DAI para ver el día y el horario.',
        enlace: `/dai/acompanamientos/${id}`,
        recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
        recursoId: id,
        clave: `dai-suplencia:${id}:${randomUUID()}`,
      });
      if (e.suplente) await avisarSuplenciaQuitada(trx, e.suplente, id);
    });
  } catch (err) {
    if ((err as { code?: string }).code === '23P01') throw errorSuplenteOcupado();
    throw err;
  }
}

async function avisarSuplenciaQuitada(trx: Db, profesionalId: string, id: string) {
  await notificar(trx, {
    usuarioIds: await usuarioDe(trx, profesionalId),
    tipo: 'DAI_SUPLENCIA_QUITADA',
    titulo: 'Ya no sos suplente en un acompañamiento',
    cuerpo: 'Revisá tu agenda en el portal DAI.',
    recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
    recursoId: id,
    clave: `dai-suplencia-quitada:${id}:${randomUUID()}`,
  });
}

/** La jornada vuelve al titular; si no puede, queda sin cobertura con su motivo. */
export async function quitarSuplente(
  db: Db,
  id: string,
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<void> {
  const plazo = await plazoHoras(db);
  try {
    await db.transaction().execute(async (trx) => {
      const e = await estadoDe(trx, id, c, plazo, true);
      if (!puedeEditar(c, e)) throw prohibido();
      if (!e.suplente) throw conflicto('SIN_SUPLENTE', 'La jornada no tiene suplente');
      if (!puedeSuplenteE(c, e, Date.now()))
        throw conflicto('NO_ADMITE_SUPLENTE', 'La jornada ya terminó o no está programada');
      await sql`UPDATE acompanamiento a
        SET suplente_id = NULL, suplente_por = NULL, suplente_en = NULL,
            sin_cobertura_motivo = ${motivoTitularSql}
        WHERE a.id = ${id}`.execute(trx);
      await auditar(trx, {
        accion: 'ACOMPANAMIENTO_SUPLENTE_QUITADO',
        actor,
        recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
        recursoId: id,
        pacienteId: e.pacienteId,
        detalle: { suplenteId: e.suplente },
      });
      await avisarSuplenciaQuitada(trx, e.suplente, id);
    });
  } catch (err) {
    if ((err as { code?: string }).code === '23P01')
      throw conflicto('OCUPADO', 'Otro cambio ocupó ese horario recién. Probá de nuevo.');
    throw err;
  }
}

// ---------------------------------------------------------------- pacientes (P3)

/** Pacientes que el usuario ve: por sus asignaciones visibles (RN-D14) o por una suplencia en curso. */
function pacientesVisiblesSql(alc: AlcanceAsignaciones, plazo: number): RawBuilder<boolean> {
  if (alc === 'todos')
    return sql<boolean>`EXISTS (SELECT 1 FROM asignacion_dai a WHERE a.paciente_id = pe.id)`;
  const porAsignacion = sql`EXISTS (SELECT 1 FROM asignacion_dai a
    WHERE a.paciente_id = pe.id AND ${asignacionVisibleSql(alc)})`;
  if (!alc.propio) return sql<boolean>`${porAsignacion}`;
  return sql<boolean>`(${porAsignacion} OR EXISTS (SELECT 1 FROM acompanamiento x
    JOIN asignacion_dai a2 ON a2.id = x.asignacion_id
    WHERE a2.paciente_id = pe.id AND x.estado <> 'CANCELADO' AND x.suplente_id = ${alc.propio}
      AND x.fecha <= ${hoyEnCordoba()} AND now() <= x.fin + make_interval(hours => ${plazo})))`;
}

const edadSql = sql<
  number | null
>`date_part('year', age(${hoyEnCordoba()}, pe.fecha_nacimiento))::int`;

export async function listarPacientesDai(
  db: Db,
  texto: string | undefined,
  alc: AlcanceAsignaciones,
): Promise<PacienteDaiListado[]> {
  const plazo = await plazoHoras(db);
  let q = db
    .selectFrom('persona as pe')
    .innerJoin('paciente as pa', 'pa.persona_id', 'pe.id')
    .select([
      'pe.id',
      'pe.nombre',
      'pe.apellido',
      edadSql.as('edad'),
      sql<string[]>`ARRAY(SELECT DISTINCT i.nombre FROM asignacion_dai a
        JOIN institucion i ON i.id = a.institucion_id
        WHERE a.paciente_id = pe.id AND a.estado <> 'CERRADA' ORDER BY i.nombre)`.as(
        'instituciones',
      ),
    ])
    .where(pacientesVisiblesSql(alc, plazo));
  if (texto) {
    const p = `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
    q = q.where((eb) => eb.or([eb('pe.nombre', 'ilike', p), eb('pe.apellido', 'ilike', p)]));
  }
  const filas = await q.orderBy('pe.apellido').orderBy('pe.nombre').limit(200).execute();
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    apellido: f.apellido,
    edad: f.edad,
    instituciones: f.instituciones,
  }));
}

/** P3: nombre, edad, institución, cronograma y vínculos que reciben avisos. Sin historial ni documento. */
export async function obtenerPacienteDai(
  db: Db,
  id: string,
  alc: AlcanceAsignaciones,
): Promise<PacienteDaiDetalle> {
  const plazo = await plazoHoras(db);
  const p = await db
    .selectFrom('persona as pe')
    .innerJoin('paciente as pa', 'pa.persona_id', 'pe.id')
    .select([
      'pe.id',
      'pe.nombre',
      'pe.apellido',
      edadSql.as('edad'),
      pacientesVisiblesSql(alc, plazo).as('visible'),
    ])
    .where('pe.id', '=', id)
    .executeTakeFirst();
  if (!p) throw noEncontrado('No se encontró el paciente');
  if (!p.visible) throw prohibido();

  let asig = db
    .selectFrom('asignacion_dai as a')
    .innerJoin('institucion as i', 'i.id', 'a.institucion_id')
    .select([
      'a.id',
      'a.desde',
      'a.hasta',
      'a.estado',
      'i.id as institucion_id',
      'i.nombre as institucion_nombre',
      sql<string | null>`(SELECT pe2.apellido || ', ' || pe2.nombre FROM tramo_asignacion t
        JOIN persona pe2 ON pe2.id = t.profesional_id
        WHERE t.asignacion_id = a.id AND (t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()})
        ORDER BY t.desde LIMIT 1)`.as('dai_nombre'),
      sql<string | null>`(SELECT t.profesional_id FROM tramo_asignacion t
        WHERE t.asignacion_id = a.id AND (t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()})
        ORDER BY t.desde LIMIT 1)`.as('dai_id'),
    ])
    .where('a.paciente_id', '=', id);
  if (alc !== 'todos') {
    const propio = alc.propio;
    asig = asig.where((eb) =>
      eb.or([
        eb(asignacionVisibleSql(alc), '=', true),
        ...(propio
          ? [
              eb(
                sql<boolean>`EXISTS (SELECT 1 FROM acompanamiento x WHERE x.asignacion_id = a.id
                  AND x.estado <> 'CANCELADO' AND x.suplente_id = ${propio}
                  AND x.fecha <= ${hoyEnCordoba()} AND now() <= x.fin + make_interval(hours => ${plazo}))`,
                '=',
                true,
              ),
            ]
          : []),
      ]),
    );
  }
  const asignaciones = await asig.orderBy('a.desde', 'desc').execute();
  const cronogramas = asignaciones.length
    ? await db
        .selectFrom('cronograma_asignacion as c')
        .innerJoin('asignacion_dai as a', 'a.id', 'c.asignacion_id')
        .select(['c.asignacion_id', 'c.dia_semana', 'c.minuto_desde', 'c.minuto_hasta'])
        .where(
          'c.asignacion_id',
          'in',
          asignaciones.map((a) => a.id),
        )
        .where('c.anulada_en', 'is', null)
        .where(
          sql<boolean>`c.vigente_desde <= least(greatest(${hoyEnCordoba()}, a.desde), coalesce(a.hasta, 'infinity'::date))
            AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= least(greatest(${hoyEnCordoba()}, a.desde), coalesce(a.hasta, 'infinity'::date)))`,
        )
        .orderBy('c.dia_semana')
        .orderBy('c.minuto_desde')
        .execute()
    : [];
  const vinculos = await db
    .selectFrom('vinculo_paciente as v')
    .innerJoin('persona as pv', 'pv.id', 'v.persona_id')
    .select(['pv.nombre', 'pv.apellido', 'pv.telefono', 'v.tipo_vinculo'])
    .where('v.paciente_id', '=', id)
    .where('v.recibe_avisos', '=', true)
    .where(
      sql<boolean>`v.desde <= ${hoyEnCordoba()} AND (v.hasta IS NULL OR v.hasta >= ${hoyEnCordoba()})`,
    )
    .orderBy('pv.apellido')
    .execute();
  const instituciones = [
    ...new Set(asignaciones.filter((a) => a.estado !== 'CERRADA').map((a) => a.institucion_nombre)),
  ];

  return {
    id: p.id,
    nombre: p.nombre,
    apellido: p.apellido,
    edad: p.edad,
    instituciones,
    asignaciones: asignaciones.map((a): AsignacionDelPaciente => ({
      id: a.id,
      institucion: { id: a.institucion_id, nombre: a.institucion_nombre },
      dai: a.dai_id && a.dai_nombre ? { id: a.dai_id, nombre: a.dai_nombre } : null,
      desde: aFechaIso(a.desde as unknown as string),
      hasta: aFechaIso(a.hasta as unknown as string | null),
      estado: a.estado,
      franjas: cronogramas
        .filter((c) => c.asignacion_id === a.id)
        .map((c) => ({
          diaSemana: c.dia_semana,
          desde: horaDeMinutos(c.minuto_desde),
          hasta: horaDeMinutos(c.minuto_hasta),
        })),
    })),
    vinculos: vinculos.map((v) => ({
      nombre: `${v.apellido}, ${v.nombre}`,
      relacion: v.tipo_vinculo,
      telefono: v.telefono,
    })),
  };
}

// ---------------------------------------------------------------- D4 · celular y sin conexión

async function horasSinConexion(db: Db): Promise<number> {
  return Number(await leerParametro(db, 'dai_sin_conexion_vencimiento_horas', 12)) || 12;
}

/**
 * RNF-D01: las jornadas de hoy que cubre el usuario y las de días anteriores que todavía puede registrar.
 * Quien no tiene ficha DAI (el Líder, el Administrador) no tiene jornadas propias.
 */
export async function hoyDai(db: Db, c: ContextoAcompanamientos): Promise<HoyDai> {
  const [plazo, horas] = await Promise.all([plazoHoras(db), horasSinConexion(db)]);
  const fecha = (await sql<{ hoy: string }>`SELECT ${hoyEnCordoba()}::text AS hoy`.execute(db))
    .rows[0]!.hoy;
  if (!c.propio) return { fecha, jornadas: [], pendientes: [], horasSinConexion: horas };
  const filas = await base(db)
    .select([...columnas(c, plazo), 'x.llegada_en', 'x.salida_en'])
    .where('x.estado', '<>', 'CANCELADO')
    .where(sql<boolean>`${ocupanteSql} = ${c.propio}`)
    .where(
      sql<boolean>`(x.fecha = ${hoyEnCordoba()} OR (x.estado = 'PROGRAMADO' AND x.fecha < ${hoyEnCordoba()}
        AND now() <= x.fin + make_interval(hours => ${plazo})))`,
    )
    .orderBy('x.inicio')
    .orderBy('x.id')
    .limit(100)
    .execute();
  const items = filas.map((f): JornadaHoy => ({
    ...aAgenda(f as FilaAgenda),
    llegadaEn: f.llegada_en ? new Date(f.llegada_en).toISOString() : null,
    salidaEn: f.salida_en ? new Date(f.salida_en).toISOString() : null,
  }));
  return {
    fecha,
    jornadas: items.filter((j) => j.fecha === fecha),
    pendientes: items.filter((j) => j.fecha < fecha),
    horasSinConexion: horas,
  };
}

/** Margen para relojes de celular un poco adelantados. */
const TOLERANCIA_RELOJ_MS = 5 * 60_000;

const rechazo = (acompanamientoId: string, codigo: string, mensaje: string) =>
  ({ acompanamientoId, estado: 'RECHAZADO', codigo, mensaje }) as const;

/**
 * RNF-D02 · plan §6.4: aplica lo que el DAI registró sin señal. Cada ítem va en su propia transacción y
 * se responde por ítem. El servidor revalida quién registra y el plazo con su propia hora; las horas del
 * celular se aceptan si caen entre el comienzo del día de la jornada y ahora. Repetir un envío no
 * cambia nada (idempotente por jornada): lo ya registrado igual se da por aceptado.
 */
export async function sincronizar(
  db: Db,
  items: ItemSincronizacion[],
  c: ContextoAcompanamientos,
  actor: Actor,
): Promise<ResultadoSincronizacion[]> {
  const [plazo, horas] = await Promise.all([plazoHoras(db), horasSinConexion(db)]);
  const resultados: ResultadoSincronizacion[] = [];
  for (const item of items) {
    try {
      resultados.push(await sincronizarItem(db, item, c, actor, plazo, horas));
    } catch (err) {
      if (!(err instanceof ErrorApp)) throw err;
      resultados.push(
        rechazo(
          item.acompanamientoId,
          err.estado === 403 ? 'NO_AUTORIZADO' : err.codigo,
          err.estado === 403 ? 'No podés registrar esta jornada' : err.message,
        ),
      );
    }
  }
  return resultados;
}

async function sincronizarItem(
  db: Db,
  item: ItemSincronizacion,
  c: ContextoAcompanamientos,
  actor: Actor,
  plazo: number,
  horas: number,
): Promise<ResultadoSincronizacion> {
  const id = item.acompanamientoId;
  const ahora = Date.now();
  const dispositivo = new Date(item.horaDispositivo);
  if (ahora - dispositivo.getTime() > horas * 3_600_000)
    return rechazo(id, 'VENCIDO', `Pasaron más de ${horas} horas desde que se guardó sin señal`);
  if (dispositivo.getTime() > ahora + TOLERANCIA_RELOJ_MS)
    return rechazo(id, 'HORA_INVALIDA', 'La hora del celular está adelantada');

  return db.transaction().execute(async (trx) => {
    const e = await estadoDe(trx, id, c, plazo, true);
    exigirRegistrar(e);
    const valida = (iso: string | null | undefined) => {
      if (!iso) return null;
      const t = new Date(iso);
      if (t < e.inicioDia || t.getTime() > ahora + TOLERANCIA_RELOJ_MS) return undefined;
      return t;
    };
    const llegada = valida(item.llegadaEn);
    const salida = valida(item.salidaEn);
    if (llegada === undefined || salida === undefined)
      return rechazo(
        id,
        'HORA_INVALIDA',
        'La hora de llegada o salida no corresponde a la jornada',
      );
    if (item.resultado && e.estado === 'REGISTRADO' && e.resultado !== item.resultado)
      return rechazo(
        id,
        'YA_REGISTRADO',
        'La jornada ya tenía otro resultado: para cambiarlo, pedile al Líder que la corrija',
      );

    const nuevaLlegada = llegada && !e.llegadaEn ? llegada : null;
    const nuevaSalida = salida && !e.salidaEn ? salida : null;
    const registrar = item.resultado && e.estado === 'PROGRAMADO';
    const llegadaFinal = nuevaLlegada ?? e.llegadaEn;
    if (nuevaSalida && llegadaFinal && nuevaSalida < llegadaFinal)
      return rechazo(id, 'HORA_INVALIDA', 'La salida es anterior a la llegada');
    if (!nuevaLlegada && !nuevaSalida && !registrar)
      return { acompanamientoId: id, estado: 'ACEPTADO' };

    await trx
      .updateTable('acompanamiento')
      .set({
        ...(nuevaLlegada ? { llegada_en: nuevaLlegada } : {}),
        ...(nuevaSalida ? { salida_en: nuevaSalida } : {}),
        ...(registrar
          ? {
              estado: 'REGISTRADO',
              resultado: item.resultado!,
              registrado_por: usuarioDe_(actor),
              registrado_en: sql<Date>`now()`,
              ...(await copiaDeCobertura(trx, e.pacienteId, e.inicio)),
            }
          : {}),
        sin_conexion: true,
        hora_dispositivo: dispositivo,
      })
      .where('id', '=', id)
      .execute();
    const auditoria = (accion: AccionAuditoria, detalle: Record<string, unknown> = {}) =>
      auditar(trx, {
        accion,
        actor,
        recurso: RECURSOS.DAI_ACOMPANAMIENTOS,
        recursoId: id,
        pacienteId: e.pacienteId,
        detalle: { ...detalle, sinConexion: true },
      });
    if (nuevaLlegada) await auditoria('ACOMPANAMIENTO_LLEGADA');
    if (nuevaSalida) await auditoria('ACOMPANAMIENTO_SALIDA');
    if (registrar)
      await auditoria('ACOMPANAMIENTO_REGISTRADO', { resultado: item.resultado, campos: [] });
    return { acompanamientoId: id, estado: 'ACEPTADO' };
  });
}
