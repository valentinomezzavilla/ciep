import type {
  crearEntradaSchema,
  editarEntradaSchema,
  guardarPlanSchema,
  historialQuerySchema,
} from '@ciep/shared';
import {
  enCordoba,
  type AccesoEmergenciaVigente,
  type ContenidoPlan,
  type EntradaHistorial,
  type HistorialPaciente,
  type ItemCronologia,
  type ModoAccesoClinico,
  type PacienteParaEmergencia,
  type PlanTerapeutico,
  type SesionSinEvolutiva,
  type TipoEntrada,
  type VersionEntrada,
  type VersionPlan,
  normalizarDocumento,
} from '@ciep/shared';
import { sql } from 'kysely';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { CifradorClinico } from '../../core/crypto/clinico';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { hoyEnCordoba } from '../../core/time';
import { listarAdjuntos } from '../adjuntos/adjuntos.service';

/**
 * Historial clínico (Etapa 6, RF-30 a RF-37). Las entradas (evolutivas e informes) y el plan
 * terapéutico se guardan como versiones cifradas (D-048): editar agrega una versión y nada se borra
 * (RN-08 con D-046 #8, RN-18). El acceso lo resuelve `acceso.ts`; acá solo están las reglas del dato.
 */

const conflicto = (codigo: string, mensaje: string) => new ErrorApp(409, codigo, mensaje);
const ZONA = sql.lit('America/Argentina/Cordoba');

/** D-048: el contexto ata cada contenido cifrado a su fila y su número de versión. */
const contextoEntrada = (id: string, numero: number) => `entrada:${id}:${numero}`;
const contextoPlan = (id: string, numero: number) => `plan:${id}:${numero}`;

interface ContenidoEntrada {
  titulo: string | null;
  texto: string;
}

/** Ficha profesional vinculada al usuario: quien escribe en el historial firma con ella (RF-30). */
export async function fichaDeUsuario(db: Db, usuarioId: string): Promise<string | null> {
  const p = await db
    .selectFrom('profesional')
    .select('persona_id')
    .where('usuario_id', '=', usuarioId)
    .executeTakeFirst();
  return p?.persona_id ?? null;
}

async function exigirFicha(db: Db, usuarioId: string) {
  const ficha = await fichaDeUsuario(db, usuarioId);
  if (!ficha)
    throw new ErrorApp(
      403,
      'SIN_FICHA_PROFESIONAL',
      'Para escribir en el historial tu usuario tiene que estar vinculado a una ficha profesional',
    );
  return ficha;
}

/** Bloquea al paciente durante la escritura; un paciente archivado no recibe registros nuevos. */
async function bloquearPacienteActivo(trx: Db, pacienteId: string) {
  const p = await trx
    .selectFrom('paciente')
    .select('archivado_en')
    .where('persona_id', '=', pacienteId)
    .forUpdate()
    .executeTakeFirst();
  if (!p) throw noEncontrado('No se encontró el paciente');
  if (p.archivado_en)
    throw conflicto(
      'PACIENTE_ARCHIVADO',
      'El paciente está archivado: reactivalo para modificarlo',
    );
}

export async function existePaciente(db: Db, pacienteId: string) {
  return !!(await db
    .selectFrom('paciente')
    .select('persona_id')
    .where('persona_id', '=', pacienteId)
    .executeTakeFirst());
}

// ---------------------------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------------------------

type CrearEntrada = z.infer<typeof crearEntradaSchema>;

/** RN-07: la sesión está finalizada, el paciente estuvo presente y escribe quien atendió. */
async function datosDeSesion(trx: Db, turnoId: string, pacienteId: string, ficha: string) {
  const s = await trx
    .selectFrom('turno as t')
    .innerJoin('turno_participante as tp', 'tp.turno_id', 't.id')
    .select([
      't.estado',
      't.especialidad_id',
      'tp.estado as participacion',
      'tp.asistencia',
      sql<string>`coalesce(t.profesional_atendio_id, t.profesional_id)`.as('atendio'),
      sql<string>`(t.inicio at time zone ${ZONA})::date::text`.as('fecha'),
    ])
    .where('t.id', '=', turnoId)
    .where('tp.paciente_id', '=', pacienteId)
    .executeTakeFirst();
  if (!s) throw noEncontrado('No se encontró la sesión del paciente');
  if (s.estado !== 'FINALIZADO')
    throw conflicto(
      'SESION_NO_FINALIZADA',
      'La evolutiva se carga cuando la sesión está finalizada',
    );
  if (s.participacion !== 'ACTIVO' || s.asistencia !== 'PRESENTE')
    throw conflicto(
      'PACIENTE_NO_PRESENTE',
      'Solo se carga evolutiva de un paciente presente en la sesión',
    );
  if (s.atendio !== ficha)
    throw new ErrorApp(
      403,
      'SOLO_QUIEN_ATENDIO',
      'La evolutiva la escribe el profesional que atendió la sesión',
    );
  return { fecha: s.fecha, especialidadId: s.especialidad_id };
}

async function especialidadDelInforme(trx: Db, ficha: string, especialidadId: string) {
  const ok = await trx
    .selectFrom('profesional_especialidad')
    .select('especialidad_id')
    .where('profesional_id', '=', ficha)
    .where('especialidad_id', '=', especialidadId)
    .executeTakeFirst();
  if (!ok)
    throw new ErrorApp(400, 'VALIDACION', 'Elegí una de tus especialidades', {
      especialidadId: 'No es una de tus especialidades',
    });
}

export async function crearEntrada(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  d: CrearEntrada,
  actor: Actor,
): Promise<{ id: string }> {
  const usuarioId = actor.usuarioId!;
  const ficha = await exigirFicha(db, usuarioId);
  const id = randomUUID();
  try {
    return await db.transaction().execute(async (trx) => {
      await bloquearPacienteActivo(trx, pacienteId);
      let fecha: string;
      let especialidadId: string | null;
      let turnoId: string | null = null;
      if (d.tipo === 'EVOLUTIVA') {
        const sesion = await datosDeSesion(trx, d.turnoId, pacienteId, ficha);
        const existe = await trx
          .selectFrom('entrada_clinica')
          .select('id')
          .where('turno_id', '=', d.turnoId)
          .where('paciente_id', '=', pacienteId)
          .where('tipo', '=', 'EVOLUTIVA')
          .where('archivada_en', 'is', null)
          .executeTakeFirst();
        if (existe)
          throw conflicto(
            'EVOLUTIVA_EXISTENTE',
            'La sesión ya tiene evolutiva de este paciente: editala',
          );
        fecha = sesion.fecha;
        especialidadId = sesion.especialidadId;
        turnoId = d.turnoId;
      } else {
        const { hoy } = await trx.selectNoFrom(hoyEnCordoba().as('hoy')).executeTakeFirstOrThrow();
        if (d.fecha > hoy)
          throw new ErrorApp(400, 'VALIDACION', 'La fecha no puede ser futura', {
            fecha: 'No puede ser futura',
          });
        if (d.especialidadId) await especialidadDelInforme(trx, ficha, d.especialidadId);
        fecha = d.fecha;
        especialidadId = d.especialidadId ?? null;
      }
      await trx
        .insertInto('entrada_clinica')
        .values({
          id,
          paciente_id: pacienteId,
          tipo: d.tipo,
          turno_id: turnoId,
          profesional_id: ficha,
          especialidad_id: especialidadId,
          fecha,
          version_actual: 1,
          creada_por: usuarioId,
        })
        .execute();
      const contenido: ContenidoEntrada = {
        titulo: d.tipo === 'INFORME' ? d.titulo : null,
        texto: d.texto,
      };
      await trx
        .insertInto('version_entrada')
        .values({
          entrada_id: id,
          numero: 1,
          contenido: cifrador.cifrarJson(contenido, contextoEntrada(id, 1)),
          autor_id: usuarioId,
        })
        .execute();
      await auditar(trx, {
        accion: 'ENTRADA_CLINICA_CREADA',
        actor,
        recurso: 'historial_clinico',
        recursoId: id,
        pacienteId,
        detalle: { tipo: d.tipo, ...(turnoId ? { turnoId } : {}) },
      });
      return { id };
    });
  } catch (err) {
    // Dos cargas simultáneas de la misma evolutiva: el índice único decide (RN-07).
    if ((err as { constraint?: string }).constraint === 'entrada_clinica_una_evolutiva')
      throw conflicto('EVOLUTIVA_EXISTENTE', 'La sesión ya tiene evolutiva de este paciente');
    throw err;
  }
}

/** RN-08 con D-046 #8: solo el autor, cuando quiera; nunca sobre una entrada archivada. */
async function bloquearEntradaDelAutor(trx: Db, pacienteId: string, id: string, actor: Actor) {
  const e = await trx
    .selectFrom('entrada_clinica')
    .select(['tipo', 'creada_por', 'archivada_en', 'version_actual'])
    .where('id', '=', id)
    .where('paciente_id', '=', pacienteId)
    .forUpdate()
    .executeTakeFirst();
  if (!e) throw noEncontrado('No se encontró la entrada del historial');
  if (e.creada_por !== actor.usuarioId)
    throw new ErrorApp(403, 'SOLO_EL_AUTOR', 'Solo quien escribió la entrada puede modificarla');
  if (e.archivada_en) throw conflicto('ENTRADA_ARCHIVADA', 'La entrada está archivada');
  return e;
}

export async function editarEntrada(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  id: string,
  d: z.infer<typeof editarEntradaSchema>,
  actor: Actor,
): Promise<{ version: number }> {
  return db.transaction().execute(async (trx) => {
    await bloquearPacienteActivo(trx, pacienteId);
    const e = await bloquearEntradaDelAutor(trx, pacienteId, id, actor);
    if (d.versionBase !== undefined && d.versionBase !== e.version_actual)
      throw conflicto(
        'VERSION_DESACTUALIZADA',
        'La entrada cambió mientras la editabas: recargala y volvé a intentar',
      );
    let titulo: string | null = null;
    if (e.tipo === 'INFORME') {
      if (d.titulo) titulo = d.titulo;
      else {
        const actual = await contenidoDeVersion(trx, cifrador, id, e.version_actual);
        titulo = actual.titulo;
      }
    }
    const numero = e.version_actual + 1;
    await trx
      .insertInto('version_entrada')
      .values({
        entrada_id: id,
        numero,
        contenido: cifrador.cifrarJson(
          { titulo, texto: d.texto } satisfies ContenidoEntrada,
          contextoEntrada(id, numero),
        ),
        autor_id: actor.usuarioId!,
        motivo: d.motivo ?? null,
      })
      .execute();
    await trx
      .updateTable('entrada_clinica')
      .set({ version_actual: numero, actualizada_en: sql<Date>`now()` })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'ENTRADA_CLINICA_EDITADA',
      actor,
      recurso: 'historial_clinico',
      recursoId: id,
      pacienteId,
      detalle: { version: numero },
    });
    return { version: numero };
  });
}

/** RN-18: borrado lógico con motivo. La entrada y sus versiones quedan en la base. */
export async function archivarEntrada(
  db: Db,
  pacienteId: string,
  id: string,
  motivo: string,
  actor: Actor,
) {
  await db.transaction().execute(async (trx) => {
    await bloquearPacienteActivo(trx, pacienteId);
    await bloquearEntradaDelAutor(trx, pacienteId, id, actor);
    await trx
      .updateTable('entrada_clinica')
      .set({
        archivada_en: sql<Date>`now()`,
        archivada_por: actor.usuarioId!,
        motivo_archivo: motivo,
      })
      .where('id', '=', id)
      .execute();
    await auditar(trx, {
      accion: 'ENTRADA_CLINICA_ARCHIVADA',
      actor,
      recurso: 'historial_clinico',
      recursoId: id,
      pacienteId,
    });
  });
}

async function contenidoDeVersion(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  numero: number,
): Promise<ContenidoEntrada> {
  const v = await db
    .selectFrom('version_entrada')
    .select('contenido')
    .where('entrada_id', '=', id)
    .where('numero', '=', numero)
    .executeTakeFirstOrThrow();
  return cifrador.descifrarJson<ContenidoEntrada>(v.contenido, contextoEntrada(id, numero));
}

/** RF-34: todas las versiones de una entrada, de la más nueva a la primera. */
export async function versionesDeEntrada(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  id: string,
): Promise<VersionEntrada[]> {
  const e = await db
    .selectFrom('entrada_clinica')
    .select('id')
    .where('id', '=', id)
    .where('paciente_id', '=', pacienteId)
    .executeTakeFirst();
  if (!e) throw noEncontrado('No se encontró la entrada del historial');
  const filas = await db
    .selectFrom('version_entrada as v')
    .innerJoin('usuario as u', 'u.id', 'v.autor_id')
    .select([
      'v.numero',
      'v.contenido',
      'v.creada_en',
      'v.motivo',
      sql<string>`(u.nombre || ' ' || u.apellido)`.as('autor'),
    ])
    .where('v.entrada_id', '=', id)
    .orderBy('v.numero', 'desc')
    .execute();
  return filas.map((f) => {
    const c = cifrador.descifrarJson<ContenidoEntrada>(f.contenido, contextoEntrada(id, f.numero));
    return {
      numero: f.numero,
      titulo: c.titulo,
      texto: c.texto,
      autor: f.autor,
      creadaEn: f.creada_en.toISOString(),
      motivo: f.motivo,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Cronología (RF-35)
// ---------------------------------------------------------------------------------------------

type FiltroHistorial = z.infer<typeof historialQuerySchema>;

async function entradasDelPaciente(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  f: FiltroHistorial,
  usuarioId: string,
): Promise<EntradaHistorial[]> {
  let q = db
    .selectFrom('entrada_clinica as e')
    .innerJoin('version_entrada as v', (j) =>
      j.onRef('v.entrada_id', '=', 'e.id').onRef('v.numero', '=', 'e.version_actual'),
    )
    .innerJoin('persona as pr', 'pr.id', 'e.profesional_id')
    .leftJoin('especialidad as es', 'es.id', 'e.especialidad_id')
    .leftJoin('turno as t', 't.id', 'e.turno_id')
    .select([
      'e.id',
      'e.tipo',
      sql<string>`e.fecha::text`.as('fecha'),
      'e.profesional_id',
      'pr.nombre',
      'pr.apellido',
      'e.especialidad_id',
      'es.nombre as especialidad',
      'e.turno_id',
      sql<string | null>`to_char(t.inicio at time zone ${ZONA}, 'HH24:MI')`.as('hora'),
      'e.version_actual',
      'v.contenido',
      'e.creada_en',
      'e.actualizada_en',
      'e.creada_por',
      'e.archivada_en',
      'e.motivo_archivo',
    ])
    .where('e.paciente_id', '=', pacienteId);
  if (f.desde) q = q.where(sql<boolean>`e.fecha >= ${f.desde}::date`);
  if (f.hasta) q = q.where(sql<boolean>`e.fecha <= ${f.hasta}::date`);
  if (f.profesionalId) q = q.where('e.profesional_id', '=', f.profesionalId);
  if (f.especialidadId) q = q.where('e.especialidad_id', '=', f.especialidadId);
  if (f.tipo === 'EVOLUTIVA' || f.tipo === 'INFORME') q = q.where('e.tipo', '=', f.tipo);
  if (f.incluirArchivadas !== '1') q = q.where('e.archivada_en', 'is', null);
  const filas = await q
    .orderBy('e.fecha', 'desc')
    .orderBy('e.creada_en', 'desc')
    .limit(1000)
    .execute();
  return filas.map((e) => {
    const c = cifrador.descifrarJson<ContenidoEntrada>(
      e.contenido,
      contextoEntrada(e.id, e.version_actual),
    );
    return {
      id: e.id,
      tipo: e.tipo as TipoEntrada,
      fecha: e.fecha,
      profesional: { id: e.profesional_id, nombre: e.nombre, apellido: e.apellido },
      especialidad:
        e.especialidad_id && e.especialidad
          ? { id: e.especialidad_id, nombre: e.especialidad }
          : null,
      turno: e.turno_id ? { id: e.turno_id, hora: e.hora ?? '' } : null,
      titulo: c.titulo,
      texto: c.texto,
      version: e.version_actual,
      creadaEn: e.creada_en.toISOString(),
      actualizadaEn: e.actualizada_en.toISOString(),
      esAutor: e.creada_por === usuarioId,
      archivada:
        e.archivada_en && e.motivo_archivo
          ? { en: e.archivada_en.toISOString(), motivo: e.motivo_archivo }
          : null,
      adjuntos: [],
    };
  });
}

/** RF-49: sesiones finalizadas de quien consulta, con el paciente presente y sin evolutiva. */
async function sesionesSinEvolutiva(
  db: Db,
  pacienteId: string,
  ficha: string,
): Promise<SesionSinEvolutiva[]> {
  const filas = await db
    .selectFrom('turno as t')
    .innerJoin('turno_participante as tp', 'tp.turno_id', 't.id')
    .innerJoin('tipo_turno as tt', 'tt.id', 't.tipo_turno_id')
    .select([
      't.id',
      'tt.nombre as tipo',
      sql<string>`(t.inicio at time zone ${ZONA})::date::text`.as('fecha'),
      sql<string>`to_char(t.inicio at time zone ${ZONA}, 'HH24:MI')`.as('hora'),
    ])
    .where('tp.paciente_id', '=', pacienteId)
    .where('tp.estado', '=', 'ACTIVO')
    .where('tp.asistencia', '=', 'PRESENTE')
    .where('t.estado', '=', 'FINALIZADO')
    .where(sql<boolean>`coalesce(t.profesional_atendio_id, t.profesional_id) = ${ficha}`)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('entrada_clinica as e')
            .select('e.id')
            .whereRef('e.turno_id', '=', 't.id')
            .whereRef('e.paciente_id', '=', 'tp.paciente_id')
            .where('e.archivada_en', 'is', null),
        ),
      ),
    )
    .orderBy('t.inicio', 'desc')
    .limit(20)
    .execute();
  return filas.map((f) => ({ turnoId: f.id, fecha: f.fecha, hora: f.hora, tipo: f.tipo }));
}

export async function historialDelPaciente(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  f: FiltroHistorial,
  ctx: {
    usuarioId: string;
    modo: ModoAccesoClinico;
    puedeCrear: boolean;
    verPlan: boolean;
  },
): Promise<HistorialPaciente> {
  const p = await db
    .selectFrom('paciente as pa')
    .innerJoin('persona as pe', 'pe.id', 'pa.persona_id')
    .select(['pe.id', 'pe.nombre', 'pe.apellido', 'pa.archivado_en'])
    .where('pa.persona_id', '=', pacienteId)
    .executeTakeFirst();
  if (!p) throw noEncontrado('No se encontró el paciente');

  const items: ItemCronologia[] = [];
  const quiereEntradas = !f.tipo || f.tipo === 'EVOLUTIVA' || f.tipo === 'INFORME';
  const quiereAdjuntos = !f.tipo || f.tipo === 'ADJUNTO';
  const entradas =
    quiereEntradas || quiereAdjuntos
      ? await entradasDelPaciente(db, cifrador, pacienteId, f, ctx.usuarioId)
      : [];
  const adjuntos = await listarAdjuntos(db, cifrador, pacienteId, ['CLINICO']);
  const visibles = adjuntos.filter((a) => f.incluirArchivadas === '1' || !a.archivado);
  const porEntrada = new Map(entradas.map((e) => [e.id, e]));
  if (quiereEntradas) {
    for (const a of visibles) if (a.entradaId) porEntrada.get(a.entradaId)?.adjuntos.push(a);
    for (const e of entradas) items.push({ clase: 'ENTRADA', fecha: e.fecha, entrada: e });
  }

  // Los adjuntos sueltos y los cambios del plan no tienen especialidad: ese filtro los deja afuera.
  // El de profesional se aplica por el usuario vinculado a esa ficha.
  let usuarioDelProfesional: string | null | undefined;
  if (f.profesionalId)
    usuarioDelProfesional =
      (
        await db
          .selectFrom('profesional')
          .select('usuario_id')
          .where('persona_id', '=', f.profesionalId)
          .executeTakeFirst()
      )?.usuario_id ?? null;
  const dentro = (fecha: string) =>
    (!f.desde || fecha >= f.desde) && (!f.hasta || fecha <= f.hasta);

  if (quiereAdjuntos && !f.especialidadId) {
    const sueltos = visibles.filter((a) => !a.entradaId);
    let deAutor: Set<string> | null = null;
    if (f.profesionalId) {
      const ids = usuarioDelProfesional
        ? await db
            .selectFrom('adjunto')
            .select('id')
            .where('paciente_id', '=', pacienteId)
            .where('registrado_por', '=', usuarioDelProfesional)
            .execute()
        : [];
      deAutor = new Set(ids.map((x) => x.id));
    }
    for (const a of sueltos) {
      const fecha = enCordoba(a.registradoEn).fecha;
      if (dentro(fecha) && (!deAutor || deAutor.has(a.id)))
        items.push({ clase: 'ADJUNTO', fecha, adjunto: a });
    }
  }

  if (ctx.verPlan && (!f.tipo || f.tipo === 'PLAN') && !f.especialidadId) {
    let q = db
      .selectFrom('version_plan as v')
      .innerJoin('plan_terapeutico as pl', 'pl.id', 'v.plan_id')
      .innerJoin('usuario as u', 'u.id', 'v.autor_id')
      .select([
        'v.numero',
        'v.creada_en',
        'v.motivo',
        sql<string>`(u.nombre || ' ' || u.apellido)`.as('autor'),
      ])
      .where('pl.paciente_id', '=', pacienteId);
    if (f.profesionalId) q = q.where('v.autor_id', '=', usuarioDelProfesional ?? randomUUID());
    for (const v of await q.orderBy('v.numero', 'desc').execute()) {
      const fecha = enCordoba(v.creada_en).fecha;
      if (dentro(fecha))
        items.push({
          clase: 'PLAN',
          fecha,
          plan: {
            numero: v.numero,
            autor: v.autor,
            creadaEn: v.creada_en.toISOString(),
            motivo: v.motivo,
          },
        });
    }
  }

  const momento = (i: ItemCronologia) =>
    i.clase === 'ENTRADA'
      ? i.entrada.creadaEn
      : i.clase === 'ADJUNTO'
        ? i.adjunto.registradoEn
        : i.plan.creadaEn;
  items.sort((a, b) =>
    a.fecha !== b.fecha ? (a.fecha < b.fecha ? 1 : -1) : momento(b).localeCompare(momento(a)),
  );

  const ficha = ctx.modo === 'emergencia' ? null : await fichaDeUsuario(db, ctx.usuarioId);
  let emergenciaVence: string | null = null;
  if (ctx.modo === 'emergencia') {
    const v = await db
      .selectFrom('acceso_emergencia')
      .select(sql<Date>`max(expira_en)`.as('vence'))
      .where('usuario_id', '=', ctx.usuarioId)
      .where('paciente_id', '=', pacienteId)
      .where(sql<boolean>`expira_en > now()`)
      .executeTakeFirst();
    emergenciaVence = v?.vence ? new Date(v.vence).toISOString() : null;
  }
  const activo = p.archivado_en === null;
  return {
    paciente: { id: p.id, nombre: p.nombre, apellido: p.apellido, archivado: !activo },
    modo: ctx.modo,
    emergenciaVence,
    items,
    sesionesSinEvolutiva:
      ficha && ctx.puedeCrear && activo ? await sesionesSinEvolutiva(db, pacienteId, ficha) : [],
    puede: {
      crear: Boolean(ficha) && ctx.puedeCrear && activo,
      exportar: ctx.modo !== 'emergencia',
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Plan terapéutico (RF-33)
// ---------------------------------------------------------------------------------------------

export async function idDePlan(db: Db, pacienteId: string): Promise<string | null> {
  const p = await db
    .selectFrom('plan_terapeutico')
    .select('id')
    .where('paciente_id', '=', pacienteId)
    .executeTakeFirst();
  return p?.id ?? null;
}

export async function obtenerPlan(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
): Promise<PlanTerapeutico | null> {
  const p = await db
    .selectFrom('plan_terapeutico as pl')
    .innerJoin('version_plan as v', (j) =>
      j.onRef('v.plan_id', '=', 'pl.id').onRef('v.numero', '=', 'pl.version_actual'),
    )
    .innerJoin('usuario as u', 'u.id', 'v.autor_id')
    .select([
      'pl.id',
      'pl.version_actual',
      sql<string | null>`pl.fecha_revision::text`.as('fecha_revision'),
      sql<boolean>`coalesce(pl.fecha_revision < ${hoyEnCordoba()}, false)`.as('vencida'),
      'pl.actualizado_en',
      'v.contenido',
      sql<string>`(u.nombre || ' ' || u.apellido)`.as('autor'),
    ])
    .where('pl.paciente_id', '=', pacienteId)
    .executeTakeFirst();
  if (!p) return null;
  const versiones = await db
    .selectFrom('version_plan as v')
    .innerJoin('usuario as u', 'u.id', 'v.autor_id')
    .select([
      'v.numero',
      'v.creada_en',
      'v.motivo',
      'v.admision_id',
      sql<string>`(u.nombre || ' ' || u.apellido)`.as('autor'),
    ])
    .where('v.plan_id', '=', p.id)
    .orderBy('v.numero', 'desc')
    .execute();
  const c = cifrador.descifrarJson<ContenidoPlan>(
    p.contenido,
    contextoPlan(p.id, p.version_actual),
  );
  return {
    id: p.id,
    version: p.version_actual,
    resumen: c.resumen,
    objetivos: c.objetivos,
    fechaRevision: p.fecha_revision,
    revisionVencida: p.vencida,
    actualizadoEn: p.actualizado_en.toISOString(),
    actualizadoPor: p.autor,
    versiones: versiones.map((v) => ({
      numero: v.numero,
      autor: v.autor,
      creadaEn: v.creada_en.toISOString(),
      motivo: v.motivo,
      admisionId: v.admision_id,
    })),
  };
}

export async function versionDePlan(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  numero: number,
): Promise<VersionPlan> {
  const v = await db
    .selectFrom('version_plan as v')
    .innerJoin('plan_terapeutico as pl', 'pl.id', 'v.plan_id')
    .innerJoin('usuario as u', 'u.id', 'v.autor_id')
    .select([
      'pl.id',
      'v.numero',
      'v.contenido',
      sql<string | null>`v.fecha_revision::text`.as('fecha_revision'),
      'v.creada_en',
      'v.motivo',
      'v.admision_id',
      sql<string>`(u.nombre || ' ' || u.apellido)`.as('autor'),
    ])
    .where('pl.paciente_id', '=', pacienteId)
    .where('v.numero', '=', numero)
    .executeTakeFirst();
  if (!v) throw noEncontrado('No se encontró esa versión del plan');
  const c = cifrador.descifrarJson<ContenidoPlan>(v.contenido, contextoPlan(v.id, v.numero));
  return {
    numero: v.numero,
    resumen: c.resumen,
    objetivos: c.objetivos,
    fechaRevision: v.fecha_revision,
    autor: v.autor,
    creadaEn: v.creada_en.toISOString(),
    motivo: v.motivo,
    admisionId: v.admision_id,
  };
}

/**
 * Agrega una versión al plan del paciente (lo crea si no existe). Corre dentro de la transacción de
 * quien llama, que ya bloqueó al paciente. Lo usa también el plan inicial de la admisión (Etapa 4).
 */
export async function agregarVersionPlan(
  trx: Db,
  cifrador: CifradorClinico,
  datos: {
    pacienteId: string;
    contenido: ContenidoPlan;
    fechaRevision: string | null;
    motivo: string | null;
    admisionId: string | null;
    versionBase?: number;
    actor: Actor;
  },
): Promise<{ planId: string; version: number }> {
  const autor = datos.actor.usuarioId!;
  let plan = await trx
    .selectFrom('plan_terapeutico')
    .select(['id', 'version_actual'])
    .where('paciente_id', '=', datos.pacienteId)
    .forUpdate()
    .executeTakeFirst();
  if (plan && datos.versionBase !== undefined && datos.versionBase !== plan.version_actual)
    throw conflicto(
      'VERSION_DESACTUALIZADA',
      'El plan cambió mientras lo editabas: recargalo y volvé a intentar',
    );
  const numero = plan ? plan.version_actual + 1 : 1;
  if (!plan) {
    plan = await trx
      .insertInto('plan_terapeutico')
      .values({
        paciente_id: datos.pacienteId,
        version_actual: 1,
        fecha_revision: datos.fechaRevision,
        creado_por: autor,
      })
      .returning(['id', 'version_actual'])
      .executeTakeFirstOrThrow();
  } else {
    await trx
      .updateTable('plan_terapeutico')
      .set({
        version_actual: numero,
        fecha_revision: datos.fechaRevision,
        actualizado_en: sql<Date>`now()`,
      })
      .where('id', '=', plan.id)
      .execute();
  }
  await trx
    .insertInto('version_plan')
    .values({
      plan_id: plan.id,
      numero,
      admision_id: datos.admisionId,
      contenido: cifrador.cifrarJson(datos.contenido, contextoPlan(plan.id, numero)),
      fecha_revision: datos.fechaRevision,
      autor_id: autor,
      motivo: datos.motivo,
    })
    .execute();
  await auditar(trx, {
    accion: 'PLAN_TERAPEUTICO_GUARDADO',
    actor: datos.actor,
    recurso: 'plan_terapeutico',
    recursoId: plan.id,
    pacienteId: datos.pacienteId,
    detalle: { version: numero, ...(datos.admisionId ? { admisionId: datos.admisionId } : {}) },
  });
  return { planId: plan.id, version: numero };
}

export async function guardarPlan(
  db: Db,
  cifrador: CifradorClinico,
  pacienteId: string,
  d: z.infer<typeof guardarPlanSchema>,
  actor: Actor,
) {
  return db.transaction().execute(async (trx) => {
    await bloquearPacienteActivo(trx, pacienteId);
    return agregarVersionPlan(trx, cifrador, {
      pacienteId,
      contenido: { resumen: d.resumen, objetivos: d.objetivos },
      fechaRevision: d.fechaRevision ?? null,
      motivo: d.motivo ?? null,
      admisionId: null,
      versionBase: d.versionBase,
      actor,
    });
  });
}

/** Plan inicial de una admisión: el resumen de la versión que la admisión registró. */
export async function planInicialDeAdmision(
  db: Db,
  cifrador: CifradorClinico,
  admisionId: string,
): Promise<{ contenido: string; registrado_en: Date; registrado_por: string } | null> {
  const v = await db
    .selectFrom('version_plan')
    .select(['plan_id', 'numero', 'contenido', 'creada_en', 'autor_id'])
    .where('admision_id', '=', admisionId)
    .executeTakeFirst();
  if (!v) return null;
  const c = cifrador.descifrarJson<ContenidoPlan>(v.contenido, contextoPlan(v.plan_id, v.numero));
  return { contenido: c.resumen, registrado_en: v.creada_en, registrado_por: v.autor_id };
}

/** Comando de legado (D-048): convierte un plan inicial en claro de la Etapa 4 en una versión cifrada. */
export async function migrarPlanInicialLegado(
  trx: Db,
  cifrador: CifradorClinico,
  fila: {
    admisionId: string;
    pacienteId: string;
    contenido: string;
    registradoPor: string;
    registradoEn: Date;
  },
) {
  let plan = await trx
    .selectFrom('plan_terapeutico')
    .select(['id', 'version_actual'])
    .where('paciente_id', '=', fila.pacienteId)
    .forUpdate()
    .executeTakeFirst();
  const numero = plan ? plan.version_actual + 1 : 1;
  if (!plan)
    plan = await trx
      .insertInto('plan_terapeutico')
      .values({
        paciente_id: fila.pacienteId,
        version_actual: 1,
        creado_por: fila.registradoPor,
        creado_en: fila.registradoEn,
      })
      .returning(['id', 'version_actual'])
      .executeTakeFirstOrThrow();
  await trx
    .insertInto('version_plan')
    .values({
      plan_id: plan.id,
      numero,
      admision_id: fila.admisionId,
      contenido: cifrador.cifrarJson(
        { resumen: fila.contenido, objetivos: [] } satisfies ContenidoPlan,
        contextoPlan(plan.id, numero),
      ),
      autor_id: fila.registradoPor,
      creada_en: fila.registradoEn,
      motivo: 'Plan inicial de la admisión (Etapa 4)',
    })
    .execute();
  await trx
    .updateTable('plan_terapeutico')
    .set({ version_actual: numero, actualizado_en: fila.registradoEn })
    .where('id', '=', plan.id)
    .execute();
}

// ---------------------------------------------------------------------------------------------
// Acceso de emergencia (RF-07, CU-13)
// ---------------------------------------------------------------------------------------------

/** CU-13 paso 1: busca por nombre o documento y devuelve solo lo mínimo para identificar. */
export async function buscarPacientesParaEmergencia(
  db: Db,
  q: string,
  excluir: string[],
): Promise<PacienteParaEmergencia[]> {
  const texto = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const documento = normalizarDocumento(q);
  let consulta = db
    .selectFrom('paciente as pa')
    .innerJoin('persona as pe', 'pe.id', 'pa.persona_id')
    .select(['pe.id', 'pe.nombre', 'pe.apellido', 'pe.documento_numero'])
    .where((eb) =>
      eb.or([
        eb('pe.nombre', 'ilike', texto),
        eb('pe.apellido', 'ilike', texto),
        eb(sql<string>`pe.nombre || ' ' || pe.apellido`, 'ilike', texto),
        eb(sql<string>`pe.apellido || ' ' || pe.nombre`, 'ilike', texto),
        ...(documento.length >= 3 ? [eb('pe.documento_numero', 'like', `%${documento}%`)] : []),
      ]),
    );
  if (excluir.length) consulta = consulta.where('pe.id', 'not in', excluir);
  const filas = await consulta.orderBy('pe.apellido').orderBy('pe.nombre').limit(20).execute();
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    apellido: f.apellido,
    documentoFinal: f.documento_numero ? f.documento_numero.slice(-3) : null,
  }));
}

export async function accesosDeEmergenciaVigentes(
  db: Db,
  usuarioId: string,
): Promise<AccesoEmergenciaVigente[]> {
  const filas = await db
    .selectFrom('acceso_emergencia as a')
    .innerJoin('persona as p', 'p.id', 'a.paciente_id')
    .select(['a.paciente_id', 'p.nombre', 'p.apellido', sql<Date>`max(a.expira_en)`.as('vence')])
    .where('a.usuario_id', '=', usuarioId)
    .where(sql<boolean>`a.expira_en > now()`)
    .groupBy(['a.paciente_id', 'p.nombre', 'p.apellido'])
    .orderBy('vence', 'desc')
    .execute();
  return filas.map((f) => ({
    pacienteId: f.paciente_id,
    nombre: f.nombre,
    apellido: f.apellido,
    venceEn: new Date(f.vence).toISOString(),
  }));
}
