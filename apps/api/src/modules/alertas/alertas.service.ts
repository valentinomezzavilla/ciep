import {
  type AlertaDetalle,
  type AlertaResumen,
  type CerrarAlertaInput,
  type CierreAlerta,
  type CrearReglaAlertaInput,
  type EditarReglaAlertaInput,
  type EstadoAlerta,
  type MedioGestion,
  type ReglaAlerta,
  type RegistrarGestionInput,
  type ResumenAsistencia,
  type TipoReglaAlerta,
  UMBRAL_REGLA,
} from '@ciep/shared';
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { CifradorClinico } from '../../core/crypto/clinico';
import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';
import { enCordoba, instanteCordoba } from '../../core/time';
import { aplicarCambioDeEstado } from '../admisiones/admisiones.service';
import {
  evaluarTodos,
  licenciasDe,
  rachaDeFaltas,
  registrosDeAsistencia,
  ultimaAsistencia,
} from './evaluacion';

/** `null` = todos los pacientes; un arreglo = solo esos (alcance "propio": caseload y equipos que lidera). */
export type FiltroPacientes = string[] | null;

const contextoGestion = (id: string) => `gestion_alerta:${id}`;
const conflicto = (mensaje: string) => new ErrorApp(409, 'ALERTA_ESTADO', mensaje);
const nombreUsuario = sql<string>`u.nombre || ' ' || u.apellido`;

function consultaAlertas(db: Db) {
  return db
    .selectFrom('alerta as a')
    .innerJoin('regla_alerta as r', 'r.id', 'a.regla_id')
    .innerJoin('persona as p', 'p.id', 'a.paciente_id')
    .select([
      'a.id',
      'a.paciente_id',
      'p.nombre',
      'p.apellido',
      'r.id as regla_id',
      'r.nombre as regla_nombre',
      'r.tipo',
      'r.umbral',
      'a.valor',
      'a.estado',
      'a.abierta_en',
      'a.cierre',
      'a.motivo_cierre',
      'a.cerrada_en',
      'a.cerrada_por',
      sql<string>`(SELECT count(*) FROM gestion_alerta g WHERE g.alerta_id = a.id)`.as('gestiones'),
      sql<Date | null>`(SELECT max(g.realizada_en) FROM gestion_alerta g WHERE g.alerta_id = a.id)`.as(
        'ultima_gestion',
      ),
    ]);
}
type FilaAlerta = Awaited<
  ReturnType<ReturnType<typeof consultaAlertas>['executeTakeFirstOrThrow']>
>;

const resumen = (f: FilaAlerta): AlertaResumen => ({
  id: f.id,
  paciente: { id: f.paciente_id, nombre: f.nombre, apellido: f.apellido },
  regla: {
    id: f.regla_id,
    nombre: f.regla_nombre,
    tipo: f.tipo as TipoReglaAlerta,
    umbral: f.umbral,
  },
  valor: f.valor,
  estado: f.estado as EstadoAlerta,
  abiertaEn: f.abierta_en.toISOString(),
  cierre: f.cierre as CierreAlerta | null,
  cerradaEn: f.cerrada_en?.toISOString() ?? null,
  gestiones: Number(f.gestiones),
  ultimaGestionEn: f.ultima_gestion ? new Date(f.ultima_gestion).toISOString() : null,
});

/** RF-53: panel de alertas (abiertas o cerradas) dentro del alcance. */
export async function listarAlertas(
  db: Db,
  filtro: FiltroPacientes,
  opciones: { estado: EstadoAlerta; pacienteId?: string },
): Promise<AlertaResumen[]> {
  if (filtro?.length === 0) return [];
  let q = consultaAlertas(db).where('a.estado', '=', opciones.estado);
  if (filtro) q = q.where('a.paciente_id', 'in', filtro);
  if (opciones.pacienteId) q = q.where('a.paciente_id', '=', opciones.pacienteId);
  const filas = await q
    .orderBy('a.abierta_en', opciones.estado === 'ABIERTA' ? 'asc' : 'desc')
    .limit(300)
    .execute();
  return filas.map(resumen);
}

async function cargarAlerta(db: Db, id: string, filtro: FiltroPacientes) {
  const f = await consultaAlertas(db).where('a.id', '=', id).executeTakeFirst();
  if (!f || (filtro && !filtro.includes(f.paciente_id)))
    throw noEncontrado('No se encontró la alerta');
  return f;
}

/** RF-55: detalle con el historial de gestiones (descifradas). La consulta queda auditada. */
export async function detalleAlerta(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  filtro: FiltroPacientes,
  actor: Actor,
  puede: AlertaDetalle['puede'],
): Promise<AlertaDetalle> {
  const f = await cargarAlerta(db, id, filtro);
  const gestiones = await db
    .selectFrom('gestion_alerta as g')
    .innerJoin('usuario as u', 'u.id', 'g.registrada_por')
    .select([
      'g.id',
      'g.medio',
      'g.resultado',
      'g.realizada_en',
      'g.registrada_en',
      nombreUsuario.as('por'),
    ])
    .where('g.alerta_id', '=', id)
    .orderBy('g.realizada_en', 'desc')
    .orderBy('g.registrada_en', 'desc')
    .execute();
  const cerro = f.cerrada_por
    ? await db
        .selectFrom('usuario as u')
        .select(nombreUsuario.as('nombre'))
        .where('u.id', '=', f.cerrada_por)
        .executeTakeFirst()
    : null;
  const admision = await db
    .selectFrom('admision')
    .select(['id', 'estado'])
    .where('paciente_id', '=', f.paciente_id)
    .where('estado', 'not in', ['ALTA', 'BAJA', 'DERIVACION'])
    .orderBy('creada_en', 'desc')
    .executeTakeFirst();
  // El resultado de una gestión puede tener datos sensibles: se audita la consulta antes de responder.
  await auditar(db, {
    accion: 'ALERTA_CONSULTADA',
    actor,
    recurso: 'alertas',
    recursoId: id,
    pacienteId: f.paciente_id,
  });
  const abierta = f.estado === 'ABIERTA';
  return {
    ...resumen(f),
    motivoCierre: f.motivo_cierre,
    cerradaPor: cerro?.nombre ?? null,
    gestionesDetalle: gestiones.map((g) => ({
      id: g.id,
      medio: g.medio as MedioGestion,
      resultado: cifrador.descifrarTexto(g.resultado, contextoGestion(g.id)),
      realizadaEn: g.realizada_en.toISOString(),
      registradaPor: g.por,
      registradaEn: g.registrada_en.toISOString(),
    })),
    admision: admision ?? null,
    puede: {
      gestionar: abierta && puede.gestionar,
      cerrar: abierta && puede.cerrar,
      darDeBaja: abierta && puede.darDeBaja && admision?.estado === 'INGRESO',
    },
  };
}

/** RF-55: registra una gestión (medio, fecha y resultado) sobre una alerta abierta. */
export async function registrarGestion(
  db: Db,
  cifrador: CifradorClinico,
  id: string,
  datos: RegistrarGestionInput,
  filtro: FiltroPacientes,
  actor: Actor,
): Promise<{ id: string }> {
  const f = await cargarAlerta(db, id, filtro);
  if (f.estado !== 'ABIERTA') throw conflicto('La alerta ya está cerrada');
  const realizada = instanteCordoba(datos.fecha, datos.hora);
  if (realizada.getTime() > Date.now() + 5 * 60_000)
    throw new ErrorApp(400, 'VALIDACION', 'La gestión no puede ser futura', {
      fecha: 'La gestión no puede ser futura',
    });
  if (realizada < f.abierta_en && enCordoba(realizada).fecha < enCordoba(f.abierta_en).fecha)
    throw new ErrorApp(400, 'VALIDACION', 'La gestión es anterior a la alerta', {
      fecha: 'La gestión es anterior a la alerta',
    });
  const gestionId = randomUUID();
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('gestion_alerta')
      .values({
        id: gestionId,
        alerta_id: id,
        medio: datos.medio,
        resultado: cifrador.cifrarTexto(datos.resultado, contextoGestion(gestionId)),
        realizada_en: realizada,
        registrada_por: actor.usuarioId!,
      })
      .execute();
    await auditar(trx, {
      accion: 'ALERTA_GESTION',
      actor,
      recurso: 'alertas',
      recursoId: id,
      pacienteId: f.paciente_id,
      detalle: { gestionId, medio: datos.medio },
    });
  });
  return { id: gestionId };
}

/**
 * RF-56: cerrar sin efecto (con motivo) o iniciar la baja por abandono, que pasa la admisión en curso a
 * BAJA (con su historial, RN-10) y cierra todas las alertas abiertas del paciente, en una sola transacción.
 */
export async function cerrarAlerta(
  db: Db,
  id: string,
  datos: CerrarAlertaInput,
  filtro: FiltroPacientes,
  actor: Actor,
): Promise<void> {
  const f = await cargarAlerta(db, id, filtro);
  if (f.estado !== 'ABIERTA') throw conflicto('La alerta ya está cerrada');
  await db.transaction().execute(async (trx) => {
    let ids = [id];
    if (datos.cierre === 'BAJA_POR_ABANDONO') {
      const admision = await trx
        .selectFrom('admision')
        .select('id')
        .where('paciente_id', '=', f.paciente_id)
        .where('estado', '=', 'INGRESO')
        .executeTakeFirst();
      if (!admision)
        throw conflicto('El paciente no tiene un tratamiento en curso para dar de baja');
      await aplicarCambioDeEstado(
        trx,
        admision.id,
        {
          estado: 'BAJA',
          motivo: `Baja por abandono: ${datos.motivo}`.slice(0, 500),
          prioridad: 3,
        },
        actor,
      );
      ids = (
        await trx
          .selectFrom('alerta')
          .select('id')
          .where('paciente_id', '=', f.paciente_id)
          .where('estado', '=', 'ABIERTA')
          .execute()
      ).map((a) => a.id);
    }
    for (const alertaId of ids) {
      const r = await trx
        .updateTable('alerta')
        .set({
          estado: 'CERRADA',
          cierre: datos.cierre,
          motivo_cierre: datos.motivo,
          cerrada_en: sql<Date>`now()`,
          cerrada_por: actor.usuarioId,
        })
        .where('id', '=', alertaId)
        .where('estado', '=', 'ABIERTA')
        .executeTakeFirst();
      if (!r.numUpdatedRows) continue;
      await auditar(trx, {
        accion: 'ALERTA_CERRADA',
        actor,
        recurso: 'alertas',
        recursoId: alertaId,
        pacienteId: f.paciente_id,
        detalle: { cierre: datos.cierre },
      });
    }
  });
}

// ------------------------------------------------------------------------------------------------
// Reglas (RF-52)

export async function listarReglas(db: Db): Promise<ReglaAlerta[]> {
  const filas = await db
    .selectFrom('regla_alerta as r')
    .leftJoin('usuario as u', 'u.id', 'r.actualizada_por')
    .select([
      'r.id',
      'r.nombre',
      'r.tipo',
      'r.umbral',
      'r.cuenta_ausencias_con_aviso',
      'r.activa',
      'r.actualizada_en',
      sql<string | null>`u.nombre || ' ' || u.apellido`.as('por'),
      sql<string>`(SELECT count(*) FROM alerta a WHERE a.regla_id = r.id AND a.estado = 'ABIERTA')`.as(
        'abiertas',
      ),
    ])
    .orderBy('r.activa', 'desc')
    .orderBy('r.nombre')
    .execute();
  return filas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    tipo: f.tipo as TipoReglaAlerta,
    umbral: f.umbral,
    cuentaAusenciasConAviso: f.cuenta_ausencias_con_aviso,
    activa: f.activa,
    alertasAbiertas: Number(f.abiertas),
    actualizadaEn: f.actualizada_en.toISOString(),
    actualizadaPor: f.por,
  }));
}

const nombreRepetido = (err: unknown) => {
  if ((err as { code?: string })?.code === '23505')
    throw new ErrorApp(409, 'REGLA_REPETIDA', 'Ya hay una regla con ese nombre', {
      nombre: 'Ya hay una regla con ese nombre',
    });
  throw err;
};

/** Crear o editar una regla la evalúa enseguida para todos los pacientes en tratamiento (RN-13). */
export async function crearRegla(db: Db, datos: CrearReglaAlertaInput, actor: Actor) {
  const r = await db
    .transaction()
    .execute(async (trx) => {
      const fila = await trx
        .insertInto('regla_alerta')
        .values({
          nombre: datos.nombre,
          tipo: datos.tipo,
          umbral: datos.umbral,
          cuenta_ausencias_con_aviso: datos.cuentaAusenciasConAviso,
          activa: datos.activa,
          creada_por: actor.usuarioId,
          actualizada_por: actor.usuarioId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await auditar(trx, {
        accion: 'REGLA_ALERTA_CREADA',
        actor,
        recurso: 'reglas_alerta',
        recursoId: fila.id,
        detalle: { tipo: datos.tipo, umbral: datos.umbral },
      });
      return fila;
    })
    .catch(nombreRepetido);
  const evaluacion = datos.activa ? await evaluarTodos(db, 'regla') : null;
  return { id: r.id, alertasAbiertas: evaluacion?.abiertas ?? 0 };
}

export async function editarRegla(db: Db, id: string, datos: EditarReglaAlertaInput, actor: Actor) {
  const previa = await db
    .selectFrom('regla_alerta')
    .select(['tipo'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!previa) throw noEncontrado('No se encontró la regla');
  const limites = UMBRAL_REGLA[previa.tipo as TipoReglaAlerta];
  if (datos.umbral < limites.min || datos.umbral > limites.max)
    throw new ErrorApp(400, 'VALIDACION', 'Umbral fuera de rango', {
      umbral: `Entre ${limites.min} y ${limites.max}`,
    });
  await db
    .transaction()
    .execute(async (trx) => {
      await trx
        .updateTable('regla_alerta')
        .set({
          nombre: datos.nombre,
          umbral: datos.umbral,
          cuenta_ausencias_con_aviso: datos.cuentaAusenciasConAviso,
          activa: datos.activa,
          actualizada_por: actor.usuarioId,
          actualizada_en: sql<Date>`now()`,
        })
        .where('id', '=', id)
        .execute();
      await auditar(trx, {
        accion: 'REGLA_ALERTA_EDITADA',
        actor,
        recurso: 'reglas_alerta',
        recursoId: id,
        detalle: { campos: Object.keys(datos) },
      });
    })
    .catch(nombreRepetido);
  const evaluacion = datos.activa ? await evaluarTodos(db, 'regla') : null;
  return { alertasAbiertas: evaluacion?.abiertas ?? 0 };
}

// ------------------------------------------------------------------------------------------------
// Indicadores de asistencia del paciente (RF-51)

export async function resumenAsistencia(
  db: Db,
  pacienteId: string,
  conAlertas: boolean,
): Promise<ResumenAsistencia> {
  const existe = await db
    .selectFrom('paciente')
    .select('persona_id')
    .where('persona_id', '=', pacienteId)
    .executeTakeFirst();
  if (!existe) throw noEncontrado('No se encontró el paciente');
  const conteo = await db
    .selectFrom('turno_participante as tp')
    .innerJoin('turno as t', 't.id', 'tp.turno_id')
    .select([
      sql<string>`count(*) FILTER (WHERE tp.asistencia = 'PRESENTE')`.as('presentes'),
      sql<string>`count(*) FILTER (WHERE tp.asistencia = 'AUSENTE_CON_AVISO')`.as('conAviso'),
      sql<string>`count(*) FILTER (WHERE tp.asistencia = 'AUSENTE_SIN_AVISO')`.as('sinAviso'),
      sql<string>`count(*) FILTER (WHERE tp.asistencia = 'CANCELADO_CENTRO')`.as('centro'),
    ])
    .where('tp.paciente_id', '=', pacienteId)
    .where('t.estado', '!=', 'REPROGRAMADO')
    .where('t.inicio', '<=', sql<Date>`now()`)
    .executeTakeFirstOrThrow();
  const registros = await registrosDeAsistencia(db, pacienteId);
  const licencias = await licenciasDe(
    db,
    registros.map((r) => r.profesionalId),
  );
  const presentes = Number(conteo.presentes);
  const ausencias = Number(conteo.conAviso) + Number(conteo.sinAviso);
  const recientes = registros.slice(0, 10);
  const nombres = recientes.length
    ? await db
        .selectFrom('persona')
        .select(['id', 'nombre', 'apellido'])
        .where(
          'id',
          'in',
          recientes.map((r) => r.profesionalId),
        )
        .execute()
    : [];
  const abiertas = await db
    .selectFrom('alerta')
    .select('id')
    .where('paciente_id', '=', pacienteId)
    .where('estado', '=', 'ABIERTA')
    .execute();
  return {
    presentes,
    ausentesConAviso: Number(conteo.conAviso),
    ausentesSinAviso: Number(conteo.sinAviso),
    canceladosCentro: Number(conteo.centro),
    porcentaje:
      presentes + ausencias ? Math.round((presentes * 100) / (presentes + ausencias)) : null,
    rachaFaltas: rachaDeFaltas(registros, licencias, true),
    ultimaAsistencia: ultimaAsistencia(registros),
    riesgoAbandono: abiertas.length > 0,
    alertas: conAlertas
      ? (await listarAlertas(db, null, { estado: 'ABIERTA', pacienteId }))
          .concat(await listarAlertas(db, null, { estado: 'CERRADA', pacienteId }))
          .slice(0, 20)
      : [],
    recientes: recientes.map((r) => {
      const m = enCordoba(r.inicio);
      const p = nombres.find((n) => n.id === r.profesionalId);
      return {
        turnoId: r.turnoId,
        fecha: m.fecha,
        hora: m.hora,
        profesional: p ? `${p.nombre} ${p.apellido}` : '',
        resultado: r.asistencia,
      };
    }),
  };
}
