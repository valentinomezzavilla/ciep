import { enCordoba, hoyCordoba, instanteCordoba, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  evaluacionDiaria,
  rachaDeFaltas,
  type RegistroAsistencia,
} from '../src/modules/alertas/evaluacion';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  entrarComo,
  limpiarUsuarios,
  type Cliente,
  type Contexto,
} from './helpers';

/**
 * Etapa 7 · Asistencia, alertas y notificaciones en la app con outbox: RF-50 a RF-56, RN-13, RN-14,
 * A3/A4, RF-66 y el aviso del acceso de emergencia (RF-07). Todo es ficticio.
 */
let ctx: Contexto;
let admin: Cliente;
let recep: Cliente;
let prof: Cliente;
let lider: Cliente;
let otro: Cliente;
let profId: string;
let liderId: string;
let individual: string;
let paciente: string;
let admisionId: string;

async function nuevoProfesional(nombre: string, usuarioId: string) {
  const r = await admin.post('/api/v1/profesionales', {
    nombre,
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId,
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

/** Turno de un día pasado, sin asistencia registrada (la agenda ya se probó en la Etapa 5). */
async function turnoPasado(diasAtras: number, profesional = profId) {
  const fecha = sumarDias(hoyCordoba(), -diasAtras);
  const inicio = instanteCordoba(fecha, '10:00');
  const fin = new Date(inicio.getTime() + 45 * 60_000);
  const { id } = await ctx.db
    .insertInto('turno')
    .values({
      tipo_turno_id: individual,
      profesional_id: profesional,
      modalidad: 'VIRTUAL',
      inicio,
      fin,
      estado: 'PROGRAMADO',
      creado_por: admin.usuarioId,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('turno_participante')
    .values({
      turno_id: id,
      paciente_id: paciente,
      agregado_por: admin.usuarioId,
      rango: sql<string>`tstzrange(${inicio}, ${fin})`,
      vigente: true,
    })
    .execute();
  return { id, fecha };
}

const falta = async (diasAtras: number, conAviso = false) => {
  const t = await turnoPasado(diasAtras);
  const r = await prof.post(`/api/v1/turnos/${t.id}/ausente`, { conAviso });
  expect(r.status).toBe(204);
  return t;
};

async function regla(tipo: string, umbral: number, extra: Record<string, unknown> = {}) {
  return (
    await ctx.db
      .insertInto('regla_alerta')
      .values({ nombre: `${tipo} ${umbral}`, tipo, umbral, ...extra })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
}

const alertas = (estado = 'ABIERTA') =>
  ctx.db
    .selectFrom('alerta')
    .selectAll()
    .where('paciente_id', '=', paciente)
    .where('estado', '=', estado)
    .execute();

const notificacionesDe = (usuarioId: string, tipo = 'ALERTA_ABIERTA') =>
  ctx.db
    .selectFrom('notificacion')
    .selectAll()
    .where('usuario_id', '=', usuarioId)
    .where('tipo', '=', tipo)
    .execute();

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  await sql`UPDATE configuracion SET valor = 'true' WHERE clave = 'alertas_notificar'`.execute(
    ctx.db,
  );
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  prof = await entrarComo(ctx, 'PROFESIONAL');
  lider = await entrarComo(ctx, 'PROFESIONAL_LIDER');
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'otro@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
  });
  otro = await entrar(ctx.app, 'otro@ciep.example');
  individual = (
    await ctx.db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;
  profId = await nuevoProfesional('Asistencia', prof.usuarioId);
  liderId = await nuevoProfesional('Líder', lider.usuarioId);
  await nuevoProfesional('Otra', otro.usuarioId);
  const equipo = await ctx.db
    .insertInto('equipo')
    .values({ nombre: 'Equipo ficticio', creado_por: admin.usuarioId })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('integrante_equipo')
    .values([
      { equipo_id: equipo.id, profesional_id: profId, es_lider: false },
      { equipo_id: equipo.id, profesional_id: liderId, es_lider: true },
    ])
    .execute();
  const p = await admin.post('/api/v1/pacientes', {
    nombre: 'Asistente',
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
    documentoTipo: 'DNI',
    documentoNumero: '30999888',
  });
  expect(p.status).toBe(201);
  paciente = p.body.datos.id;
  await ctx.db
    .insertInto('asignacion_paciente')
    .values({ paciente_id: paciente, profesional_id: profId, responsable_id: admin.usuarioId })
    .execute();
  // En tratamiento desde hace 60 días (la admisión ya se probó en la Etapa 4).
  admisionId = (
    await ctx.db
      .insertInto('admision')
      .values({ paciente_id: paciente, estado: 'INGRESO' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
  await ctx.db
    .insertInto('cambio_estado_admision')
    .values({
      admision_id: admisionId,
      estado: 'INGRESO',
      motivo: 'Ingreso ficticio',
      responsable_id: admin.usuarioId,
      fecha: instanteCordoba(sumarDias(hoyCordoba(), -60), '09:00'),
    })
    .execute();
});

describe('RN-13 · cálculo de faltas consecutivas', () => {
  const r = (dias: number, asistencia: string, profesionalId = 'p1'): RegistroAsistencia => ({
    turnoId: `t${dias}`,
    inicio: instanteCordoba(sumarDias('2026-06-30', -dias), '10:00'),
    profesionalId,
    asistencia,
    asistenciaEn: null,
  });

  it('cuenta desde la última asistencia; las cancelaciones del centro y las licencias no suman', () => {
    const registros = [
      r(1, 'AUSENTE_SIN_AVISO'),
      r(2, 'CANCELADO_CENTRO'),
      r(3, 'AUSENTE_CON_AVISO'),
      r(4, 'AUSENTE_SIN_AVISO'),
      r(5, 'PRESENTE'),
      r(6, 'AUSENTE_SIN_AVISO'),
    ];
    expect(rachaDeFaltas(registros, [], true)).toBe(3);
    expect(rachaDeFaltas(registros, [], false)).toBe(2);
    const licencia = { profesionalId: 'p1', desde: '2026-06-26', hasta: '2026-06-27' };
    expect(rachaDeFaltas(registros, [licencia], true)).toBe(1);
    expect(rachaDeFaltas([], [], true)).toBe(0);
  });
});

describe('RF-52 a RF-54, RN-13, RN-14 · una regla configurada genera la alerta y la notificación', () => {
  it('tras cada ausencia evalúa la regla, abre una sola alerta y avisa al profesional y a su Líder', async () => {
    await regla('FALTAS_CONSECUTIVAS', 2);
    await falta(20);
    expect(await alertas()).toHaveLength(0);
    await falta(13);
    const [alerta] = await alertas();
    expect(alerta).toMatchObject({ valor: 2, estado: 'ABIERTA' });

    // RF-53: notificación en la app al profesional y al Líder del equipo; no a otros.
    const aviso = await notificacionesDe(prof.usuarioId);
    expect(aviso).toHaveLength(1);
    expect(aviso[0]).toMatchObject({
      canal: 'APP',
      estado: 'ENVIADA',
      paciente_id: paciente,
      enlace: `/centro/alertas/${alerta!.id}`,
    });
    expect(aviso[0]!.titulo + aviso[0]!.cuerpo).not.toContain('Asistente');
    expect(await notificacionesDe(lider.usuarioId)).toHaveLength(1);
    expect(await notificacionesDe(otro.usuarioId)).toHaveLength(0);
    expect(await notificacionesDe(recep.usuarioId)).toHaveLength(0);

    // RN-14: otra falta no abre una segunda alerta ni repite el aviso.
    await falta(6);
    expect(await alertas()).toHaveLength(1);
    expect(await notificacionesDe(prof.usuarioId)).toHaveLength(1);

    // RF-54: el paciente queda en riesgo de abandono.
    const resumen = await prof.get(`/api/v1/pacientes/${paciente}/asistencia`);
    expect(resumen.status).toBe(200);
    expect(resumen.body).toMatchObject({
      riesgoAbandono: true,
      rachaFaltas: 3,
      ausentesSinAviso: 3,
      porcentaje: 0,
    });
    expect(resumen.body.alertas).toHaveLength(1);

    const auditoria = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['usuario_id', 'detalle'])
      .where('accion', '=', 'ALERTA_ABIERTA')
      .where('paciente_id', '=', paciente)
      .execute();
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]!.usuario_id).toBeNull();
  });

  it('la cancelación del centro no suma faltas y una ausencia con aviso cuenta según la regla', async () => {
    await regla('FALTAS_CONSECUTIVAS', 2, { cuenta_ausencias_con_aviso: false });
    await falta(20, true);
    await falta(13, true);
    const t = await turnoPasado(-3); // futuro
    expect(
      (
        await admin.post(`/api/v1/turnos/${t.id}/cancelar`, {
          origen: 'CENTRO',
          motivo: 'Cierre ficticio del centro',
        })
      ).status,
    ).toBe(200);
    expect(await alertas()).toHaveLength(0);
    await falta(6);
    expect(await alertas()).toHaveLength(0);
  });

  it('las ausencias en días de licencia del profesional no suman (RN-13)', async () => {
    await regla('FALTAS_CONSECUTIVAS', 2);
    const t = await falta(20);
    await ctx.db
      .insertInto('licencia')
      .values({ profesional_id: profId, tipo: 'LICENCIA', desde: t.fecha, hasta: t.fecha })
      .execute();
    await falta(13);
    expect(await alertas()).toHaveLength(0);
  });

  it('si la notificación de alertas está apagada en Configuración, la alerta se abre igual (D-046 #2)', async () => {
    await sql`UPDATE configuracion SET valor = 'false' WHERE clave = 'alertas_notificar'`.execute(
      ctx.db,
    );
    await regla('FALTAS_CONSECUTIVAS', 1);
    await falta(5);
    expect(await alertas()).toHaveLength(1);
    expect(await notificacionesDe(prof.usuarioId)).toHaveLength(0);
  });

  it('crear una regla la evalúa enseguida; el Profesional no configura reglas', async () => {
    const sinPermiso = await prof.post('/api/v1/reglas-alerta', {
      nombre: 'Dos semanas',
      tipo: 'DIAS_SIN_ASISTIR',
      umbral: 14,
    });
    expect(sinPermiso.status).toBe(403);
    expect(
      (
        await lider.post('/api/v1/reglas-alerta', {
          nombre: 'Mal',
          tipo: 'DIAS_SIN_ASISTIR',
          umbral: 3,
        })
      ).body.error.campos,
    ).toHaveProperty('umbral');

    const r = await lider.post('/api/v1/reglas-alerta', {
      nombre: 'Dos semanas',
      tipo: 'DIAS_SIN_ASISTIR',
      umbral: 14,
    });
    expect(r.status).toBe(201);
    expect(r.body.alertasAbiertas).toBe(1); // ingresó hace 60 días y nunca vino
    const [alerta] = await alertas();
    expect(alerta).toMatchObject({ regla_id: r.body.id, valor: 60 });

    const repetida = await lider.post('/api/v1/reglas-alerta', {
      nombre: 'dos semanas',
      tipo: 'FALTAS_CONSECUTIVAS',
      umbral: 3,
    });
    expect(repetida.body.error.code).toBe('REGLA_REPETIDA');

    const editada = await lider.put(`/api/v1/reglas-alerta/${r.body.id}`, {
      nombre: 'Dos semanas sin venir',
      umbral: 21,
      cuentaAusenciasConAviso: true,
      activa: false,
    });
    expect(editada.status).toBe(200);
    const lista = await admin.get('/api/v1/reglas-alerta');
    expect(lista.body[0]).toMatchObject({ umbral: 21, activa: false, alertasAbiertas: 1 });
  });
});

describe('RF-55 y RF-56 · gestión y cierre de una alerta', () => {
  it('la gestión se guarda cifrada, se audita la consulta y la alerta se cierra cuando el paciente vuelve', async () => {
    await regla('FALTAS_CONSECUTIVAS', 1);
    await falta(10);
    const [alerta] = await alertas();
    const url = `/api/v1/alertas/${alerta!.id}`;

    expect((await recep.get(url)).status).toBe(403);
    expect((await otro.get(url)).status).toBe(404);
    expect((await otro.get('/api/v1/alertas')).body).toEqual([]);
    expect((await prof.get('/api/v1/alertas')).body).toHaveLength(1);

    const g = await prof.post(`${url}/gestiones`, {
      medio: 'LLAMADO',
      resultado: 'Atendió la madre: retoma la semana próxima (ficticio)',
      fecha: hoyCordoba(),
      hora: enCordoba(new Date()).hora,
    });
    expect(g.status).toBe(201);
    const fila = await ctx.db
      .selectFrom('gestion_alerta')
      .select('resultado')
      .where('id', '=', g.body.id)
      .executeTakeFirstOrThrow();
    expect(fila.resultado.includes(Buffer.from('retoma'))).toBe(false);

    const detalle = await lider.get(url);
    expect(detalle.status).toBe(200);
    expect(detalle.body.gestionesDetalle[0]).toMatchObject({
      medio: 'LLAMADO',
      resultado: 'Atendió la madre: retoma la semana próxima (ficticio)',
    });
    expect(detalle.body.puede).toMatchObject({ gestionar: true, cerrar: true, darDeBaja: true });
    expect((await prof.get(url)).body.puede).toMatchObject({ gestionar: true, cerrar: false });
    const consulta = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'ALERTA_CONSULTADA')
      .where('usuario_id', '=', lider.usuarioId)
      .execute();
    expect(consulta).toHaveLength(1);
    expect(JSON.stringify(consulta[0]!.detalle)).not.toContain('retoma');

    // Pendiente D-047 #9: un turno de un día pasado se finaliza después; el paciente retomó (RF-56).
    const t = await turnoPasado(2);
    const fin = await prof.post(`/api/v1/turnos/${t.id}/finalizar`, {});
    expect(fin.status).toBe(204);
    expect(await alertas()).toHaveLength(0);
    const [cerrada] = await alertas('CERRADA');
    expect(cerrada).toMatchObject({ cierre: 'RETOMO_ASISTENCIA' });
    const resumen = await prof.get(`/api/v1/pacientes/${paciente}/asistencia`);
    expect(resumen.body).toMatchObject({ riesgoAbandono: false, porcentaje: 50, rachaFaltas: 0 });
    expect(
      (
        await prof.post(`${url}/gestiones`, {
          medio: 'OTRO',
          resultado: 'Tarde',
          fecha: hoyCordoba(),
          hora: enCordoba(new Date()).hora,
        })
      ).body.error.code,
    ).toBe('ALERTA_ESTADO');
  });

  it('la baja por abandono pasa la admisión a BAJA y cierra las alertas abiertas del paciente', async () => {
    await regla('FALTAS_CONSECUTIVAS', 1);
    await regla('DIAS_SIN_ASISTIR', 30);
    await falta(4);
    const abiertas = await alertas();
    expect(abiertas).toHaveLength(2);
    const url = `/api/v1/alertas/${abiertas[0]!.id}/cerrar`;
    const cuerpo = { cierre: 'BAJA_POR_ABANDONO', motivo: 'No responde a los llamados (ficticio)' };

    // El Profesional no edita alertas.
    expect((await prof.post(url, cuerpo)).status).toBe(403);
    const r = await lider.post(url, cuerpo);
    expect(r.status).toBe(204);
    expect(await alertas()).toHaveLength(0);
    expect((await alertas('CERRADA')).map((a) => a.cierre)).toEqual([
      'BAJA_POR_ABANDONO',
      'BAJA_POR_ABANDONO',
    ]);
    const admision = await ctx.db
      .selectFrom('admision')
      .select('estado')
      .where('id', '=', admisionId)
      .executeTakeFirstOrThrow();
    expect(admision.estado).toBe('BAJA');
    const cambio = await ctx.db
      .selectFrom('cambio_estado_admision')
      .select(['motivo', 'responsable_id'])
      .where('admision_id', '=', admisionId)
      .where('estado', '=', 'BAJA')
      .executeTakeFirstOrThrow();
    expect(cambio).toMatchObject({ responsable_id: lider.usuarioId });
    expect(cambio.motivo).toContain('Baja por abandono');
  });

  it('cerrar sin efecto exige motivo; una alerta cerrada no se reabre ni se modifica', async () => {
    await regla('FALTAS_CONSECUTIVAS', 1);
    await falta(4);
    const [alerta] = await alertas();
    const url = `/api/v1/alertas/${alerta!.id}/cerrar`;
    expect((await admin.post(url, { cierre: 'SIN_EFECTO', motivo: '' })).status).toBe(400);
    expect(
      (await admin.post(url, { cierre: 'SIN_EFECTO', motivo: 'Se mudó (ficticio)' })).status,
    ).toBe(204);
    expect(
      (await admin.post(url, { cierre: 'SIN_EFECTO', motivo: 'Otra vez' })).body.error.code,
    ).toBe('ALERTA_ESTADO');
    await expect(
      sql`UPDATE alerta SET estado = 'ABIERTA', cierre = NULL, cerrada_en = NULL WHERE id = ${alerta!.id}`.execute(
        ctx.dbApp,
      ),
    ).rejects.toThrow();
    await expect(
      sql`DELETE FROM alerta WHERE id = ${alerta!.id}`.execute(ctx.dbApp),
    ).rejects.toThrow();
  });
});

describe('RN-13 · evaluación diaria', () => {
  it('corre una sola vez por día y cierra las alertas de quien ya no está en tratamiento', async () => {
    await ctx.db.deleteFrom('tarea_diaria').execute();
    await regla('DIAS_SIN_ASISTIR', 30);
    const primera = await evaluacionDiaria(ctx.dbApp);
    expect(primera).toMatchObject({ abiertas: 1 });
    expect(await evaluacionDiaria(ctx.dbApp)).toBeNull();

    await sql`UPDATE admision SET estado = 'ALTA' WHERE id = ${admisionId}`.execute(ctx.db);
    const otroDia = await evaluacionDiaria(ctx.dbApp, sumarDias(hoyCordoba(), 1));
    expect(otroDia).toMatchObject({ cerradas: 1 });
    expect((await alertas('CERRADA'))[0]).toMatchObject({ cierre: 'SIN_EFECTO' });
  });
});

describe('A3/A4 y RF-66 · notificaciones en la app', () => {
  it('cada usuario ve, cuenta y marca solo las suyas', async () => {
    await regla('FALTAS_CONSECUTIVAS', 1);
    await falta(3);
    const conteo = await prof.get('/api/v1/notificaciones/no-leidas');
    expect(conteo.body).toEqual({ cantidad: 1 });
    const lista = await prof.get('/api/v1/notificaciones');
    expect(lista.body.items[0]).toMatchObject({
      tipo: 'ALERTA_ABIERTA',
      leida: false,
      paciente: { id: paciente, nombre: 'Asistente' },
    });
    const id = lista.body.items[0].id;
    expect((await otro.post(`/api/v1/notificaciones/${id}/leida`)).status).toBe(404);
    expect((await otro.get('/api/v1/notificaciones')).body.items).toEqual([]);
    expect((await prof.post(`/api/v1/notificaciones/${id}/leida`)).status).toBe(204);
    expect((await prof.get('/api/v1/notificaciones/no-leidas')).body).toEqual({ cantidad: 0 });
    expect((await lider.post('/api/v1/notificaciones/leidas')).body).toEqual({ cantidad: 1 });
    // La API no borra notificaciones.
    await expect(sql`DELETE FROM notificacion`.execute(ctx.dbApp)).rejects.toThrow();
  });

  it('RF-07: el acceso de emergencia avisa al Líder del equipo del paciente', async () => {
    const r = await otro.post(`/api/v1/pacientes/${paciente}/historial/emergencia`, {
      motivo: 'Consulta urgente ficticia del paciente',
    });
    expect(r.status).toBe(201);
    const aviso = await notificacionesDe(lider.usuarioId, 'ACCESO_EMERGENCIA');
    expect(aviso).toHaveLength(1);
    expect(aviso[0]!.cuerpo).not.toContain('urgente');
    expect(await notificacionesDe(otro.usuarioId, 'ACCESO_EMERGENCIA')).toHaveLength(0);
    expect(await notificacionesDe(admin.usuarioId, 'ACCESO_EMERGENCIA')).toHaveLength(0);
  });
});
