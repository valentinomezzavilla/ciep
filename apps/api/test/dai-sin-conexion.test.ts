import { diaDeLaSemana, hoyCordoba, instanteCordoba, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  limpiarUsuarios,
  type Cliente,
  type Contexto,
} from './helpers';

/**
 * Fase 2 · Etapa D4: vista Hoy y sincronización de lo registrado sin señal (RNF-D01 a RNF-D03, plan §6.4).
 */

let ctx: Contexto;
let admin: Cliente;

const API = '/api/v1/dai';
const hoy = () => hoyCordoba();
const ayer = () => sumarDias(hoy(), -1);
const hace = (ms: number) => new Date(Date.now() - ms).toISOString();
const HORA = 3_600_000;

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
  const correo = `${nombre}.d4@ciep.example`;
  await crearUsuarioDePrueba(ctx.db, { correo, accesos });
  return entrar(ctx.app, correo);
}

let correlativo = 0;
async function dai(apellido: string) {
  correlativo += 1;
  const r = await admin.post(`${API}/profesionales`, {
    nombre: 'Dai',
    apellido,
    email: `dai${correlativo}.d4@ciep.example`,
    especialidadIds: [],
    zonaIds: [],
  });
  expect(r.status).toBe(201);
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

/**
 * Asignación que empezó hace 10 días, con una franja de todo el día el día de la semana de `diaDe`.
 * Las jornadas se generan con la función de la base hasta hoy.
 */
async function asignacionPasada(profesionalId: string, diaDe: string) {
  const r = await admin.post(`${API}/instituciones`, {
    nombre: `Escuela D4 ${Math.random().toString(36).slice(2, 7)}`,
    tipo: 'ESCUELA_COMUN',
  });
  expect(r.status).toBe(201);
  const inst = r.body.id as string;
  const p = await ctx.db
    .insertInto('persona')
    .values({ nombre: 'Niño', apellido: `SinSeñal${correlativo}`, fecha_nacimiento: '2018-03-10' })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db.insertInto('paciente').values({ persona_id: p.id, institucion_id: inst }).execute();
  const desde = sumarDias(hoy(), -10);
  const s = await ctx.db
    .insertInto('solicitud_acompanamiento')
    .values({
      paciente_id: p.id,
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
    .values({ solicitud_id: s.id, paciente_id: p.id, institucion_id: inst, desde })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('tramo_asignacion')
    .values({ asignacion_id: id, profesional_id: profesionalId, desde, motivo_inicio: 'Inicial' })
    .execute();
  await ctx.db
    .insertInto('cronograma_asignacion')
    .values({
      asignacion_id: id,
      dia_semana: diaDeLaSemana(diaDe),
      minuto_desde: 0,
      minuto_hasta: 1440,
      vigente_desde: desde,
    })
    .execute();
  await sql`SELECT generar_acompanamientos(${id}::uuid, ${desde}::date, ${hoy()}::date)`.execute(
    ctx.db,
  );
  const filas = await ctx.db
    .selectFrom('acompanamiento')
    .selectAll()
    .where('asignacion_id', '=', id)
    .orderBy('inicio')
    .execute();
  return { asignacionId: id, jornadas: filas };
}

const ultima = <T>(xs: T[]) => xs[xs.length - 1]!;
/** Un instante de hoy que ya pasó (al menos un minuto después de la medianoche de Córdoba). */
function antesDeAhora(ms: number) {
  const inicioDia = instanteCordoba(hoy(), '00:00').getTime();
  return new Date(Math.max(inicioDia + 60_000, Date.now() - ms)).toISOString();
}

describe('RNF-D01 · vista Hoy', () => {
  it('muestra las jornadas de hoy que cubre el DAI y las de días anteriores todavía en plazo', async () => {
    const d = await dai('Hoy');
    const otro = await dai('Otro');
    const cliente = await entrarComoDai(d, 'hoy');
    const deHoy = await asignacionPasada(d, hoy());
    const deAyer = await asignacionPasada(d, ayer());
    await asignacionPasada(otro, hoy());

    const r = await cliente.get(`${API}/hoy`);
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body.fecha).toBe(hoy());
    expect(r.body.horasSinConexion).toBe(12);
    expect(r.body.jornadas.map((j: { id: string }) => j.id)).toEqual([ultima(deHoy.jornadas).id]);
    expect(r.body.jornadas[0]).toMatchObject({ puedeRegistrar: true, llegadaEn: null });
    expect(r.body.jornadas[0].paciente.nombre).toMatch(/SinSeñal/);
    // La de hace 8 días ya venció: no figura.
    expect(r.body.pendientes.map((j: { id: string }) => j.id)).toEqual([
      ultima(deAyer.jornadas).id,
    ]);

    // Quien no tiene ficha DAI no tiene jornadas propias.
    const deAdmin = await admin.get(`${API}/hoy`);
    expect(deAdmin.status).toBe(200);
    expect(deAdmin.body.jornadas).toEqual([]);
    expect(deAdmin.body.pendientes).toEqual([]);
  });

  it('RNF-D03: ninguna respuesta de la API se guarda en el navegador', async () => {
    const r = await admin.get('/api/v1/auth/me');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers.etag).toBeUndefined();
  });
});

describe('RNF-D02 · sincronización de lo registrado sin señal', () => {
  it('aplica llegada, salida y "realizado" con las horas del celular, marca sin conexión y es idempotente', async () => {
    const d = await dai('Sincro');
    const cliente = await entrarComoDai(d, 'sincro');
    const j = ultima((await asignacionPasada(d, hoy())).jornadas);
    const llegadaEn = antesDeAhora(30 * 60_000);
    const salidaEn = antesDeAhora(60_000);
    const item = {
      acompanamientoId: j.id,
      llegadaEn,
      salidaEn,
      resultado: 'REALIZADO',
      horaDispositivo: salidaEn,
    };
    const r = await cliente.post(`${API}/acompanamientos/sincronizar`, { items: [item] });
    expect(r.status).toBe(200);
    expect(r.body.resultados).toEqual([{ acompanamientoId: j.id, estado: 'ACEPTADO' }]);

    const f = await ctx.db
      .selectFrom('acompanamiento')
      .selectAll()
      .where('id', '=', j.id)
      .executeTakeFirstOrThrow();
    expect(f).toMatchObject({
      estado: 'REGISTRADO',
      resultado: 'REALIZADO',
      sin_conexion: true,
      registrado_por: cliente.usuarioId,
      registro_automatico: false,
    });
    expect((f.llegada_en as Date).toISOString()).toBe(llegadaEn);
    expect((f.salida_en as Date).toISOString()).toBe(salidaEn);
    expect((f.hora_dispositivo as Date).toISOString()).toBe(salidaEn);

    const auditoria = () =>
      ctx.db
        .selectFrom('evento_auditoria')
        .select(['accion', 'detalle'])
        .where('recurso_id', '=', j.id)
        .where('usuario_id', '=', cliente.usuarioId)
        .orderBy('accion')
        .execute();
    const eventos = await auditoria();
    expect(eventos.map((e) => e.accion)).toEqual([
      'ACOMPANAMIENTO_LLEGADA',
      'ACOMPANAMIENTO_REGISTRADO',
      'ACOMPANAMIENTO_SALIDA',
    ]);
    expect(eventos.every((e) => (e.detalle as { sinConexion?: boolean }).sinConexion)).toBe(true);

    // Reenviar lo mismo (se cortó la señal antes de la respuesta) no cambia nada.
    const otra = await cliente.post(`${API}/acompanamientos/sincronizar`, { items: [item] });
    expect(otra.body.resultados).toEqual([{ acompanamientoId: j.id, estado: 'ACEPTADO' }]);
    expect(await auditoria()).toHaveLength(3);
  });

  it('revalida autor, plazo y horas, y responde por ítem', async () => {
    const d = await dai('Rechazos');
    const ajeno = await dai('Ajeno');
    const cliente = await entrarComoDai(d, 'rechazos');
    const propias = (await asignacionPasada(d, hoy())).jornadas;
    const deHoy = ultima(propias);
    const vencida = propias[propias.length - 2]!; // hace 7 días: fuera de las 48 horas
    const deAyer = ultima((await asignacionPasada(d, ayer())).jornadas);
    const deOtro = ultima((await asignacionPasada(ajeno, hoy())).jornadas);
    // La de ayer ya se registró con señal, con otro resultado.
    expect(
      (
        await cliente.post(`${API}/acompanamientos/${deAyer.id}/resultado`, {
          resultado: 'PACIENTE_AUSENTE',
          motivoResultado: 'Aviso de la familia (prueba)',
        })
      ).status,
    ).toBe(204);

    const ahora = new Date().toISOString();
    const r = await cliente.post(`${API}/acompanamientos/sincronizar`, {
      items: [
        { acompanamientoId: deOtro.id, resultado: 'REALIZADO', horaDispositivo: ahora },
        { acompanamientoId: vencida.id, resultado: 'REALIZADO', horaDispositivo: ahora },
        { acompanamientoId: deAyer.id, resultado: 'REALIZADO', horaDispositivo: ahora },
        {
          acompanamientoId: deHoy.id,
          llegadaEn: hace(3 * 24 * HORA),
          horaDispositivo: ahora,
        },
        {
          acompanamientoId: '00000000-0000-4000-8000-000000000000',
          resultado: 'REALIZADO',
          horaDispositivo: hace(13 * HORA),
        },
      ],
    });
    expect(r.status).toBe(200);
    expect(
      r.body.resultados.map((x: { estado: string; codigo?: string }) => [x.estado, x.codigo]),
    ).toEqual([
      ['RECHAZADO', 'NO_AUTORIZADO'],
      ['RECHAZADO', 'FUERA_DE_PLAZO'],
      ['RECHAZADO', 'YA_REGISTRADO'],
      ['RECHAZADO', 'HORA_INVALIDA'],
      ['RECHAZADO', 'VENCIDO'],
    ]);

    // Un reloj adelantado se rechaza; el mismo ítem con hora correcta, en el mismo lote, no.
    const r2 = await cliente.post(`${API}/acompanamientos/sincronizar`, {
      items: [
        {
          acompanamientoId: deHoy.id,
          llegadaEn: antesDeAhora(60_000),
          horaDispositivo: new Date(Date.now() + 2 * HORA).toISOString(),
        },
      ],
    });
    expect(r2.body.resultados[0]).toMatchObject({ estado: 'RECHAZADO', codigo: 'HORA_INVALIDA' });
    const r3 = await cliente.post(`${API}/acompanamientos/sincronizar`, {
      items: [
        {
          acompanamientoId: deHoy.id,
          llegadaEn: antesDeAhora(60_000),
          horaDispositivo: new Date().toISOString(),
        },
      ],
    });
    expect(r3.body.resultados[0]).toEqual({ acompanamientoId: deHoy.id, estado: 'ACEPTADO' });
    const f = await ctx.db
      .selectFrom('acompanamiento')
      .select(['estado', 'llegada_en', 'sin_conexion'])
      .where('id', '=', deHoy.id)
      .executeTakeFirstOrThrow();
    expect(f.estado).toBe('PROGRAMADO');
    expect(f.llegada_en).not.toBeNull();
    expect(f.sin_conexion).toBe(true);
    // Nada cambió en las rechazadas.
    const otra = await ctx.db
      .selectFrom('acompanamiento')
      .select(['estado', 'resultado'])
      .where('id', 'in', [deOtro.id, vencida.id, deAyer.id])
      .execute();
    expect(otra.map((x) => x.resultado).sort()).toEqual(['PACIENTE_AUSENTE', null, null]);
  });

  it('sin señal no se guarda un resultado con motivo; el lote se valida', async () => {
    const d = await dai('Valida');
    const cliente = await entrarComoDai(d, 'valida');
    const j = ultima((await asignacionPasada(d, hoy())).jornadas);
    const ahora = new Date().toISOString();
    const conMotivo = await cliente.post(`${API}/acompanamientos/sincronizar`, {
      items: [{ acompanamientoId: j.id, resultado: 'PACIENTE_AUSENTE', horaDispositivo: ahora }],
    });
    expect(conMotivo.status).toBe(400);
    const repetidos = await cliente.post(`${API}/acompanamientos/sincronizar`, {
      items: [
        { acompanamientoId: j.id, llegadaEn: ahora, horaDispositivo: ahora },
        { acompanamientoId: j.id, salidaEn: ahora, horaDispositivo: ahora },
      ],
    });
    expect(repetidos.status).toBe(400);
    const vacio = await cliente.post(`${API}/acompanamientos/sincronizar`, {
      items: [{ acompanamientoId: j.id, horaDispositivo: ahora }],
    });
    expect(vacio.status).toBe(400);
    // Sin permiso de registrar (Dirección solo ve), ni siquiera entra.
    const direccion = await entrarConAccesos('direccion', [{ portal: 'DAI', rol: 'DIRECCION' }]);
    const r = await direccion.post(`${API}/acompanamientos/sincronizar`, {
      items: [{ acompanamientoId: j.id, resultado: 'REALIZADO', horaDispositivo: ahora }],
    });
    expect(r.status).toBe(403);
  });
});
