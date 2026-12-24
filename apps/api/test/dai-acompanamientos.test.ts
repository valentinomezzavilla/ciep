import { diaDeLaSemana, hoyCordoba, instanteCordoba, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  extenderHorizonte,
  registrarSinCubrirTerminadas,
} from '../src/modules/dai-acompanamientos/generacion';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  limpiarUsuarios,
  type Cliente,
  type Contexto,
} from './helpers';

/**
 * Fase 2 · Etapa D3: acompañamientos generados desde el cronograma, ocupación compartida con la agenda,
 * registro de la jornada, suplencias, novedades y correcciones
 * (RF-D31 a RF-D37; RN-D02, RN-D07, RN-D08, RN-D09, RN-D10, RN-D14).
 */

let ctx: Contexto;
let admin: Cliente;

const API = '/api/v1/dai';
const hoy = () => hoyCordoba();
const manana = () => sumarDias(hoy(), 1);
const ayer = () => sumarDias(hoy(), -1);

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  await sql`UPDATE configuracion SET valor = '48'::jsonb WHERE clave = 'dai_plazo_registro_horas'`.execute(
    ctx.db,
  );
  admin = await entrarConAccesos('admin', [
    { portal: 'DAI', rol: 'ADMINISTRADOR' },
    { portal: 'CENTRO', rol: 'ADMINISTRADOR' },
  ]);
});

async function entrarConAccesos(nombre: string, accesos: { portal: string; rol: string }[]) {
  const correo = `${nombre}.d3@ciep.example`;
  await crearUsuarioDePrueba(ctx.db, { correo, accesos });
  return entrar(ctx.app, correo);
}

let correlativo = 0;
/** DAI disponible todos los días de 8 a 18. */
async function dai(apellido: string) {
  correlativo += 1;
  const r = await admin.post(`${API}/profesionales`, {
    nombre: 'Dai',
    apellido,
    email: `dai${correlativo}.d3@ciep.example`,
    especialidadIds: [],
    zonaIds: [],
  });
  expect(r.status).toBe(201);
  const franjas = [1, 2, 3, 4, 5, 6, 7].map((d) => ({
    diaSemana: d,
    desde: '08:00',
    hasta: '18:00',
  }));
  expect(
    (await admin.put(`${API}/profesionales/${r.body.id}/disponibilidad`, { franjas })).status,
  ).toBe(200);
  return r.body.id as string;
}

async function entrarComoDai(profesionalId: string, nombre: string) {
  const cliente = await entrarConAccesos(nombre, [{ portal: 'DAI', rol: 'PROFESIONAL_DAI' }]);
  await ctx.db
    .updateTable('profesional')
    .set({ usuario_id: cliente.usuarioId })
    .where('persona_id', '=', profesionalId)
    .execute();
  return cliente;
}

async function institucion(nombre = 'Escuela Ficticia D3') {
  const r = await admin.post(`${API}/instituciones`, { nombre, tipo: 'ESCUELA_COMUN' });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function paciente(apellido: string, institucionId: string) {
  const p = await ctx.db
    .insertInto('persona')
    .values({ nombre: 'Niño', apellido, fecha_nacimiento: '2018-03-10' })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('paciente')
    .values({ persona_id: p.id, institucion_id: institucionId })
    .execute();
  return p.id;
}

async function solicitud(pacienteId: string, franjas: object[]) {
  const r = await admin.post(`${API}/solicitudes`, {
    pacienteId,
    origen: 'FAMILIA',
    recibidaEl: hoy(),
    necesidad: 'Necesidad ficticia de prueba',
    franjas,
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

/** Asignación por la API desde `desde`, con una franja el día de la semana de esa fecha. */
async function asignarPorApi(
  profesionalId: string,
  desde = manana(),
  franja = { desde: '09:00', hasta: '11:00' },
) {
  const inst = await institucion(
    `Escuela ${correlativo}-${Math.random().toString(36).slice(2, 6)}`,
  );
  const pac = await paciente(`Prueba${correlativo}`, inst);
  const franjas = [{ diaSemana: diaDeLaSemana(desde), ...franja }];
  const sol = await solicitud(pac, franjas);
  const r = await admin.post(`${API}/asignaciones`, {
    solicitudId: sol,
    profesionalId,
    desde,
    franjas,
    justificacion: 'Prueba automática con advertencias posibles',
  });
  expect(r.status).toBe(201);
  return { asignacionId: r.body.id as string, pacienteId: pac, institucionId: inst };
}

/**
 * Asignación que empezó hace `dias` días con una franja el día de la semana de `diaDe`. La API solo crea
 * desde hoy: el pasado se carga directo en la base y las jornadas con la función de la base.
 */
async function asignacionPasada(profesionalId: string, diaDe: string, dias = 10, hasta = '23:59') {
  const inst = await institucion(`Escuela pasada ${Math.random().toString(36).slice(2, 7)}`);
  const pac = await paciente(`Pasado${correlativo}`, inst);
  const desde = sumarDias(hoy(), -dias);
  const s = await ctx.db
    .insertInto('solicitud_acompanamiento')
    .values({
      paciente_id: pac,
      institucion_id: inst,
      origen: 'CENTRO',
      recibida_el: desde,
      necesidad_cifrada: Buffer.from('x'),
      estado: 'CUBIERTA',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id } = await ctx.db
    .insertInto('asignacion_dai')
    .values({ solicitud_id: s.id, paciente_id: pac, institucion_id: inst, desde })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('tramo_asignacion')
    .values({ asignacion_id: id, profesional_id: profesionalId, desde, motivo_inicio: 'Inicial' })
    .execute();
  const [h, m] = hasta.split(':').map(Number);
  await ctx.db
    .insertInto('cronograma_asignacion')
    .values({
      asignacion_id: id,
      dia_semana: diaDeLaSemana(diaDe),
      minuto_desde: 0,
      minuto_hasta: Math.min(h! * 60 + m! + 1, 1440),
      vigente_desde: desde,
    })
    .execute();
  await sql`SELECT generar_acompanamientos(${id}::uuid, ${desde}::date, ${hoy()}::date)`.execute(
    ctx.db,
  );
  return { asignacionId: id, pacienteId: pac };
}

async function jornadas(asignacionId: string) {
  return ctx.db
    .selectFrom('acompanamiento')
    .selectAll()
    .where('asignacion_id', '=', asignacionId)
    .orderBy('inicio')
    .execute();
}

const fechaIso = (v: unknown) =>
  typeof v === 'string' ? v.slice(0, 10) : (v as Date).toISOString().slice(0, 10);

async function jornadaDel(asignacionId: string, fecha: string) {
  const f = (await jornadas(asignacionId)).find((j) => fechaIso(j.fecha) === fecha);
  expect(f).toBeDefined();
  return f!;
}

describe('RF-D31 · RN-D07 · generación desde el cronograma', () => {
  it('genera hasta el horizonte, nunca antes del inicio, sin duplicar, y el cierre cancela lo que sigue', async () => {
    const d = await dai('Generacion');
    const { asignacionId } = await asignarPorApi(d);
    let filas = await jornadas(asignacionId);
    // Mañana y cada 7 días hasta hoy + 27: 4 jornadas.
    expect(filas.map((f) => fechaIso(f.fecha))).toEqual(
      [0, 7, 14, 21].map((n) => sumarDias(manana(), n)),
    );
    expect(filas.every((f) => f.estado === 'PROGRAMADO' && f.sin_cobertura_motivo === null)).toBe(
      true,
    );
    expect(fechaIso(filas[0]!.fecha) >= manana()).toBe(true);
    const inicio = new Date(filas[0]!.inicio);
    expect(inicio.getTime()).toBe(instanteCordoba(manana(), '09:00').getTime());

    // La tarea diaria no duplica.
    await extenderHorizonte(ctx.db);
    expect(await jornadas(asignacionId)).toHaveLength(4);

    // Cada jornada cubierta ocupa el tiempo del DAI (AD-D09).
    const ocup = await ctx.db
      .selectFrom('ocupacion_profesional')
      .select('origen_id')
      .where('profesional_id', '=', d)
      .where('origen', '=', 'ACOMPANAMIENTO')
      .execute();
    expect(ocup).toHaveLength(4);

    const r = await admin.post(`${API}/asignaciones/${asignacionId}/cerrar`, {
      fecha: sumarDias(manana(), 7),
      motivo: 'Fin del ciclo lectivo (prueba)',
    });
    expect(r.status).toBe(204);
    filas = await jornadas(asignacionId);
    expect(filas.filter((f) => f.estado === 'PROGRAMADO')).toHaveLength(2);
    expect(filas.filter((f) => f.estado === 'CANCELADO').every((f) => f.motivo_cancelacion)).toBe(
      true,
    );
    // Lo cancelado libera el horario.
    const ocupDespues = await ctx.db
      .selectFrom('ocupacion_profesional')
      .select('id')
      .where('profesional_id', '=', d)
      .execute();
    expect(ocupDespues).toHaveLength(2);
  });

  it('el cambio de cronograma cancela lo programado desde la fecha y genera el horario nuevo', async () => {
    const d = await dai('Cronograma');
    const { asignacionId } = await asignarPorApi(d);
    const r = await admin.put(`${API}/asignaciones/${asignacionId}/cronograma`, {
      desde: sumarDias(manana(), 7),
      franjas: [{ diaSemana: diaDeLaSemana(manana()), desde: '13:00', hasta: '15:00' }],
      justificacion: 'Prueba automática con advertencias posibles',
    });
    expect(r.status).toBe(204);
    const vigentes = (await jornadas(asignacionId)).filter((f) => f.estado !== 'CANCELADO');
    expect(vigentes).toHaveLength(4);
    expect(new Date(vigentes[0]!.inicio).getTime()).toBe(
      instanteCordoba(manana(), '09:00').getTime(),
    );
    expect(new Date(vigentes[1]!.inicio).getTime()).toBe(
      instanteCordoba(sumarDias(manana(), 7), '13:00').getTime(),
    );
  });
});

describe('RN-D02 · RF-D37 · un solo registro del tiempo del profesional', () => {
  it('la base impide un turno del Centro encima de un acompañamiento, y una jornada sobre un turno nace sin cobertura', async () => {
    const d = await dai('Ambos');
    const { asignacionId } = await asignarPorApi(d);
    const j = await jornadaDel(asignacionId, manana());
    const tipo = await ctx.db
      .selectFrom('tipo_turno')
      .select('id')
      .where('es_sistema', '=', true)
      .executeTakeFirstOrThrow();
    const turno = (inicio: Date, fin: Date) =>
      ctx.db
        .insertInto('turno')
        .values({
          tipo_turno_id: tipo.id,
          profesional_id: d,
          modalidad: 'VIRTUAL',
          inicio,
          fin,
          creado_por: admin.usuarioId,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
    await expect(turno(new Date(j.inicio), new Date(j.fin))).rejects.toMatchObject({
      constraint: 'ocupacion_sin_superposicion',
    });

    // Un turno la semana siguiente, en el horario de la jornada que todavía no se generó.
    const otro = sumarDias(manana(), 28);
    const t = await turno(instanteCordoba(otro, '10:00'), instanteCordoba(otro, '10:45'));
    await sql`SELECT generar_acompanamientos(${asignacionId}::uuid, ${otro}::date, ${otro}::date)`.execute(
      ctx.db,
    );
    const conTurno = await jornadaDel(asignacionId, otro);
    expect(conTurno.sin_cobertura_motivo).toBe('CONFLICTO_TURNO');
    expect(
      await ctx.db
        .selectFrom('ocupacion_profesional')
        .select('id')
        .where('origen_id', '=', conTurno.id)
        .executeTakeFirst(),
    ).toBeUndefined();

    // Si el turno se cancela, la tarea diaria vuelve a cubrir la jornada.
    await ctx.db
      .updateTable('turno')
      .set({ estado: 'CANCELADO', motivo_cambio: 'Prueba', origen_cancelacion: 'CENTRO' })
      .where('id', '=', t.id)
      .execute();
    const { reevaluarCobertura } = await import('../src/modules/dai-acompanamientos/generacion');
    expect(await reevaluarCobertura(ctx.db, d)).toBe(1);
    expect((await jornadaDel(asignacionId, otro)).sin_cobertura_motivo).toBeNull();
  });
});

describe('Plan §6.3 · licencias y suplencias (RF-D35, CU-D09)', () => {
  it('una licencia deja las jornadas sin cobertura; un suplente las cubre; anularla las devuelve al titular', async () => {
    const titular = await dai('Titular');
    const suplente = await dai('Suplente');
    const clienteSuplente = await entrarComoDai(suplente, 'suplente');
    const { asignacionId } = await asignarPorApi(titular);
    const lic = await admin.post(`/api/v1/profesionales/${titular}/licencias`, {
      tipo: 'LICENCIA',
      desde: manana(),
      hasta: sumarDias(manana(), 7),
    });
    expect(lic.status).toBe(201);
    const filas = await jornadas(asignacionId);
    expect(filas.map((f) => f.sin_cobertura_motivo)).toEqual(['LICENCIA', 'LICENCIA', null, null]);

    const sinCob = await admin.get(`${API}/acompanamientos/sin-cobertura`);
    expect(sinCob.status).toBe(200);
    expect(sinCob.body.map((x: { id: string }) => x.id)).toEqual([filas[0]!.id, filas[1]!.id]);
    expect(sinCob.body[0].sinCobertura).toBe('LICENCIA');

    // CU-D09: el suplente libre figura entre los candidatos; ocupado, no figura y no se puede asignar.
    const libres = await admin.get(`${API}/acompanamientos/${filas[0]!.id}/suplentes`);
    expect(libres.status).toBe(200);
    const ids = (r: { body: { id: string }[] }) => r.body.map((x) => x.id);
    expect(ids(libres)).toContain(suplente);
    expect(ids(libres)).not.toContain(titular);
    const otra = await asignarPorApi(suplente);
    const ocupados = await admin.get(`${API}/acompanamientos/${filas[0]!.id}/suplentes`);
    expect(ids(ocupados)).not.toContain(suplente);
    expect(
      (await clienteSuplente.get(`${API}/acompanamientos/${filas[0]!.id}/suplentes`)).status,
    ).toBe(403);
    const r1 = await admin.post(`${API}/acompanamientos/${filas[0]!.id}/suplente`, {
      profesionalId: suplente,
    });
    expect(r1.status).toBe(409);
    expect(r1.body.error.code).toBe('SUPLENTE_OCUPADO');
    await admin.post(`${API}/asignaciones/${otra.asignacionId}/cerrar`, {
      fecha: manana(),
      motivo: 'Libera el horario (prueba)',
    });
    await ctx.db
      .updateTable('acompanamiento')
      .set({ estado: 'CANCELADO', motivo_cancelacion: 'Prueba', cancelado_en: sql`now()` })
      .where('asignacion_id', '=', otra.asignacionId)
      .where('estado', '=', 'PROGRAMADO')
      .execute();

    const r2 = await admin.post(`${API}/acompanamientos/${filas[0]!.id}/suplente`, {
      profesionalId: suplente,
    });
    expect(r2.status).toBe(204);
    const ocupa = await ctx.db
      .selectFrom('ocupacion_profesional')
      .select('profesional_id')
      .where('origen_id', '=', filas[0]!.id)
      .executeTakeFirstOrThrow();
    expect(ocupa.profesional_id).toBe(suplente);

    // El suplente ve la jornada en su agenda, pero al paciente recién desde el día de la jornada.
    const ag = await clienteSuplente.get(
      `${API}/agenda?desde=${manana()}&hasta=${sumarDias(manana(), 7)}`,
    );
    expect(ag.status).toBe(200);
    expect(ag.body.items).toHaveLength(1);
    expect(ag.body.items[0].suplente.id).toBe(suplente);
    expect(ag.body.items[0].paciente).toBeNull();
    expect(ag.body.items[0].puedeRegistrar).toBe(false);
    const notif = await ctx.db
      .selectFrom('notificacion')
      .select(['titulo', 'cuerpo'])
      .where('usuario_id', '=', clienteSuplente.usuarioId)
      .where('tipo', '=', 'DAI_SUPLENCIA')
      .execute();
    expect(notif).toHaveLength(1);

    // Quitar al suplente: vuelve a estar sin cobertura por la licencia.
    expect(
      (await admin.post(`${API}/acompanamientos/${filas[0]!.id}/quitar-suplente`, {})).status,
    ).toBe(204);
    expect((await jornadas(asignacionId))[0]!.sin_cobertura_motivo).toBe('LICENCIA');

    // Anular la licencia: el titular vuelve a cubrir sus jornadas.
    const anular = await admin.post(
      `/api/v1/profesionales/${titular}/licencias/${lic.body.id}/anular`,
      {},
    );
    expect(anular.status).toBe(204);
    expect((await jornadas(asignacionId)).every((f) => f.sin_cobertura_motivo === null)).toBe(true);
  });

  it('una jornada que terminó sin cubrir se registra sola como "DAI ausente con aviso"', async () => {
    const d = await dai('SinCubrir');
    const { asignacionId } = await asignacionPasada(d, ayer());
    const j = await jornadaDel(asignacionId, ayer());
    await ctx.db
      .updateTable('acompanamiento')
      .set({ sin_cobertura_motivo: 'LICENCIA' })
      .where('id', '=', j.id)
      .execute();
    expect(await registrarSinCubrirTerminadas(ctx.db)).toBeGreaterThanOrEqual(1);
    const despues = await jornadaDel(asignacionId, ayer());
    expect(despues.estado).toBe('REGISTRADO');
    expect(despues.resultado).toBe('DAI_AUSENTE_CON_AVISO');
    expect(despues.registro_automatico).toBe(true);
  });
});

describe('RF-D33 · RF-D34 · RF-D36 · RN-D08 · RN-D09 · registro de la jornada', () => {
  it('el DAI registra llegada, salida, resultado con motivo y novedades cifradas, una sola vez y en plazo', async () => {
    const d = await dai('Registra');
    const cliente = await entrarComoDai(d, 'registra');
    const { asignacionId } = await asignacionPasada(d, ayer());
    const j = await jornadaDel(asignacionId, ayer());

    const ag = await cliente.get(`${API}/agenda?desde=${ayer()}&hasta=${ayer()}`);
    expect(ag.body.items[0].puedeRegistrar).toBe(true);
    expect(ag.body.items[0].paciente).not.toBeNull();

    expect((await cliente.post(`${API}/acompanamientos/${j.id}/llegada`, {})).status).toBe(204);
    expect((await cliente.post(`${API}/acompanamientos/${j.id}/llegada`, {})).status).toBe(409);
    expect((await cliente.post(`${API}/acompanamientos/${j.id}/salida`, {})).status).toBe(204);

    // RN-D08: un resultado distinto de "realizado" exige motivo; el DAI no registra su propia ausencia.
    const sinMotivo = await cliente.post(`${API}/acompanamientos/${j.id}/resultado`, {
      resultado: 'PACIENTE_AUSENTE',
    });
    expect(sinMotivo.status).toBe(400);
    const ausencia = await cliente.post(`${API}/acompanamientos/${j.id}/resultado`, {
      resultado: 'DAI_AUSENTE_SIN_AVISO',
    });
    expect(ausencia.status).toBe(400);
    const ok = await cliente.post(`${API}/acompanamientos/${j.id}/resultado`, {
      resultado: 'PACIENTE_AUSENTE',
      motivoResultado: 'Motivo ficticio de salud',
    });
    expect(ok.status).toBe(204);
    const otra = await cliente.post(`${API}/acompanamientos/${j.id}/resultado`, {
      resultado: 'REALIZADO',
    });
    expect(otra.status).toBe(409);
    expect(otra.body.error.code).toBe('YA_REGISTRADO');

    const nov = await cliente.post(`${API}/acompanamientos/${j.id}/novedades`, {
      texto: 'Novedad ficticia de la jornada',
    });
    expect(nov.status).toBe(201);

    // Lo sensible queda cifrado en la base.
    const fila = await ctx.db
      .selectFrom('acompanamiento')
      .select(['motivo_resultado_cifrado', 'registrado_por', 'llegada_en', 'salida_en', 'estado'])
      .where('id', '=', j.id)
      .executeTakeFirstOrThrow();
    expect(fila.estado).toBe('REGISTRADO');
    expect(fila.registrado_por).toBe(cliente.usuarioId);
    expect(fila.llegada_en).not.toBeNull();
    expect(fila.motivo_resultado_cifrado!.toString('utf8')).not.toContain('ficticio');
    const n = await ctx.db
      .selectFrom('novedad_acompanamiento')
      .select('texto_cifrado')
      .where('acompanamiento_id', '=', j.id)
      .executeTakeFirstOrThrow();
    expect(n.texto_cifrado.toString('utf8')).not.toContain('Novedad');

    // La ficha descifra y la lectura queda auditada.
    const ficha = await cliente.get(`${API}/acompanamientos/${j.id}`);
    expect(ficha.status).toBe(200);
    expect(ficha.body.motivoResultado).toBe('Motivo ficticio de salud');
    expect(ficha.body.novedades.map((x: { texto: string }) => x.texto)).toEqual([
      'Novedad ficticia de la jornada',
    ]);
    const lectura = await ctx.db
      .selectFrom('evento_auditoria')
      .select('accion')
      .where('usuario_id', '=', cliente.usuarioId)
      .where('accion', '=', 'LECTURA_CLINICA')
      .where('recurso_id', '=', j.id)
      .execute();
    expect(lectura).toHaveLength(1);
  });

  it('fuera de plazo el DAI no registra; el Administrador corrige con motivo y queda el historial', async () => {
    const d = await dai('Vencido');
    const cliente = await entrarComoDai(d, 'vencido');
    const hace3 = sumarDias(hoy(), -3);
    const { asignacionId } = await asignacionPasada(d, hace3);
    const j = await jornadaDel(asignacionId, hace3);

    const tarde = await cliente.post(`${API}/acompanamientos/${j.id}/resultado`, {
      resultado: 'REALIZADO',
    });
    expect(tarde.status).toBe(409);
    expect(tarde.body.error.code).toBe('FUERA_DE_PLAZO');
    // Nadie corrige una jornada propia.
    expect(
      (
        await cliente.post(`${API}/acompanamientos/${j.id}/corregir`, {
          resultado: 'REALIZADO',
          motivo: 'Me olvidé de cargarla',
        })
      ).status,
    ).toBe(403);

    const corr = await admin.post(`${API}/acompanamientos/${j.id}/corregir`, {
      resultado: 'DAI_AUSENTE_SIN_AVISO',
      motivoResultado: 'No se presentó (prueba)',
      motivo: 'Carga fuera de plazo (prueba)',
    });
    expect(corr.status).toBe(204);
    const corr2 = await admin.post(`${API}/acompanamientos/${j.id}/corregir`, {
      resultado: 'REALIZADO',
      motivo: 'Se confirmó que asistió (prueba)',
    });
    expect(corr2.status).toBe(204);
    const ficha = await admin.get(`${API}/acompanamientos/${j.id}`);
    expect(ficha.body.resultado).toBe('REALIZADO');
    expect(
      ficha.body.correcciones.map((c: { resultadoAnterior: string | null }) => c.resultadoAnterior),
    ).toEqual([null, 'DAI_AUSENTE_SIN_AVISO']);
  });

  it('una jornada futura todavía no se registra', async () => {
    const d = await dai('Futuro');
    const cliente = await entrarComoDai(d, 'futuro');
    const { asignacionId } = await asignarPorApi(d, sumarDias(hoy(), 2));
    const j = (await jornadas(asignacionId))[0]!;
    const r = await cliente.post(`${API}/acompanamientos/${j.id}/llegada`, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('TODAVIA_NO');
  });
});

describe('RN-D10 · RN-D14 · acceso del DAI a sus jornadas y a sus pacientes', () => {
  it('tras el traspaso el DAI saliente conserva sus jornadas pasadas sin el paciente y el nuevo recibe las que siguen', async () => {
    const viejo = await dai('Saliente');
    const nuevo = await dai('Entrante');
    const clienteViejo = await entrarComoDai(viejo, 'saliente');
    const clienteNuevo = await entrarComoDai(nuevo, 'entrante');
    const { asignacionId, pacienteId } = await asignacionPasada(viejo, ayer());
    await sql`SELECT generar_acompanamientos(${asignacionId}::uuid, ${hoy()}::date, ${sumarDias(hoy(), 13)}::date)`.execute(
      ctx.db,
    );
    const pasada = await jornadaDel(asignacionId, ayer());

    // Antes del traspaso: ve al paciente y lo encuentra en "Pacientes".
    const pac = await clienteViejo.get(`${API}/pacientes`);
    expect(pac.body.map((p: { id: string }) => p.id)).toEqual([pacienteId]);
    // El otro DAI no ve ni la jornada ni al paciente.
    expect((await clienteNuevo.get(`${API}/acompanamientos/${pasada.id}`)).status).toBe(403);
    expect((await clienteNuevo.get(`${API}/pacientes/${pacienteId}`)).status).toBe(403);

    const r = await admin.post(`${API}/asignaciones/${asignacionId}/reemplazar`, {
      profesionalId: nuevo,
      fecha: hoy(),
      motivo: 'Cambio de DAI (prueba)',
      justificacion: 'Prueba automática con advertencias posibles',
    });
    expect(r.status).toBe(204);

    const desde = sumarDias(hoy(), -10);
    const hasta = sumarDias(hoy(), 13);
    const agViejo = await clienteViejo.get(`${API}/agenda?desde=${desde}&hasta=${hasta}`);
    expect(agViejo.body.items.length).toBeGreaterThan(0);
    expect(agViejo.body.items.every((x: { fecha: string }) => x.fecha < hoy())).toBe(true);
    expect(agViejo.body.items.every((x: { paciente: unknown }) => x.paciente === null)).toBe(true);
    const fichaVieja = await clienteViejo.get(`${API}/acompanamientos/${pasada.id}`);
    expect(fichaVieja.status).toBe(200);
    expect(fichaVieja.body.paciente).toBeNull();
    expect(fichaVieja.body.novedades).toEqual([]);
    expect((await clienteViejo.get(`${API}/pacientes`)).body).toEqual([]);

    const agNuevo = await clienteNuevo.get(`${API}/agenda?desde=${desde}&hasta=${hasta}`);
    expect(agNuevo.body.items.length).toBeGreaterThan(0);
    expect(
      agNuevo.body.items.every((x: { titular: { id: string } }) => x.titular.id === nuevo),
    ).toBe(true);
    expect(agNuevo.body.items[0].paciente.id).toBe(pacienteId);
  });

  it('la ficha del paciente para el DAI tiene lo mínimo y los vínculos que reciben avisos (P3), y se audita', async () => {
    const d = await dai('Minimo');
    const cliente = await entrarComoDai(d, 'minimo');
    const { pacienteId } = await asignacionPasada(d, ayer());
    const persona = async (apellido: string) =>
      (
        await ctx.db
          .insertInto('persona')
          .values({ nombre: 'Familiar', apellido, telefono: '3510000000' })
          .returning('id')
          .executeTakeFirstOrThrow()
      ).id;
    await ctx.db
      .insertInto('vinculo_paciente')
      .values([
        {
          paciente_id: pacienteId,
          persona_id: await persona('Avisos'),
          tipo_vinculo: 'MADRE',
          recibe_avisos: true,
          desde: sumarDias(hoy(), -30),
        },
        {
          paciente_id: pacienteId,
          persona_id: await persona('SinAvisos'),
          tipo_vinculo: 'TIO',
          recibe_avisos: false,
          desde: sumarDias(hoy(), -30),
        },
      ])
      .execute();
    const r = await cliente.get(`${API}/pacientes/${pacienteId}`);
    expect(r.status).toBe(200);
    expect(r.body.edad).toBeGreaterThan(0);
    expect(r.body.vinculos).toEqual([
      { nombre: 'Avisos, Familiar', relacion: 'MADRE', telefono: '3510000000' },
    ]);
    expect(r.body.asignaciones).toHaveLength(1);
    expect(r.body.asignaciones[0].franjas).toHaveLength(1);
    expect(Object.keys(r.body)).not.toContain('documento');
    const audit = await ctx.db
      .selectFrom('evento_auditoria')
      .select('accion')
      .where('usuario_id', '=', cliente.usuarioId)
      .where('accion', '=', 'PACIENTE_FICHA_CONSULTADA')
      .execute();
    expect(audit).toHaveLength(1);
  });
});
