import {
  ACCION_JERARQUIA,
  ACCIONES_JERARQUIA,
  arbolDeEquipo,
  type AccionJerarquia,
  type CrearEquipoInput,
  type EquipoDetalle,
  type EquipoResumen,
  type IntegranteEquipo,
  type OrganigramaCentro,
  type PacienteSupervisado,
  type TipoEquipo,
} from '@ciep/shared';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado, prohibido } from '../../core/http/errores';
import { bloquearPaciente } from '../admisiones/admisiones.service';
import { notificar } from '../notificaciones/notificaciones.service';

/**
 * Etapa 8 · Equipos y jerarquía (RF-60 a RF-63, RN-19, RN-20). Criterios en D-050:
 * - El Líder (D-045) coordina todo su equipo por su rol; las acciones de RF-62 rigen para los demás
 *   superiores sobre quienes les reportan, directa o indirectamente, y nunca superan su rol (RN-20).
 * - Quitar un integrante marca `hasta`; archivar un equipo le quita efectos. Nada se borra.
 */

type Acciones = Record<AccionJerarquia, boolean>;

const accionesPorDefecto = (): Acciones =>
  Object.fromEntries(
    ACCIONES_JERARQUIA.map((a) => [a, ACCION_JERARQUIA[a].porDefecto]),
  ) as Acciones;

/** Acciones efectivas de cada equipo: lo configurado o, si no hay fila, el valor inicial. */
export async function accionesDeEquipos(
  db: Db,
  equipoIds: string[],
): Promise<Map<string, Acciones>> {
  const mapa = new Map(equipoIds.map((id) => [id, accionesPorDefecto()]));
  if (!equipoIds.length) return mapa;
  const filas = await db
    .selectFrom('accion_equipo')
    .select(['equipo_id', 'accion', 'permitida'])
    .where('equipo_id', 'in', equipoIds)
    .execute();
  for (const f of filas) {
    const acciones = mapa.get(f.equipo_id);
    if (acciones && f.accion in acciones) acciones[f.accion as AccionJerarquia] = f.permitida;
  }
  return mapa;
}

/**
 * RF-62: integrantes (fichas profesionales) que le reportan al usuario, directa o indirectamente, en
 * los equipos activos donde la acción está permitida. El rol se controla aparte (RN-20).
 */
export async function subordinadosCon(
  db: Db,
  usuarioId: string,
  accion: AccionJerarquia,
): Promise<{ profesionalId: string; equipoId: string }[]> {
  const propios = await db
    .selectFrom('integrante_equipo as i')
    .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
    .innerJoin('equipo as e', 'e.id', 'i.equipo_id')
    .select(['i.equipo_id', 'i.profesional_id'])
    .where('p.usuario_id', '=', usuarioId)
    .where('p.estado', '=', 'ACTIVO')
    .where('i.hasta', 'is', null)
    .where('e.estado', '=', 'ACTIVO')
    .execute();
  if (!propios.length) return [];
  const acciones = await accionesDeEquipos(
    db,
    propios.map((f) => f.equipo_id),
  );
  const habilitados = propios.filter((f) => acciones.get(f.equipo_id)?.[accion]);
  if (!habilitados.length) return [];
  const raices = sql.join(
    habilitados.map((f) => sql`(${f.equipo_id}::uuid, ${f.profesional_id}::uuid)`),
  );
  const filas = await sql<{ profesional_id: string; equipo_id: string }>`
    WITH RECURSIVE raiz (equipo_id, profesional_id) AS (VALUES ${raices}),
    abajo (equipo_id, profesional_id, n) AS (
      SELECT i.equipo_id, i.profesional_id, 1
      FROM integrante_equipo i
      JOIN raiz r ON r.equipo_id = i.equipo_id AND r.profesional_id = i.superior_id
      WHERE i.hasta IS NULL
      UNION
      SELECT i.equipo_id, i.profesional_id, a.n + 1
      FROM integrante_equipo i
      JOIN abajo a ON a.equipo_id = i.equipo_id AND a.profesional_id = i.superior_id
      WHERE i.hasta IS NULL AND a.n < 50
    )
    SELECT DISTINCT a.equipo_id, a.profesional_id
    FROM abajo a JOIN profesional p ON p.persona_id = a.profesional_id
    WHERE p.estado = 'ACTIVO'`.execute(db);
  return filas.rows.map((f) => ({ profesionalId: f.profesional_id, equipoId: f.equipo_id }));
}

/** Pacientes con asignación vigente a los profesionales indicados (sin archivados). */
async function asignadosA(db: Db, profesionalIds: string[]) {
  if (!profesionalIds.length) return [];
  return db
    .selectFrom('asignacion_paciente as a')
    .innerJoin('paciente as pa', 'pa.persona_id', 'a.paciente_id')
    .innerJoin('persona as p', 'p.id', 'a.paciente_id')
    .innerJoin('persona as pp', 'pp.id', 'a.profesional_id')
    .select([
      'a.paciente_id',
      'a.profesional_id',
      'p.nombre',
      'p.apellido',
      'pp.nombre as profNombre',
      'pp.apellido as profApellido',
    ])
    .where('a.profesional_id', 'in', profesionalIds)
    .where('a.hasta', 'is', null)
    .where('pa.archivado_en', 'is', null)
    .orderBy('p.apellido')
    .orderBy('p.nombre')
    .execute();
}

/** RF-62 "ver sus evolutivas" (y escribir, si está permitido): pacientes alcanzados por la jerarquía. */
export async function pacientesPorJerarquia(
  db: Db,
  usuarioId: string,
  accion: AccionJerarquia,
): Promise<string[]> {
  const subs = await subordinadosCon(db, usuarioId, accion);
  const filas = await asignadosA(
    db,
    subs.map((s) => s.profesionalId),
  );
  return [...new Set(filas.map((f) => f.paciente_id))];
}

/** Lista de supervisión para un superior (datos mínimos). `permisos` aplica RN-20. */
export async function pacientesSupervisados(
  db: Db,
  usuarioId: string,
  permisos: { verHistorial: boolean; reasignar: boolean },
): Promise<PacienteSupervisado[]> {
  const ver = permisos.verHistorial ? await subordinadosCon(db, usuarioId, 'VER_EVOLUTIVAS') : [];
  const reas = permisos.reasignar
    ? await subordinadosCon(db, usuarioId, 'REASIGNAR_PACIENTES')
    : [];
  const profesionales = [...new Set([...ver, ...reas].map((s) => s.profesionalId))];
  const equipoDe = new Map([...ver, ...reas].map((s) => [s.profesionalId, s.equipoId]));
  const verIds = new Set(ver.map((s) => s.profesionalId));
  const reasIds = new Set(reas.map((s) => s.profesionalId));
  return (await asignadosA(db, profesionales)).map((f) => ({
    pacienteId: f.paciente_id,
    nombre: f.nombre,
    apellido: f.apellido,
    profesionalId: f.profesional_id,
    profesional: `${f.profNombre} ${f.profApellido}`,
    equipoId: equipoDe.get(f.profesional_id)!,
    verHistorial: verIds.has(f.profesional_id),
    reasignar: reasIds.has(f.profesional_id),
  }));
}

/**
 * Pacientes que el usuario puede reasignar dentro del equipo (RF-62): todos los de sus integrantes si
 * tiene admisiones con alcance "todos" o lidera el equipo; si no, los de quienes le reportan con la
 * acción permitida. La ruta exige editar admisiones (RN-20).
 */
export async function pacientesReasignables(
  db: Db,
  equipoId: string,
  usuarioId: string,
  alcanceAdmisiones: 'todos' | 'propio',
): Promise<PacienteSupervisado[]> {
  let desde: string[];
  if (alcanceAdmisiones === 'todos' || (await lideraEquipo(db, usuarioId, equipoId))) {
    desde = (
      await db
        .selectFrom('integrante_equipo as i')
        .innerJoin('equipo as e', 'e.id', 'i.equipo_id')
        .select('i.profesional_id')
        .where('i.equipo_id', '=', equipoId)
        .where('i.hasta', 'is', null)
        .where('e.estado', '=', 'ACTIVO')
        .execute()
    ).map((f) => f.profesional_id);
  } else {
    desde = (await subordinadosCon(db, usuarioId, 'REASIGNAR_PACIENTES'))
      .filter((s) => s.equipoId === equipoId)
      .map((s) => s.profesionalId);
  }
  return (await asignadosA(db, desde)).map((f) => ({
    pacienteId: f.paciente_id,
    nombre: f.nombre,
    apellido: f.apellido,
    profesionalId: f.profesional_id,
    profesional: `${f.profNombre} ${f.profApellido}`,
    equipoId,
    verHistorial: false,
    reasignar: true,
  }));
}

export async function lideraEquipo(db: Db, usuarioId: string, equipoId: string): Promise<boolean> {
  const fila = await db
    .selectFrom('integrante_equipo as i')
    .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
    .select('i.profesional_id')
    .where('i.equipo_id', '=', equipoId)
    .where('i.es_lider', '=', true)
    .where('i.hasta', 'is', null)
    .where('p.usuario_id', '=', usuarioId)
    .where('p.estado', '=', 'ACTIVO')
    .executeTakeFirst();
  return !!fila;
}

/** Usuarios de los integrantes vigentes de un equipo activo. */
export async function usuariosDelEquipo(db: Db, equipoId: string): Promise<string[]> {
  const filas = await db
    .selectFrom('integrante_equipo as i')
    .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
    .innerJoin('equipo as e', 'e.id', 'i.equipo_id')
    .innerJoin('usuario as u', 'u.id', 'p.usuario_id')
    .select('u.id')
    .where('i.equipo_id', '=', equipoId)
    .where('i.hasta', 'is', null)
    .where('e.estado', '=', 'ACTIVO')
    .where('p.estado', '=', 'ACTIVO')
    .where('u.estado', '=', 'ACTIVO')
    .execute();
  return filas.map((f) => f.id);
}

/** Equipos activos donde el usuario es integrante vigente. */
export async function equiposDelUsuario(db: Db, usuarioId: string): Promise<string[]> {
  const filas = await db
    .selectFrom('integrante_equipo as i')
    .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
    .innerJoin('equipo as e', 'e.id', 'i.equipo_id')
    .select('i.equipo_id')
    .where('p.usuario_id', '=', usuarioId)
    .where('p.estado', '=', 'ACTIVO')
    .where('i.hasta', 'is', null)
    .where('e.estado', '=', 'ACTIVO')
    .execute();
  return filas.map((f) => f.equipo_id);
}

// ---- consultas

export async function listarEquipos(
  db: Db,
  usuarioId: string,
  archivados: boolean,
): Promise<EquipoResumen[]> {
  const filas = await db
    .selectFrom('equipo as e')
    .select((eb) => [
      'e.id',
      'e.nombre',
      'e.tipo',
      'e.descripcion',
      'e.estado',
      eb
        .selectFrom('integrante_equipo as i')
        .innerJoin('persona as p', 'p.id', 'i.profesional_id')
        .select(sql<string>`p.nombre || ' ' || p.apellido`.as('n'))
        .whereRef('i.equipo_id', '=', 'e.id')
        .where('i.es_lider', '=', true)
        .where('i.hasta', 'is', null)
        .limit(1)
        .as('lider'),
      eb
        .selectFrom('integrante_equipo as i')
        .select(sql<number>`count(*)::int`.as('c'))
        .whereRef('i.equipo_id', '=', 'e.id')
        .where('i.hasta', 'is', null)
        .as('cantidad'),
      eb
        .exists(
          eb
            .selectFrom('integrante_equipo as i')
            .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
            .select('i.profesional_id')
            .whereRef('i.equipo_id', '=', 'e.id')
            .where('i.hasta', 'is', null)
            .where('p.usuario_id', '=', usuarioId),
        )
        .as('soy'),
    ])
    .where('e.estado', '=', archivados ? 'ARCHIVADO' : 'ACTIVO')
    .orderBy('e.nombre')
    .execute();
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    tipo: f.tipo as TipoEquipo,
    descripcion: f.descripcion,
    estado: f.estado as 'ACTIVO' | 'ARCHIVADO',
    lider: f.lider ?? null,
    cantidadIntegrantes: f.cantidad ?? 0,
    soyIntegrante: !!f.soy,
  }));
}

async function integrantesDe(db: Db, equipoId: string): Promise<IntegranteEquipo[]> {
  const filas = await db
    .selectFrom('integrante_equipo as i')
    .innerJoin('persona as p', 'p.id', 'i.profesional_id')
    .innerJoin('profesional as pr', 'pr.persona_id', 'i.profesional_id')
    .select((eb) => [
      'i.profesional_id',
      'pr.usuario_id',
      'pr.estado',
      'p.nombre',
      'p.apellido',
      'i.cargo',
      'i.superior_id',
      'i.es_lider',
      'i.desde',
      eb
        .selectFrom('profesional_especialidad as pe')
        .innerJoin('especialidad as es', 'es.id', 'pe.especialidad_id')
        .select(
          sql<string[]>`coalesce(array_agg(es.nombre::text ORDER BY es.nombre), '{}'::text[])`.as(
            'l',
          ),
        )
        .whereRef('pe.profesional_id', '=', 'i.profesional_id')
        .as('especialidades'),
    ])
    .where('i.equipo_id', '=', equipoId)
    .where('i.hasta', 'is', null)
    .orderBy('i.es_lider', 'desc')
    .orderBy('p.apellido')
    .orderBy('p.nombre')
    .execute();
  return filas.map((f) => ({
    profesionalId: f.profesional_id,
    usuarioId: f.usuario_id,
    nombre: f.nombre,
    apellido: f.apellido,
    especialidades: f.especialidades ?? [],
    cargo: f.cargo,
    superiorId: f.superior_id,
    esLider: f.es_lider,
    desde: f.desde.toISOString(),
    activo: f.estado === 'ACTIVO',
  }));
}

export async function detalleEquipo(
  db: Db,
  equipoId: string,
  usuarioId: string,
): Promise<Omit<EquipoDetalle, 'puede'>> {
  const e = await db.selectFrom('equipo').selectAll().where('id', '=', equipoId).executeTakeFirst();
  if (!e) throw noEncontrado('No se encontró el equipo');
  const integrantes = await integrantesDe(db, equipoId);
  const acciones = (await accionesDeEquipos(db, [equipoId])).get(equipoId)!;
  const lider = integrantes.find((i) => i.esLider);
  return {
    id: e.id,
    nombre: e.nombre,
    tipo: e.tipo as TipoEquipo,
    descripcion: e.descripcion,
    estado: e.estado as 'ACTIVO' | 'ARCHIVADO',
    lider: lider ? `${lider.nombre} ${lider.apellido}` : null,
    cantidadIntegrantes: integrantes.length,
    soyIntegrante: integrantes.some((i) => i.usuarioId === usuarioId),
    integrantes,
    acciones: ACCIONES_JERARQUIA.map((a) => ({
      accion: a,
      permitida: acciones[a],
      porDefecto: ACCION_JERARQUIA[a].porDefecto,
    })),
    creadoEn: e.creado_en.toISOString(),
  };
}

// ---- altas y cambios

async function validarNuevos(trx: Db, ids: string[]) {
  if (!ids.length) return;
  const validos = await trx
    .selectFrom('profesional')
    .select('persona_id')
    .where('persona_id', 'in', ids)
    .where('estado', '=', 'ACTIVO')
    .where('tipo', '!=', 'DAI')
    .execute();
  if (validos.length !== ids.length)
    throw new ErrorApp(
      409,
      'EQUIPO_INVALIDO',
      'Todos los integrantes deben ser profesionales activos de Centro',
    );
}

async function nombreLibre(trx: Db, nombre: string, salvo?: string) {
  let q = trx
    .selectFrom('equipo')
    .select('id')
    .where(sql<boolean>`lower(nombre) = lower(${nombre})`)
    .where('estado', '=', 'ACTIVO');
  if (salvo) q = q.where('id', '!=', salvo);
  if (await q.executeTakeFirst())
    throw new ErrorApp(409, 'EQUIPO_REPETIDO', 'Ya hay un equipo activo con ese nombre');
}

/** Aplica Líder y "reporta a" sobre los integrantes vigentes (RN-19 también lo controla la base). */
async function aplicarJerarquia(trx: Db, equipoId: string, datos: CrearEquipoInput) {
  await trx
    .updateTable('integrante_equipo')
    .set({ superior_id: null, es_lider: false })
    .where('equipo_id', '=', equipoId)
    .where('hasta', 'is', null)
    .execute();
  for (const i of datos.integrantes)
    await trx
      .updateTable('integrante_equipo')
      .set({ cargo: i.cargo, es_lider: i.profesionalId === datos.liderId })
      .where('equipo_id', '=', equipoId)
      .where('profesional_id', '=', i.profesionalId)
      .execute();
  for (const i of datos.integrantes.filter((x) => x.superiorId))
    await trx
      .updateTable('integrante_equipo')
      .set({ superior_id: i.superiorId })
      .where('equipo_id', '=', equipoId)
      .where('profesional_id', '=', i.profesionalId)
      .execute();
}

async function guardarAcciones(
  trx: Db,
  equipoId: string,
  acciones: Partial<Record<AccionJerarquia, boolean>>,
  usuarioId: string | null,
): Promise<AccionJerarquia[]> {
  const actuales = (await accionesDeEquipos(trx, [equipoId])).get(equipoId)!;
  const cambiadas = (Object.entries(acciones) as [AccionJerarquia, boolean][]).filter(
    ([a, v]) => actuales[a] !== v,
  );
  for (const [accion, permitida] of cambiadas)
    await trx
      .insertInto('accion_equipo')
      .values({ equipo_id: equipoId, accion, permitida, actualizada_por: usuarioId })
      .onConflict((oc) =>
        oc.columns(['equipo_id', 'accion']).doUpdateSet({
          permitida,
          actualizada_por: usuarioId,
          actualizada_en: sql<Date>`now()`,
        }),
      )
      .execute();
  return cambiadas.map(([a]) => a);
}

async function avisarAltas(trx: Db, equipoId: string, nombre: string, profesionalIds: string[]) {
  if (!profesionalIds.length) return;
  const usuarios = await trx
    .selectFrom('profesional')
    .select('usuario_id')
    .where('persona_id', 'in', profesionalIds)
    .where('usuario_id', 'is not', null)
    .execute();
  await notificar(trx, {
    usuarioIds: usuarios.map((u) => u.usuario_id!),
    tipo: 'EQUIPO_ALTA',
    titulo: `Te sumaron al equipo ${nombre}`.slice(0, 150),
    enlace: `/centro/equipos/${equipoId}`,
    recurso: 'equipos',
    recursoId: equipoId,
    clave: `equipo-alta:${randomUUID()}`,
  });
}

/** RF-60 a RF-62: crea el equipo con integrantes, Líder, jerarquía y acciones. */
export async function crearEquipo(
  db: Db,
  datos: CrearEquipoInput,
  actor: Actor,
): Promise<{ id: string }> {
  return db.transaction().execute(async (trx) => {
    await nombreLibre(trx, datos.nombre);
    await validarNuevos(
      trx,
      datos.integrantes.map((i) => i.profesionalId),
    );
    const e = await trx
      .insertInto('equipo')
      .values({
        nombre: datos.nombre,
        tipo: datos.tipo,
        descripcion: datos.descripcion,
        creado_por: actor.usuarioId!,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('integrante_equipo')
      .values(datos.integrantes.map((i) => ({ equipo_id: e.id, profesional_id: i.profesionalId })))
      .execute();
    await aplicarJerarquia(trx, e.id, datos);
    const acciones = await guardarAcciones(trx, e.id, datos.acciones, actor.usuarioId);
    await auditar(trx, {
      accion: 'EQUIPO_CREADO',
      actor,
      recurso: 'equipos',
      recursoId: e.id,
      detalle: {
        profesionalIds: datos.integrantes.map((i) => i.profesionalId),
        liderId: datos.liderId,
        acciones,
      },
    });
    await avisarAltas(
      trx,
      e.id,
      datos.nombre,
      datos.integrantes.map((i) => i.profesionalId),
    );
    return { id: e.id };
  });
}

/**
 * Edita el equipo completo. `soloJerarquia` (el Líder con alcance "propio"): cargos, "reporta a" y
 * acciones; nombre, tipo, integrantes y Líder quedan para quien tiene alcance "todos", porque sumar
 * integrantes amplía el alcance del Líder (D-045, D-050).
 */
export async function editarEquipo(
  db: Db,
  equipoId: string,
  datos: CrearEquipoInput,
  actor: Actor,
  soloJerarquia: boolean,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const e = await trx
      .selectFrom('equipo')
      .selectAll()
      .where('id', '=', equipoId)
      .forUpdate()
      .executeTakeFirst();
    if (!e) throw noEncontrado('No se encontró el equipo');
    if (e.estado !== 'ACTIVO')
      throw new ErrorApp(409, 'EQUIPO_ARCHIVADO', 'El equipo está archivado');
    const actuales = await trx
      .selectFrom('integrante_equipo')
      .select(['profesional_id', 'es_lider'])
      .where('equipo_id', '=', equipoId)
      .where('hasta', 'is', null)
      .execute();
    const antes = new Set(actuales.map((a) => a.profesional_id));
    const despues = new Set(datos.integrantes.map((i) => i.profesionalId));
    const agregados = [...despues].filter((id) => !antes.has(id));
    const quitados = [...antes].filter((id) => !despues.has(id));
    const liderAntes = actuales.find((a) => a.es_lider)?.profesional_id ?? null;
    const campos = (
      [
        ['nombre', e.nombre !== datos.nombre],
        ['tipo', e.tipo !== datos.tipo],
        ['descripcion', (e.descripcion ?? null) !== datos.descripcion],
      ] as const
    )
      .filter(([, cambio]) => cambio)
      .map(([c]) => c);
    if (
      soloJerarquia &&
      (campos.length || agregados.length || quitados.length || liderAntes !== datos.liderId)
    )
      throw prohibido(
        'SOLO_JERARQUIA',
        'Como Líder podés cambiar cargos, a quién reporta cada uno y las acciones; integrantes, Líder y nombre los cambia el Administrador',
      );
    if (campos.includes('nombre')) await nombreLibre(trx, datos.nombre, equipoId);
    await validarNuevos(trx, agregados);
    if (quitados.length) {
      await trx
        .updateTable('integrante_equipo')
        .set({ superior_id: null, es_lider: false })
        .where('equipo_id', '=', equipoId)
        .where('hasta', 'is', null)
        .execute();
      await trx
        .updateTable('integrante_equipo')
        .set({ hasta: sql<Date>`now()` })
        .where('equipo_id', '=', equipoId)
        .where('profesional_id', 'in', quitados)
        .execute();
    }
    if (agregados.length)
      await trx
        .insertInto('integrante_equipo')
        .values(agregados.map((id) => ({ equipo_id: equipoId, profesional_id: id })))
        .onConflict((oc) =>
          oc
            .columns(['equipo_id', 'profesional_id'])
            .doUpdateSet({ hasta: null, desde: sql<Date>`now()`, cargo: null }),
        )
        .execute();
    await aplicarJerarquia(trx, equipoId, datos);
    const acciones = await guardarAcciones(trx, equipoId, datos.acciones, actor.usuarioId);
    if (campos.length)
      await trx
        .updateTable('equipo')
        .set({
          nombre: datos.nombre,
          tipo: datos.tipo,
          descripcion: datos.descripcion,
          actualizado_en: sql<Date>`now()`,
        })
        .where('id', '=', equipoId)
        .execute();
    await auditar(trx, {
      accion: 'EQUIPO_EDITADO',
      actor,
      recurso: 'equipos',
      recursoId: equipoId,
      detalle: {
        campos,
        agregados,
        quitados,
        ...(liderAntes !== datos.liderId ? { liderId: datos.liderId } : {}),
        acciones,
      },
    });
    await avisarAltas(trx, equipoId, datos.nombre, agregados);
  });
}

/** Archivar quita los efectos del equipo (alcance del Líder, jerarquía, conversación); no borra nada. */
export async function archivarEquipo(db: Db, equipoId: string, actor: Actor): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const fila = await trx
      .updateTable('equipo')
      .set({
        estado: 'ARCHIVADO',
        archivado_en: sql<Date>`now()`,
        actualizado_en: sql<Date>`now()`,
      })
      .where('id', '=', equipoId)
      .where('estado', '=', 'ACTIVO')
      .returning('id')
      .executeTakeFirst();
    if (!fila) throw noEncontrado('No se encontró el equipo activo');
    await auditar(trx, {
      accion: 'EQUIPO_ARCHIVADO',
      actor,
      recurso: 'equipos',
      recursoId: equipoId,
    });
  });
}

/**
 * RF-62 "reasignar sus pacientes a otro integrante". Lo puede hacer quien tiene admisiones con alcance
 * "todos", el Líder del equipo o un superior del integrante con la acción permitida (RN-20: siempre con
 * permiso de editar admisiones en su rol, que verifica la ruta).
 */
export async function reasignarPaciente(
  db: Db,
  equipoId: string,
  d: { pacienteId: string; deProfesionalId: string; aProfesionalId: string },
  actor: Actor,
  alcanceAdmisiones: 'todos' | 'propio',
): Promise<{ asignacionId: string }> {
  const usuarioId = actor.usuarioId!;
  if (alcanceAdmisiones !== 'todos' && !(await lideraEquipo(db, usuarioId, equipoId))) {
    const subs = await subordinadosCon(db, usuarioId, 'REASIGNAR_PACIENTES');
    if (!subs.some((s) => s.equipoId === equipoId && s.profesionalId === d.deProfesionalId))
      throw prohibido();
  }
  return db.transaction().execute(async (trx) => {
    await bloquearPaciente(trx, d.pacienteId);
    const integrantes = await trx
      .selectFrom('integrante_equipo as i')
      .innerJoin('equipo as e', 'e.id', 'i.equipo_id')
      .innerJoin('profesional as p', 'p.persona_id', 'i.profesional_id')
      .select(['i.profesional_id', 'p.estado', 'p.tipo', 'p.usuario_id'])
      .where('i.equipo_id', '=', equipoId)
      .where('e.estado', '=', 'ACTIVO')
      .where('i.hasta', 'is', null)
      .where('i.profesional_id', 'in', [d.deProfesionalId, d.aProfesionalId])
      .execute();
    const destino = integrantes.find((i) => i.profesional_id === d.aProfesionalId);
    if (!integrantes.some((i) => i.profesional_id === d.deProfesionalId) || !destino)
      throw new ErrorApp(
        409,
        'FUERA_DEL_EQUIPO',
        'Los dos profesionales tienen que integrar el equipo',
      );
    if (destino.estado !== 'ACTIVO' || destino.tipo === 'DAI')
      throw new ErrorApp(409, 'PROFESIONAL_INVALIDO', 'Elegí un profesional activo de Centro');
    const anterior = await trx
      .selectFrom('asignacion_paciente as a')
      .innerJoin('paciente as pa', 'pa.persona_id', 'a.paciente_id')
      .select(['a.id', 'a.equipo_id'])
      .where('a.paciente_id', '=', d.pacienteId)
      .where('a.profesional_id', '=', d.deProfesionalId)
      .where('a.hasta', 'is', null)
      .where('pa.archivado_en', 'is', null)
      .executeTakeFirst();
    if (!anterior) throw noEncontrado('No se encontró la asignación vigente');
    const duplicada = await trx
      .selectFrom('asignacion_paciente')
      .select('id')
      .where('paciente_id', '=', d.pacienteId)
      .where('profesional_id', '=', d.aProfesionalId)
      .where('hasta', 'is', null)
      .executeTakeFirst();
    if (duplicada)
      throw new ErrorApp(409, 'ASIGNACION_DUPLICADA', 'Ese profesional ya está asignado');
    await trx
      .updateTable('asignacion_paciente')
      .set({ hasta: sql<Date>`now()` })
      .where('id', '=', anterior.id)
      .execute();
    const nueva = await trx
      .insertInto('asignacion_paciente')
      .values({
        paciente_id: d.pacienteId,
        profesional_id: d.aProfesionalId,
        responsable_id: usuarioId,
        equipo_id: anterior.equipo_id,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await auditar(trx, {
      accion: 'PACIENTE_REASIGNADO',
      actor,
      recurso: 'admisiones',
      recursoId: nueva.id,
      pacienteId: d.pacienteId,
      detalle: {
        equipoId,
        deProfesionalId: d.deProfesionalId,
        aProfesionalId: d.aProfesionalId,
        asignacionAnteriorId: anterior.id,
      },
    });
    if (destino.usuario_id)
      await notificar(trx, {
        usuarioIds: [destino.usuario_id],
        tipo: 'PACIENTE_ASIGNADO',
        titulo: 'Te asignaron un paciente de tu equipo',
        enlace: `/centro/pacientes/${d.pacienteId}`,
        pacienteId: d.pacienteId,
        recurso: 'admisiones',
        recursoId: nueva.id,
        clave: `reasignacion:${nueva.id}`,
      });
    return { asignacionId: nueva.id };
  });
}

// ---- organigrama (RF-63, D-046 #4)

const NIVELES = ['ADMINISTRADOR', 'DIRECCION'] as const;
const EN_EQUIPOS = ['PROFESIONAL_LIDER', 'PROFESIONAL'];

export async function organigramaCentro(db: Db): Promise<OrganigramaCentro> {
  const usuarios = await db
    .selectFrom('acceso_usuario as au')
    .innerJoin('portal as po', 'po.id', 'au.portal_id')
    .innerJoin('rol as r', 'r.id', 'au.rol_id')
    .innerJoin('usuario as u', 'u.id', 'au.usuario_id')
    .select(['u.id', 'u.nombre', 'u.apellido', 'r.codigo', 'r.nombre as rol'])
    .where('po.codigo', '=', 'CENTRO')
    .where('u.estado', '=', 'ACTIVO')
    .orderBy('u.apellido')
    .orderBy('u.nombre')
    .execute();
  const personas = (filtro: (codigo: string) => boolean) =>
    usuarios
      .filter((u) => filtro(u.codigo))
      .map((u) => ({ usuarioId: u.id, nombre: `${u.nombre} ${u.apellido}` }));
  const niveles = NIVELES.map((codigo) => ({
    rol: usuarios.find((u) => u.codigo === codigo)?.rol ?? codigo,
    personas: personas((c) => c === codigo),
  })).filter((n) => n.personas.length);
  const otros = [
    ...new Set(
      usuarios
        .filter(
          (u) =>
            !(NIVELES as readonly string[]).includes(u.codigo) && !EN_EQUIPOS.includes(u.codigo),
        )
        .map((u) => u.codigo),
    ),
  ];
  const aparte = otros.map((codigo) => ({
    rol: usuarios.find((u) => u.codigo === codigo)!.rol,
    personas: personas((c) => c === codigo),
  }));

  const equiposActivos = await db
    .selectFrom('equipo')
    .select(['id', 'nombre', 'tipo'])
    .where('estado', '=', 'ACTIVO')
    .orderBy('nombre')
    .execute();
  const equipos = [];
  for (const e of equiposActivos) {
    const integrantes = (await integrantesDe(db, e.id)).filter((i) => i.activo);
    equipos.push({
      id: e.id,
      nombre: e.nombre,
      tipo: e.tipo as TipoEquipo,
      arbol: arbolDeEquipo(integrantes),
    });
  }
  const sinEquipo = await db
    .selectFrom('profesional as pr')
    .innerJoin('persona as p', 'p.id', 'pr.persona_id')
    .select(['pr.persona_id', 'p.nombre', 'p.apellido'])
    .where('pr.estado', '=', 'ACTIVO')
    .where('pr.tipo', '!=', 'DAI')
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('integrante_equipo as i')
            .innerJoin('equipo as e', 'e.id', 'i.equipo_id')
            .select('i.profesional_id')
            .whereRef('i.profesional_id', '=', 'pr.persona_id')
            .where('i.hasta', 'is', null)
            .where('e.estado', '=', 'ACTIVO'),
        ),
      ),
    )
    .orderBy('p.apellido')
    .orderBy('p.nombre')
    .execute();
  return {
    niveles,
    equipos,
    sinEquipo: sinEquipo.map((p) => ({
      profesionalId: p.persona_id,
      nombre: `${p.nombre} ${p.apellido}`,
    })),
    aparte,
  };
}
