import { randomUUID } from 'node:crypto';
import {
  CAMPOS_DE_CONTACTO,
  estadoDai,
  type ActualizarDaiInput,
  type CrearDaiInput,
  type CrearDocumentoDaiInput,
  type DaiDetalle,
  type DaiListado,
  type DocumentoDai,
  type EstadoDai,
  type ListarDaiQuery,
  type Pagina,
  type PerfilDaiInput,
  type ProfesionalSinPerfilDai,
  type TipoDocumentoDai,
} from '@ciep/shared';
import { sql, type Expression, type SqlBool } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { CifradorClinico } from '../../core/crypto/clinico';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { aFechaIso, hoyEnCordoba } from '../../core/time';
import { validarArchivo } from '../adjuntos/archivos';
import { leerParametro } from '../configuracion/configuracion.service';
import { validarZonas } from '../instituciones/instituciones.service';
import { notificar, usuariosConPermiso } from '../notificaciones/notificaciones.service';
import {
  actualizarPersona,
  CAMPOS_PERSONA,
  crearPersona,
  obtenerPersonaDatos,
  type CambiosPersona,
} from '../personas/personas.service';
import {
  obtenerDisponibilidad,
  validarEspecialidades,
} from '../profesionales/profesionales.service';

/**
 * Fase 2 · D1. Directorio DAI (RF-D01 a RF-D08). El DAI es un profesional con perfil extendido (AD-D02):
 * persona, especialidades y disponibilidad son los de la Fase 1; `perfil_dai` y `zona_dai` suman lo propio.
 * El estado se calcula (RN-D05). El domicilio exacto solo sale con permiso (RN-D15).
 */

const patron = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

/** Minutos semanales de disponibilidad (RF-11, compartida con el Centro: AD-D09). */
const minutosDisponiblesSql = sql<number>`coalesce((
  SELECT sum(d.minuto_hasta - d.minuto_desde) FROM disponibilidad d
  WHERE d.profesional_id = p.persona_id), 0)::int`;

/**
 * Minutos semanales comprometidos hoy (D2, RN-D05): franjas del cronograma vigentes hoy de las
 * asignaciones en las que el DAI tiene un tramo vigente hoy. Los tramos de una asignación no se
 * superponen, así que ninguna franja se cuenta dos veces.
 */
const minutosAsignadosSql = sql<number>`coalesce((
  SELECT sum(c.minuto_hasta - c.minuto_desde) FROM cronograma_asignacion c
  JOIN tramo_asignacion t ON t.asignacion_id = c.asignacion_id
  WHERE t.profesional_id = p.persona_id
    AND t.desde <= ${hoyEnCordoba()} AND (t.hasta IS NULL OR t.hasta >= ${hoyEnCordoba()})
    AND c.anulada_en IS NULL AND c.vigente_desde <= ${hoyEnCordoba()}
    AND (c.vigente_hasta IS NULL OR c.vigente_hasta >= ${hoyEnCordoba()})), 0)::int`;

/** RN-D05 en SQL, para poder filtrar y contar sin traer todo. */
// D-055: un profesional que volvió a trabajar solo en el Centro conserva el perfil, pero no está en el DAI.
const inactivoSql = sql<boolean>`(p.estado <> 'ACTIVO' OR pd.archivado_en IS NOT NULL OR p.tipo = 'CENTRO')`;
const estadoSql = sql<EstadoDai>`CASE
  WHEN ${inactivoSql} THEN 'INACTIVO'
  WHEN ${minutosAsignadosSql} <= 0 THEN 'DISPONIBLE'
  WHEN ${minutosAsignadosSql} >= ${minutosDisponiblesSql} THEN 'ASIGNADO'
  ELSE 'PARCIAL' END`;

const documentacionVencidaSql = sql<boolean>`EXISTS (
  SELECT 1 FROM documento_dai dd WHERE dd.profesional_id = p.persona_id
    AND dd.archivado_en IS NULL AND dd.vence_el < ${hoyEnCordoba()})`;
const tieneZonasSql = sql<boolean>`EXISTS (
  SELECT 1 FROM zona_dai zd JOIN zona z ON z.id = zd.zona_id
  WHERE zd.profesional_id = p.persona_id AND z.activa)`;
const edadSql = sql<
  number | null
>`date_part('year', age(${hoyEnCordoba()}, pe.fecha_nacimiento))::int`;

function baseDirectorio(db: Db) {
  return db
    .selectFrom('perfil_dai as pd')
    .innerJoin('profesional as p', 'p.persona_id', 'pd.profesional_id')
    .innerJoin('persona as pe', 'pe.id', 'p.persona_id');
}

type FilaDai = {
  id: string;
  nombre: string;
  apellido: string;
  edad: number | null;
  estado: EstadoDai;
  minutos_disponibles: number;
  minutos_asignados: number;
  doc_vencida: boolean;
  tiene_zonas: boolean;
};

const columnasDai = [
  'pe.id',
  'pe.nombre',
  'pe.apellido',
  edadSql.as('edad'),
  estadoSql.as('estado'),
  minutosDisponiblesSql.as('minutos_disponibles'),
  minutosAsignadosSql.as('minutos_asignados'),
  documentacionVencidaSql.as('doc_vencida'),
  tieneZonasSql.as('tiene_zonas'),
] as const;

async function relacionados(db: Db, ids: string[]) {
  const especialidades = new Map<string, { id: string; nombre: string }[]>();
  const zonas = new Map<string, { id: string; nombre: string }[]>();
  if (!ids.length) return { especialidades, zonas };
  const [esp, zon] = await Promise.all([
    db
      .selectFrom('profesional_especialidad as x')
      .innerJoin('especialidad as e', 'e.id', 'x.especialidad_id')
      .select(['x.profesional_id as pid', 'e.id', 'e.nombre'])
      .where('x.profesional_id', 'in', ids)
      .orderBy('e.nombre')
      .execute(),
    db
      .selectFrom('zona_dai as x')
      .innerJoin('zona as z', 'z.id', 'x.zona_id')
      .select(['x.profesional_id as pid', 'z.id', 'z.nombre'])
      .where('x.profesional_id', 'in', ids)
      .orderBy('z.nombre')
      .execute(),
  ]);
  for (const [mapa, filas] of [
    [especialidades, esp],
    [zonas, zon],
  ] as const) {
    for (const f of filas)
      mapa.set(f.pid, [...(mapa.get(f.pid) ?? []), { id: f.id, nombre: f.nombre }]);
  }
  return { especialidades, zonas };
}

const aListado = (f: FilaDai, rel: Awaited<ReturnType<typeof relacionados>>): DaiListado => ({
  id: f.id,
  nombre: f.nombre,
  apellido: f.apellido,
  edad: f.edad,
  especialidades: rel.especialidades.get(f.id) ?? [],
  zonas: rel.zonas.get(f.id) ?? [],
  // El cálculo de la base y el de @ciep/shared son la misma regla (RN-D05, test unitario).
  estado: estadoDai({
    activo: f.estado !== 'INACTIVO',
    minutosDisponibles: f.minutos_disponibles,
    minutosAsignados: f.minutos_asignados,
  }),
  minutosDisponibles: f.minutos_disponibles,
  minutosAsignados: f.minutos_asignados,
  documentacionVencida: f.doc_vencida,
  datosIncompletos: f.minutos_disponibles <= 0 || !f.tiene_zonas,
});

/** RF-D05. Sin filtro de estado no se listan los inactivos (archivados, RF-D08). */
export async function listarDai(db: Db, f: ListarDaiQuery): Promise<Pagina<DaiListado>> {
  const condiciones: Expression<SqlBool>[] = [];
  if (f.q) {
    const p = patron(f.q);
    condiciones.push(
      sql<boolean>`(pe.nombre ILIKE ${p} OR pe.apellido ILIKE ${p}
        OR (pe.apellido || ' ' || pe.nombre) ILIKE ${p} OR (pe.nombre || ' ' || pe.apellido) ILIKE ${p})`,
    );
  }
  if (f.especialidadId)
    condiciones.push(sql<boolean>`EXISTS (SELECT 1 FROM profesional_especialidad x
      WHERE x.profesional_id = p.persona_id AND x.especialidad_id = ${f.especialidadId})`);
  if (f.zonaId)
    condiciones.push(sql<boolean>`EXISTS (SELECT 1 FROM zona_dai x
      WHERE x.profesional_id = p.persona_id AND x.zona_id = ${f.zonaId})`);
  if (f.edadMin !== undefined) condiciones.push(sql<boolean>`${edadSql} >= ${f.edadMin}`);
  if (f.edadMax !== undefined) condiciones.push(sql<boolean>`${edadSql} <= ${f.edadMax}`);
  if (f.diaSemana !== undefined) {
    const desde = f.desde ? minutos(f.desde) : 0;
    const hasta = f.hasta ? minutos(f.hasta) : f.desde ? desde + 1 : 1;
    condiciones.push(sql<boolean>`EXISTS (SELECT 1 FROM disponibilidad d
      WHERE d.profesional_id = p.persona_id AND d.dia_semana = ${f.diaSemana}
        AND d.minuto_desde <= ${f.desde ? desde : 1439} AND d.minuto_hasta >= ${hasta})`);
  }
  condiciones.push(
    f.estado ? sql<boolean>`${estadoSql} = ${f.estado}` : sql<boolean>`NOT ${inactivoSql}`,
  );
  const donde = (eb: { and: (c: Expression<SqlBool>[]) => Expression<SqlBool> }) =>
    eb.and(condiciones);

  const { total } = await baseDirectorio(db)
    .where(donde)
    .select((eb) => eb.fn.countAll<string>().as('total'))
    .executeTakeFirstOrThrow();
  const filas = (await baseDirectorio(db)
    .where(donde)
    .select([...columnasDai])
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .limit(f.porPagina)
    .offset((f.pagina - 1) * f.porPagina)
    .execute()) as FilaDai[];
  const rel = await relacionados(
    db,
    filas.map((x) => x.id),
  );
  return {
    items: filas.map((x) => aListado(x, rel)),
    total: Number(total),
    pagina: f.pagina,
    porPagina: f.porPagina,
  };
}

const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** Lo que puede ver y hacer quien consulta. Lo decide la ruta según su rol y si la ficha es la suya. */
export interface VistaDai {
  edicion: 'TOTAL' | 'CONTACTO' | null;
  verDomicilio: boolean;
  verDocumentos: boolean;
  cargarDocumentos: boolean;
  archivarDocumentos: boolean;
  archivar: boolean;
}

export async function existePerfilDai(db: Db, id: string): Promise<boolean> {
  const f = await db
    .selectFrom('perfil_dai')
    .select('profesional_id')
    .where('profesional_id', '=', id)
    .executeTakeFirst();
  return !!f;
}

async function exigirPerfil(db: Db, id: string) {
  if (!(await existePerfilDai(db, id))) throw noEncontrado('No se encontró el DAI');
}

/** Datos de un DAI activo para sugerir y validar asignaciones (D2, RF-D21). */
export interface CandidatoDai {
  id: string;
  nombre: string;
  apellido: string;
  usuarioId: string | null;
  minutosDisponibles: number;
  minutosAsignados: number;
  documentacionVencida: boolean;
  zonaIds: string[];
  especialidadIds: string[];
}

/** DAI activos (RN-D05: no archivados, profesional activo y no solo del Centro). `ids` acota la búsqueda. */
export async function candidatosDai(db: Db, ids?: string[]): Promise<CandidatoDai[]> {
  if (ids && !ids.length) return [];
  let q = baseDirectorio(db)
    .select([
      'pe.id',
      'pe.nombre',
      'pe.apellido',
      'p.usuario_id',
      minutosDisponiblesSql.as('minutos_disponibles'),
      minutosAsignadosSql.as('minutos_asignados'),
      documentacionVencidaSql.as('doc_vencida'),
    ])
    .where(sql<boolean>`NOT ${inactivoSql}`);
  if (ids) q = q.where('pe.id', 'in', ids);
  const filas = await q.orderBy('pe.apellido').orderBy('pe.nombre').execute();
  const rel = await relacionados(
    db,
    filas.map((f) => f.id),
  );
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    apellido: f.apellido,
    usuarioId: f.usuario_id,
    minutosDisponibles: f.minutos_disponibles,
    minutosAsignados: f.minutos_asignados,
    documentacionVencida: f.doc_vencida,
    zonaIds: (rel.zonas.get(f.id) ?? []).map((z) => z.id),
    especialidadIds: (rel.especialidades.get(f.id) ?? []).map((e) => e.id),
  }));
}

/** DAI activos con su domicilio, para el mapa (D-060). Quien llama exige `dai_domicilio.ver` (RN-D15). */
export async function daiParaMapa(db: Db) {
  const filas = await baseDirectorio(db)
    .select(['pe.id', 'pe.nombre', 'pe.apellido', 'pe.domicilio', estadoSql.as('estado')])
    .where(sql<boolean>`NOT ${inactivoSql}`)
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .execute();
  const { zonas } = await relacionados(
    db,
    filas.map((f) => f.id),
  );
  return filas.map((f) => ({
    id: f.id,
    nombre: `${f.nombre} ${f.apellido}`,
    estado: f.estado,
    direccion: f.domicilio,
    zonas: (zonas.get(f.id) ?? []).map((z) => z.nombre),
  }));
}

/** Ficha del DAI vinculada al usuario (para "Mi ficha" y el alcance propio). */
export async function daiDelUsuario(db: Db, usuarioId: string): Promise<string | null> {
  const f = await db
    .selectFrom('profesional as p')
    .innerJoin('perfil_dai as pd', 'pd.profesional_id', 'p.persona_id')
    .select('p.persona_id')
    .where('p.usuario_id', '=', usuarioId)
    .executeTakeFirst();
  return f?.persona_id ?? null;
}

export async function obtenerDai(db: Db, id: string, vista: VistaDai): Promise<DaiDetalle> {
  const fila = await baseDirectorio(db)
    .select([...columnasDai])
    .select([
      'p.tipo',
      'p.estado as estado_profesional',
      'p.matricula',
      'pd.formacion',
      'pd.titulo',
      'pd.experiencia_anios',
      'pd.experiencia',
      'pd.radio_km',
      'pd.observaciones',
      'pd.archivado_en',
      'pd.motivo_archivo',
    ])
    .where('p.persona_id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró el DAI');
  const [rel, persona] = await Promise.all([relacionados(db, [id]), obtenerPersonaDatos(db, id)]);
  return {
    ...aListado(fila as unknown as FilaDai, rel),
    tipo: fila.tipo as 'DAI' | 'AMBOS',
    profesionalActivo: fila.estado_profesional === 'ACTIVO',
    matricula: fila.matricula,
    email: persona.email,
    telefono: persona.telefono,
    ...(vista.edicion && { datos: { ...persona, domicilio: null } }),
    ...(vista.verDomicilio && { domicilio: persona.domicilio }),
    perfil: {
      formacion: fila.formacion,
      titulo: fila.titulo,
      experienciaAnios: fila.experiencia_anios,
      experiencia: fila.experiencia,
      radioKm: fila.radio_km,
      observaciones: fila.observaciones,
      archivado: fila.archivado_en !== null,
      motivoArchivo: fila.motivo_archivo,
    },
    disponibilidad: await obtenerDisponibilidad(db, id),
    edicion: vista.edicion,
    puedeVerDocumentos: vista.verDocumentos,
    puedeCargarDocumentos: vista.cargarDocumentos,
    puedeArchivarDocumentos: vista.archivarDocumentos,
    puedeArchivar: vista.archivar,
  };
}

const valoresPerfil = (p: Partial<PerfilDaiInput>) => ({
  ...(p.formacion !== undefined && { formacion: p.formacion }),
  ...(p.titulo !== undefined && { titulo: p.titulo }),
  ...(p.experienciaAnios !== undefined && { experiencia_anios: p.experienciaAnios }),
  ...(p.experiencia !== undefined && { experiencia: p.experiencia }),
  ...(p.radioKm !== undefined && { radio_km: p.radioKm }),
  ...(p.observaciones !== undefined && { observaciones: p.observaciones }),
});

async function reemplazarZonas(trx: Db, id: string, zonaIds: string[]) {
  await trx.deleteFrom('zona_dai').where('profesional_id', '=', id).execute();
  const unicas = [...new Set(zonaIds)];
  if (unicas.length)
    await trx
      .insertInto('zona_dai')
      .values(unicas.map((zona_id) => ({ profesional_id: id, zona_id })))
      .execute();
}

/** CU-D01: alta de un DAI nuevo (persona + profesional DAI + especialidades + perfil + zonas). */
export async function crearDai(db: Db, datos: CrearDaiInput, actor: Actor): Promise<string> {
  await validarEspecialidades(db, datos.especialidadIds);
  await validarZonas(db, datos.zonaIds);
  return db.transaction().execute(async (trx) => {
    const id = await crearPersona(trx, datos);
    await trx
      .insertInto('profesional')
      .values({ persona_id: id, tipo: 'DAI', matricula: datos.matricula ?? null })
      .execute();
    if (datos.especialidadIds.length)
      await trx
        .insertInto('profesional_especialidad')
        .values(datos.especialidadIds.map((e) => ({ profesional_id: id, especialidad_id: e })))
        .execute();
    await trx
      .insertInto('perfil_dai')
      .values({ profesional_id: id, ...valoresPerfil(datos.perfil) })
      // El trigger de la base (D-055) ya pudo crear el perfil vacío al cambiar el tipo.
      .onConflict((oc) =>
        oc.column('profesional_id').doUpdateSet({
          ...valoresPerfil(datos.perfil),
          actualizado_en: sql<Date>`now()`,
        }),
      )
      .execute();
    await reemplazarZonas(trx, id, datos.zonaIds);
    await auditar(trx, {
      accion: 'DAI_CREADO',
      actor,
      recurso: 'dai_directorio',
      recursoId: id,
      detalle: { especialidadIds: datos.especialidadIds, zonas: datos.zonaIds.length },
    });
    return id;
  });
}

/** Profesionales que hoy trabajan solo en el Centro, para sumarlos al DAI (quedan como "Centro y DAI", D-055). */
export async function profesionalesSinPerfil(db: Db): Promise<ProfesionalSinPerfilDai[]> {
  return db
    .selectFrom('profesional as p')
    .innerJoin('persona as pe', 'pe.id', 'p.persona_id')
    .leftJoin('perfil_dai as pd', 'pd.profesional_id', 'p.persona_id')
    .select(['pe.id', 'pe.nombre', 'pe.apellido'])
    .where((eb) => eb.or([eb('pd.profesional_id', 'is', null), eb('p.tipo', '=', 'CENTRO')]))
    .where('p.estado', '=', 'ACTIVO')
    .orderBy('pe.apellido')
    .orderBy('pe.nombre')
    .execute();
}

/** Suma el perfil DAI a un profesional existente. Uno "Centro" pasa a "Centro y DAI" (AD-D02). */
export async function agregarPerfilDai(
  db: Db,
  profesionalId: string,
  datos: { perfil: PerfilDaiInput; zonaIds: string[] },
  actor: Actor,
): Promise<void> {
  await validarZonas(db, datos.zonaIds);
  await db.transaction().execute(async (trx) => {
    const p = await trx
      .selectFrom('profesional')
      .select(['tipo', 'estado'])
      .where('persona_id', '=', profesionalId)
      .forUpdate()
      .executeTakeFirst();
    if (!p) throw noEncontrado('No se encontró el profesional');
    if (p.estado !== 'ACTIVO')
      throw new ErrorApp(409, 'PROFESIONAL_INACTIVO', 'El profesional está inactivo');
    const ya = await trx
      .selectFrom('perfil_dai')
      .select('profesional_id')
      .where('profesional_id', '=', profesionalId)
      .executeTakeFirst();
    // Un profesional que volvió a "Centro" conserva su perfil: sumarlo de nuevo lo reactiva en el DAI.
    if (ya && p.tipo !== 'CENTRO')
      throw new ErrorApp(409, 'PERFIL_DAI_EXISTENTE', 'Ese profesional ya tiene perfil DAI');
    if (p.tipo === 'CENTRO')
      await trx
        .updateTable('profesional')
        .set({ tipo: 'AMBOS', actualizado_en: sql<Date>`now()` })
        .where('persona_id', '=', profesionalId)
        .execute();
    await trx
      .insertInto('perfil_dai')
      .values({ profesional_id: profesionalId, ...valoresPerfil(datos.perfil) })
      // El trigger de la base (D-055) ya pudo crear el perfil vacío al cambiar el tipo.
      .onConflict((oc) =>
        oc.column('profesional_id').doUpdateSet({
          ...valoresPerfil(datos.perfil),
          actualizado_en: sql<Date>`now()`,
        }),
      )
      .execute();
    await reemplazarZonas(trx, profesionalId, datos.zonaIds);
    await auditar(trx, {
      accion: 'DAI_PERFIL_CREADO',
      actor,
      recurso: 'dai_directorio',
      recursoId: profesionalId,
      detalle: { tipoAnterior: p.tipo, zonas: datos.zonaIds.length },
    });
  });
}

/**
 * RF-D01. Con `soloContacto` (alcance propio: el DAI sobre su ficha) solo correo, teléfono y domicilio;
 * la disponibilidad tiene su propia ruta.
 */
export async function actualizarDai(
  db: Db,
  id: string,
  cambios: ActualizarDaiInput,
  actor: Actor,
  opciones: { soloContacto: boolean },
): Promise<void> {
  const claves = Object.keys(cambios);
  if (
    opciones.soloContacto &&
    claves.some((c) => !(CAMPOS_DE_CONTACTO as readonly string[]).includes(c))
  )
    throw new ErrorApp(
      403,
      'SOLO_CONTACTO',
      'Solo podés editar tus datos de contacto (correo, teléfono y domicilio) y tu disponibilidad',
    );
  if (cambios.especialidadIds) await validarEspecialidades(db, cambios.especialidadIds);
  if (cambios.zonaIds) await validarZonas(db, cambios.zonaIds);
  await db.transaction().execute(async (trx) => {
    const existe = await trx
      .selectFrom('perfil_dai')
      .select('profesional_id')
      .where('profesional_id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!existe) throw noEncontrado('No se encontró el DAI');
    const cambiosPersona: CambiosPersona = {};
    for (const c of CAMPOS_PERSONA) {
      const v = cambios[c as keyof ActualizarDaiInput];
      if (v !== undefined) cambiosPersona[c] = v as string | null;
    }
    await actualizarPersona(trx, id, cambiosPersona);
    if (cambios.matricula !== undefined)
      await trx
        .updateTable('profesional')
        .set({ matricula: cambios.matricula, actualizado_en: sql<Date>`now()` })
        .where('persona_id', '=', id)
        .execute();
    if (cambios.especialidadIds) {
      await trx.deleteFrom('profesional_especialidad').where('profesional_id', '=', id).execute();
      if (cambios.especialidadIds.length)
        await trx
          .insertInto('profesional_especialidad')
          .values(cambios.especialidadIds.map((e) => ({ profesional_id: id, especialidad_id: e })))
          .execute();
    }
    if (cambios.zonaIds) await reemplazarZonas(trx, id, cambios.zonaIds);
    const perfil = valoresPerfil(cambios.perfil ?? {});
    if (Object.keys(perfil).length)
      await trx
        .updateTable('perfil_dai')
        .set({ ...perfil, actualizado_en: sql<Date>`now()` })
        .where('profesional_id', '=', id)
        .execute();
    // Solo nombres de campos: los valores son datos personales.
    await auditar(trx, {
      accion: 'DAI_EDITADO',
      actor,
      recurso: 'dai_directorio',
      recursoId: id,
      detalle: {
        campos: [
          ...claves.filter((c) => c !== 'perfil'),
          ...Object.keys(cambios.perfil ?? {}).map((c) => `perfil.${c}`),
        ],
      },
    });
  });
}

/** RF-D08 · RN-D18: archivar (con motivo) o reactivar (`motivo = null`). No toca la ficha del Centro. */
export async function archivarDai(
  db: Db,
  id: string,
  motivo: string | null,
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const f = await trx
      .selectFrom('perfil_dai')
      .select('archivado_en')
      .where('profesional_id', '=', id)
      .forUpdate()
      .executeTakeFirst();
    if (!f) throw noEncontrado('No se encontró el DAI');
    if ((f.archivado_en !== null) === (motivo !== null)) return;
    await trx
      .updateTable('perfil_dai')
      .set(
        motivo
          ? {
              archivado_en: sql<Date>`now()`,
              archivado_por: actor.usuarioId,
              motivo_archivo: motivo,
            }
          : { archivado_en: null, archivado_por: null, motivo_archivo: null },
      )
      .where('profesional_id', '=', id)
      .execute();
    await auditar(trx, {
      accion: motivo ? 'DAI_ARCHIVADO' : 'DAI_REACTIVADO',
      actor,
      recurso: 'dai_directorio',
      recursoId: id,
    });
  });
}

// ---------------------------------------------------------------- documentación (RF-D06, RN-D16)

const contextoDocumento = (id: string) => `documento_dai:${id}`;

export async function listarDocumentos(
  db: Db,
  profesionalId: string,
  incluirArchivados: boolean,
): Promise<DocumentoDai[]> {
  await exigirPerfil(db, profesionalId);
  let q = db
    .selectFrom('documento_dai')
    .select([
      'id',
      'tipo',
      'descripcion',
      'vence_el',
      'nombre_archivo',
      'tamano',
      'cargado_en',
      'archivado_en',
      'motivo_archivo',
      sql<boolean>`coalesce(vence_el < ${hoyEnCordoba()}, false)`.as('vencido'),
    ])
    .where('profesional_id', '=', profesionalId);
  if (!incluirArchivados) q = q.where('archivado_en', 'is', null);
  const filas = await q.orderBy('cargado_en', 'desc').execute();
  return filas.map((f) => ({
    id: f.id,
    tipo: f.tipo as TipoDocumentoDai,
    descripcion: f.descripcion,
    venceEl: aFechaIso(f.vence_el),
    vencido: f.vencido,
    nombreArchivo: f.nombre_archivo,
    tamano: f.tamano,
    cargadoEn: f.cargado_en.toISOString(),
    archivado: f.archivado_en !== null,
    motivoArchivo: f.motivo_archivo,
  }));
}

export async function crearDocumento(
  db: Db,
  cifrador: CifradorClinico,
  profesionalId: string,
  datos: CrearDocumentoDaiInput,
  actor: Actor,
): Promise<DocumentoDai> {
  await exigirPerfil(db, profesionalId);
  const archivo = validarArchivo(datos.archivo.nombre, datos.archivo.contenido);
  const id = randomUUID();
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('documento_dai')
      .values({
        id,
        profesional_id: profesionalId,
        tipo: datos.tipo,
        descripcion: datos.descripcion,
        vence_el: datos.venceEl ?? null,
        nombre_archivo: datos.archivo.nombre,
        mime: archivo.mime,
        tamano: archivo.contenido.length,
        contenido: cifrador.cifrar(archivo.contenido, contextoDocumento(id)),
        cargado_por: actor.usuarioId!,
      })
      .execute();
    await auditar(trx, {
      accion: 'DOCUMENTO_DAI_CREADO',
      actor,
      recurso: 'dai_documentacion',
      recursoId: profesionalId,
      detalle: { documentoId: id, tipo: datos.tipo, conVencimiento: !!datos.venceEl },
    });
  });
  const doc = (await listarDocumentos(db, profesionalId, true)).find((d) => d.id === id);
  return doc!;
}

export async function archivoDeDocumento(
  db: Db,
  cifrador: CifradorClinico,
  profesionalId: string,
  documentoId: string,
) {
  const f = await db
    .selectFrom('documento_dai')
    .select(['nombre_archivo', 'mime', 'contenido'])
    .where('id', '=', documentoId)
    .where('profesional_id', '=', profesionalId)
    .executeTakeFirst();
  if (!f) throw noEncontrado('No se encontró el documento');
  return {
    nombre: f.nombre_archivo,
    mime: f.mime,
    contenido: cifrador.descifrar(f.contenido, contextoDocumento(documentoId)),
  };
}

export async function archivarDocumento(
  db: Db,
  profesionalId: string,
  documentoId: string,
  motivo: string,
  actor: Actor,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const f = await trx
      .updateTable('documento_dai')
      .set({
        archivado_en: sql<Date>`now()`,
        archivado_por: actor.usuarioId,
        motivo_archivo: motivo,
      })
      .where('id', '=', documentoId)
      .where('profesional_id', '=', profesionalId)
      .where('archivado_en', 'is', null)
      .returning('id')
      .executeTakeFirst();
    if (!f) throw noEncontrado('No se encontró el documento');
    await auditar(trx, {
      accion: 'DOCUMENTO_DAI_ARCHIVADO',
      actor,
      recurso: 'dai_documentacion',
      recursoId: profesionalId,
      detalle: { documentoId },
    });
  });
}

/**
 * RN-D16 (tarea diaria): avisa una vez por documento que vence dentro de `dai_documento_aviso_dias`
 * (o ya venció) al DAI y a quienes gestionan la documentación en el portal DAI. El texto no lleva datos
 * personales: el enlace abre la ficha.
 */
export async function avisarDocumentosPorVencer(db: Db): Promise<number> {
  const dias = (await leerParametro(db, 'dai_documento_aviso_dias', 30)) as number;
  const gestores = await usuariosConPermiso(db, 'dai_documentacion', 'archivar', undefined, 'DAI');
  return db.transaction().execute(async (trx) => {
    const docs = await trx
      .selectFrom('documento_dai as d')
      .innerJoin('perfil_dai as pd', 'pd.profesional_id', 'd.profesional_id')
      .innerJoin('profesional as p', 'p.persona_id', 'd.profesional_id')
      .select(['d.id', 'd.profesional_id', 'p.usuario_id', 'd.vence_el'])
      .where('d.archivado_en', 'is', null)
      .where('d.avisado_en', 'is', null)
      .where('pd.archivado_en', 'is', null)
      .where('d.vence_el', 'is not', null)
      .where(sql<boolean>`d.vence_el <= ${hoyEnCordoba()} + ${dias}::int`)
      .forUpdate()
      .execute();
    let avisos = 0;
    for (const d of docs) {
      avisos += await notificar(trx, {
        usuarioIds: [...gestores, ...(d.usuario_id ? [d.usuario_id] : [])],
        tipo: 'DAI_DOCUMENTO_VENCE',
        titulo: 'Documentación de un DAI por vencer o vencida',
        cuerpo: `Vence el ${aFechaIso(d.vence_el)}. Revisá la ficha del DAI.`,
        enlace: `/dai/directorio/${d.profesional_id}`,
        recurso: 'dai_documentacion',
        recursoId: d.id,
        clave: `dai-doc-vence:${d.id}`,
      });
      await trx
        .updateTable('documento_dai')
        .set({ avisado_en: sql<Date>`now()` })
        .where('id', '=', d.id)
        .execute();
    }
    return avisos;
  });
}
