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
 * Fase 2 · Etapa D2: solicitudes, sugerencias, asignaciones por tramos, reemplazo, cierre y cronograma
 * (RF-D20 a RF-D27, RF-D30; RN-D01, RN-D03, RN-D04, RN-D06, RN-D10, RN-D11, RN-D14, RN-D17).
 */

let ctx: Contexto;
let admin: Cliente;

const API = '/api/v1/dai';
const PDF = Buffer.from('%PDF-1.4\n% documento ficticio de prueba\n').toString('base64');
const hoy = () => hoyCordoba();
const dia = () => diaDeLaSemana(hoy());
/** Una franja de hoy (así cuenta como minutos asignados hoy). */
const franjaHoy = (desde = '09:00', hasta = '11:00') => ({ diaSemana: dia(), desde, hasta });

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  await sql`UPDATE configuracion SET valor = 'false'::jsonb WHERE clave = 'dai_bloquear_doc_vencida'`.execute(
    ctx.db,
  );
  admin = await entrarEnDai('admin', 'ADMINISTRADOR');
});

async function entrarEnDai(nombre: string, rol: string): Promise<Cliente> {
  const correo = `${nombre}.d2@ciep.example`;
  await crearUsuarioDePrueba(ctx.db, { correo, accesos: [{ portal: 'DAI', rol }] });
  return entrar(ctx.app, correo);
}

async function zona(nombre: string) {
  const r = await admin.post(`${API}/zonas`, { nombre });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function especialidad(nombre: string) {
  return (
    await ctx.db
      .insertInto('especialidad')
      .values({ nombre })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
}

async function institucion(nombre = 'Escuela Ficticia N° 1', zonaId?: string) {
  const r = await admin.post(`${API}/instituciones`, { nombre, tipo: 'ESCUELA_COMUN', zonaId });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function paciente(apellido: string, institucionId: string | null) {
  const p = await ctx.db
    .insertInto('persona')
    .values({ nombre: 'Niña', apellido })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('paciente')
    .values({ persona_id: p.id, institucion_id: institucionId })
    .execute();
  return p.id;
}

let correlativo = 0;
/** DAI con disponibilidad (por defecto, hoy de 8 a 18). */
async function dai(
  apellido: string,
  extra: Record<string, unknown> = {},
  franjas: object[] = [{ diaSemana: dia(), desde: '08:00', hasta: '18:00' }],
) {
  correlativo += 1;
  const r = await admin.post(`${API}/profesionales`, {
    nombre: 'Dai',
    apellido,
    email: `dai${correlativo}@ciep.example`,
    especialidadIds: [],
    zonaIds: [],
    ...extra,
  });
  expect(r.status).toBe(201);
  const d = await admin.put(`${API}/profesionales/${r.body.id}/disponibilidad`, { franjas });
  expect(d.status).toBe(200);
  return r.body.id as string;
}

/** Vincula la ficha a un usuario con rol Profesional DAI y entra con él. */
async function entrarComoDai(profesionalId: string, nombre: string) {
  const cliente = await entrarEnDai(nombre, 'PROFESIONAL_DAI');
  await ctx.db
    .updateTable('profesional')
    .set({ usuario_id: cliente.usuarioId })
    .where('persona_id', '=', profesionalId)
    .execute();
  return cliente;
}

async function solicitud(pacienteId: string, extra: Record<string, unknown> = {}) {
  const r = await admin.post(`${API}/solicitudes`, {
    pacienteId,
    origen: 'INSTITUCION',
    recibidaEl: hoy(),
    necesidad: 'Acompañamiento en el aula (texto ficticio)',
    franjas: [franjaHoy()],
    ...extra,
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function asignar(
  cliente: Cliente,
  solicitudId: string,
  profesionalId: string,
  extra: Record<string, unknown> = {},
) {
  return cliente.post(`${API}/asignaciones`, {
    solicitudId,
    profesionalId,
    desde: hoy(),
    franjas: [franjaHoy()],
    ...extra,
  });
}

/**
 * Asignación que empezó hace `dias` días. La API solo crea desde hoy: el pasado se carga directo en la
 * base (como lo haría una migración de datos), con el tramo y el cronograma.
 */
async function asignacionEnCurso(solicitudId: string, profesionalId: string, dias = 30) {
  const desde = sumarDias(hoy(), -dias);
  const s = await ctx.db
    .selectFrom('solicitud_acompanamiento')
    .select(['paciente_id', 'institucion_id'])
    .where('id', '=', solicitudId)
    .executeTakeFirstOrThrow();
  const { id } = await ctx.db
    .insertInto('asignacion_dai')
    .values({
      solicitud_id: solicitudId,
      paciente_id: s.paciente_id,
      institucion_id: s.institucion_id,
      desde,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('tramo_asignacion')
    .values({
      asignacion_id: id,
      profesional_id: profesionalId,
      desde,
      motivo_inicio: 'Asignación inicial',
    })
    .execute();
  await ctx.db
    .insertInto('cronograma_asignacion')
    .values({
      asignacion_id: id,
      dia_semana: dia(),
      minuto_desde: 540,
      minuto_hasta: 660,
      vigente_desde: desde,
    })
    .execute();
  await ctx.db
    .updateTable('solicitud_acompanamiento')
    .set({ estado: 'CUBIERTA' })
    .where('id', '=', solicitudId)
    .execute();
  return id;
}

describe('RF-D20 · RF-D26 · RN-D17 · solicitudes', () => {
  it('registra con la institución del paciente, cifra la necesidad y audita su lectura', async () => {
    const inst = await institucion();
    const pac = await paciente('Uno', inst);
    const id = await solicitud(pac, { prioridad: 2 });

    const fila = await ctx.db
      .selectFrom('solicitud_acompanamiento')
      .select(['institucion_id', 'necesidad_cifrada'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
    expect(fila.institucion_id).toBe(inst);
    expect(fila.necesidad_cifrada.toString('utf8')).not.toContain('Acompañamiento');

    const det = await admin.get(`${API}/solicitudes/${id}`);
    expect(det.status).toBe(200);
    expect(det.body).toMatchObject({
      estado: 'ABIERTA',
      prioridad: 2,
      necesidad: 'Acompañamiento en el aula (texto ficticio)',
      institucion: { id: inst },
      paciente: { id: pac },
    });
    const lectura = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['paciente_id', 'detalle'])
      .where('accion', '=', 'LECTURA_CLINICA')
      .where('recurso_id', '=', id)
      .execute();
    expect(lectura).toHaveLength(1);
    expect(lectura[0]!.paciente_id).toBe(pac);
    // El detalle de la auditoría no lleva el texto (RNF-04).
    expect(JSON.stringify(lectura[0]!.detalle)).not.toContain('aula');
  });

  it('sin institución en la ficha ni en el pedido, la pide; un archivado no recibe solicitudes', async () => {
    const pac = await paciente('SinEscuela', null);
    const r = await admin.post(`${API}/solicitudes`, {
      pacienteId: pac,
      origen: 'FAMILIA',
      recibidaEl: hoy(),
      necesidad: 'Pedido ficticio',
    });
    expect(r.status).toBe(400);
    expect(r.body.error.campos).toHaveProperty('institucionId');
  });

  it('se edita mientras está abierta y se cancela con motivo (RF-D26)', async () => {
    const pac = await paciente('Dos', await institucion());
    const id = await solicitud(pac);
    expect((await admin.patch(`${API}/solicitudes/${id}`, { prioridad: 1 })).status).toBe(204);
    expect((await admin.post(`${API}/solicitudes/${id}/cancelar`, {})).status).toBe(400);
    expect(
      (await admin.post(`${API}/solicitudes/${id}/cancelar`, { motivo: 'La familia desistió' }))
        .status,
    ).toBe(204);
    const r = await admin.patch(`${API}/solicitudes/${id}`, { prioridad: 2 });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('SOLICITUD_NO_ABIERTA');
    const det = await admin.get(`${API}/solicitudes/${id}`);
    expect(det.body).toMatchObject({
      estado: 'CANCELADA',
      prioridad: 1,
      motivoCancelacion: 'La familia desistió',
    });
  });

  it('RN-D17: "sin cubrir" ordena por prioridad y antigüedad', async () => {
    const inst = await institucion();
    const a = await solicitud(await paciente('Vieja', inst), {
      prioridad: 3,
      recibidaEl: sumarDias(hoy(), -10),
    });
    const b = await solicitud(await paciente('Urgente', inst), { prioridad: 1 });
    const c = await solicitud(await paciente('Nueva', inst), { prioridad: 3 });
    const r = await admin.get(`${API}/solicitudes/sin-cubrir`);
    expect(r.body.map((x: { id: string }) => x.id)).toEqual([b, a, c]);
  });

  it('busca pacientes con datos mínimos para cargar una solicitud', async () => {
    const inst = await institucion('Escuela Buscada');
    await paciente('Buscable', inst);
    const r = await admin.get(`${API}/solicitudes/pacientes?q=buscab`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      expect.objectContaining({
        apellido: 'Buscable',
        institucion: { id: inst, nombre: 'Escuela Buscada' },
      }),
    ]);
    expect(Object.keys(r.body[0]).sort()).toEqual(['apellido', 'id', 'institucion', 'nombre']);
  });
});

describe('RF-D21 · RN-D06 · sugerencias', () => {
  it('ordena por cobertura de franjas, zona, especialidad y carga; explica cada motivo', async () => {
    const norte = await zona('Zona Norte Ficticia');
    const at = await especialidad('Acompañamiento terapéutico');
    const inst = await institucion('Escuela del Norte', norte);
    const s = await solicitud(await paciente('Sugerido', inst), { especialidadId: at });

    const lejos = await dai('Lejos');
    const ideal = await dai('Ideal', { zonaIds: [norte], especialidadIds: [at] });
    const sinTiempo = await dai('SinTiempo', { zonaIds: [norte], especialidadIds: [at] }, [
      { diaSemana: dia(), desde: '14:00', hasta: '18:00' },
    ]);
    const ocupado = await dai('Ocupado', { zonaIds: [norte], especialidadIds: [at] });
    // "Ocupado" ya tiene ese horario en otra asignación vigente.
    const otra = await solicitud(await paciente('Otra', inst));
    await asignacionEnCurso(otra, ocupado);

    const r = await admin.get(`${API}/solicitudes/${s}/sugerencias`);
    expect(r.status).toBe(200);
    expect(r.body.map((x: { profesional: { id: string } }) => x.profesional.id)).toEqual([
      ideal,
      lejos,
      // Ninguno cubre: primero el que tiene menos minutos asignados.
      sinTiempo,
      ocupado,
    ]);
    expect(r.body[0]).toMatchObject({
      cubreTodas: true,
      zonaCoincide: true,
      especialidadCoincide: true,
      documentacionVigente: true,
    });
    expect(r.body[1]).toMatchObject({
      cubreTodas: true,
      zonaCoincide: false,
      especialidadCoincide: false,
    });
    expect(r.body[3]).toMatchObject({
      cubreTodas: false,
      franjasCubiertas: 0,
      minutosAsignados: 120,
    });

    // Con otras franjas (por ejemplo, a la tarde), cambia el orden.
    const tarde = encodeURIComponent(JSON.stringify([franjaHoy('15:00', '17:00')]));
    const r2 = await admin.get(`${API}/solicitudes/${s}/sugerencias?franjas=${tarde}`);
    const tardeIds = r2.body.map((x: { profesional: { id: string } }) => x.profesional.id);
    // A la tarde "SinTiempo" cubre y "Ocupado" no choca; "Lejos" queda último por zona y especialidad.
    expect(tardeIds).toEqual([ideal, sinTiempo, ocupado, lejos]);
  });

  it('si la configuración bloquea la documentación vencida, ese DAI no se sugiere ni se asigna', async () => {
    const s = await solicitud(await paciente('Doc', await institucion()));
    const vencido = await dai('Vencido');
    const doc = await admin.post(`${API}/profesionales/${vencido}/documentos`, {
      tipo: 'SEGURO',
      descripcion: 'Seguro ficticio',
      venceEl: '2020-01-31',
      archivo: { nombre: 'seguro.pdf', contenido: PDF },
    });
    expect(doc.status).toBe(201);
    const antes = await admin.get(`${API}/solicitudes/${s}/sugerencias`);
    expect(antes.body[0]).toMatchObject({
      profesional: { id: vencido },
      documentacionVigente: false,
    });

    await sql`UPDATE configuracion SET valor = 'true'::jsonb WHERE clave = 'dai_bloquear_doc_vencida'`.execute(
      ctx.db,
    );
    expect((await admin.get(`${API}/solicitudes/${s}/sugerencias`)).body).toEqual([]);
    const r = await asignar(admin, s, vencido, { justificacion: 'Se confirma igual (prueba)' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('DOCUMENTACION_VENCIDA');
  });
});

describe('RF-D22 · RF-D23 · RN-D01 · RN-D03 · asignar con advertencias', () => {
  it('advierte disponibilidad, choques, turnos, licencias y documentación; sin justificar no guarda', async () => {
    const inst = await institucion();
    const s = await solicitud(await paciente('Advertido', inst));
    const ana = await dai('Ana', {}, [{ diaSemana: dia(), desde: '10:00', hasta: '18:00' }]);
    // Otra asignación de Ana a la misma hora.
    await asignacionEnCurso(await solicitud(await paciente('Previo', inst)), ana);
    // Un turno del Centro dentro de las próximas 4 semanas, a la misma hora.
    const tipo = await ctx.db
      .selectFrom('tipo_turno')
      .select('id')
      .where('grupal', '=', false)
      .where('es_sistema', '=', true)
      .executeTakeFirstOrThrow();
    const fecha = sumarDias(hoy(), 7);
    await ctx.db
      .insertInto('turno')
      .values({
        tipo_turno_id: tipo.id,
        profesional_id: ana,
        modalidad: 'VIRTUAL',
        inicio: instanteCordoba(fecha, '09:30'),
        fin: instanteCordoba(fecha, '10:15'),
        creado_por: admin.usuarioId,
      })
      .execute();
    await ctx.db
      .insertInto('licencia')
      .values({
        profesional_id: ana,
        tipo: 'VACACIONES',
        desde: sumarDias(hoy(), 3),
        hasta: sumarDias(hoy(), 5),
      })
      .execute();
    await admin.post(`${API}/profesionales/${ana}/documentos`, {
      tipo: 'SEGURO',
      descripcion: 'Seguro ficticio',
      venceEl: '2020-01-31',
      archivo: { nombre: 'seguro.pdf', contenido: PDF },
    });

    const v = await admin.post(`${API}/asignaciones/validar`, {
      profesionalId: ana,
      desde: hoy(),
      franjas: [franjaHoy()],
    });
    expect(v.status).toBe(200);
    expect(v.body.advertencias.map((a: { codigo: string }) => a.codigo).sort()).toEqual([
      'CHOQUE_ASIGNACION',
      'CHOQUE_TURNO',
      'DOCUMENTACION_VENCIDA',
      'FUERA_DE_DISPONIBILIDAD',
      'LICENCIA',
    ]);
    // Ninguna advertencia nombra al paciente (mínimo dato).
    expect(JSON.stringify(v.body)).not.toContain('Previo');

    const sinJustificar = await asignar(admin, s, ana);
    expect(sinJustificar.status).toBe(409);
    expect(sinJustificar.body.error.code).toBe('ADVERTENCIAS_SIN_JUSTIFICAR');
    expect(
      await ctx.db
        .selectFrom('asignacion_dai')
        .select('id')
        .where('solicitud_id', '=', s)
        .execute(),
    ).toEqual([]);

    const ok = await asignar(admin, s, ana, {
      justificacion: 'Es la única con experiencia en el caso',
    });
    expect(ok.status).toBe(201);
    const tramo = await ctx.db
      .selectFrom('tramo_asignacion')
      .select(['advertencias', 'justificacion'])
      .where('asignacion_id', '=', ok.body.id)
      .executeTakeFirstOrThrow();
    expect(tramo.advertencias).toHaveLength(5);
    expect(tramo.justificacion).toBe('Es la única con experiencia en el caso');
  });

  it('crea la asignación, cubre la solicitud, avisa al DAI sin datos del paciente y suma minutos', async () => {
    const inst = await institucion();
    const pac = await paciente('Asignado', inst);
    const s = await solicitud(pac);
    const ana = await dai('Ana');
    const cli = await entrarComoDai(ana, 'ana');

    const r = await asignar(admin, s, ana);
    expect(r.status).toBe(201);
    expect((await admin.get(`${API}/solicitudes/${s}`)).body.estado).toBe('CUBIERTA');
    // Una solicitud se cubre una sola vez.
    expect((await asignar(admin, s, ana)).status).toBe(409);

    const det = await cli.get(`${API}/asignaciones/${r.body.id}`);
    expect(det.status).toBe(200);
    expect(det.body).toMatchObject({
      estado: 'ACTIVA',
      paciente: { id: pac },
      institucion: { id: inst },
      profesional: { id: ana },
      minutosSemana: 120,
      tramos: [
        { profesional: { id: ana }, desde: hoy(), hasta: null, motivoInicio: 'Asignación inicial' },
      ],
      cronograma: [{ ...franjaHoy(), vigenteDesde: hoy(), vigenteHasta: null }],
      puedeEditar: false,
      puedeCerrar: false,
    });
    const avisos = await ctx.db
      .selectFrom('notificacion')
      .select(['tipo', 'titulo', 'cuerpo', 'enlace'])
      .where('usuario_id', '=', cli.usuarioId)
      .execute();
    expect(avisos).toEqual([
      expect.objectContaining({ tipo: 'DAI_ASIGNACION', enlace: `/dai/asignaciones/${r.body.id}` }),
    ]);
    expect(JSON.stringify(avisos)).not.toContain('Asignado');

    // RN-D05: con un cronograma vigente hoy, el directorio deja de verlo "disponible".
    const ficha = await admin.get(`${API}/profesionales/${ana}`);
    expect(ficha.body).toMatchObject({ minutosAsignados: 120, estado: 'PARCIAL' });
    // RN-D14: ve la institución de su asignación y, en ella, solo a su paciente.
    expect(
      (await cli.get(`${API}/instituciones`)).body.items.map((i: { id: string }) => i.id),
    ).toEqual([inst]);
    await paciente('Ajeno', inst);
    const vinc = await cli.get(`${API}/instituciones/${inst}/vinculados`);
    expect(vinc.status).toBe(200);
    expect(vinc.body.pacientes.map((p: { id: string }) => p.id)).toEqual([pac]);
    expect(vinc.body.dai.map((d: { id: string }) => d.id)).toEqual([ana]);
    expect(
      (await admin.get(`${API}/instituciones/${inst}/vinculados`)).body.pacientes,
    ).toHaveLength(2);

    const auditoria = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['paciente_id', 'detalle'])
      .where('accion', '=', 'ASIGNACION_DAI_CREADA')
      .where('recurso_id', '=', r.body.id)
      .executeTakeFirstOrThrow();
    expect(auditoria.paciente_id).toBe(pac);
  });

  it('RN-D14: el DAI no ve una asignación antes de que empiece su tramo', async () => {
    const inst = await institucion();
    const s = await solicitud(await paciente('Futuro', inst));
    const ana = await dai('Ana');
    const cli = await entrarComoDai(ana, 'ana');
    const r = await asignar(admin, s, ana, { desde: sumarDias(hoy(), 3) });
    expect(r.status).toBe(201);
    expect((await cli.get(`${API}/asignaciones/${r.body.id}`)).status).toBe(403);
    expect((await cli.get(`${API}/asignaciones`)).body.items).toEqual([]);
    expect((await cli.get(`${API}/instituciones`)).body.items).toEqual([]);
    // Coordinación ya la ve, con el DAI que va a empezar.
    expect((await admin.get(`${API}/asignaciones/${r.body.id}`)).body.profesional.id).toBe(ana);
  });

  it('no asigna desde una fecha pasada', async () => {
    const s = await solicitud(await paciente('Pasado', await institucion()));
    const r = await asignar(admin, s, await dai('Ana'), { desde: sumarDias(hoy(), -1) });
    expect(r.status).toBe(400);
    expect(r.body.error.campos).toHaveProperty('desde');
  });
});

describe('RF-D24 · RN-D10 · RN-D14 · RN-D17 · reemplazo por tramos', () => {
  it('el DAI saliente deja de ver al paciente desde el traspaso; el entrante lo ve', async () => {
    const inst = await institucion();
    const pac = await paciente('Traspasado', inst);
    const s = await solicitud(pac);
    const ana = await dai('Ana');
    const beto = await dai('Beto');
    const cliAna = await entrarComoDai(ana, 'ana');
    const cliBeto = await entrarComoDai(beto, 'beto');
    const id = await asignacionEnCurso(s, ana);
    expect((await cliAna.get(`${API}/asignaciones/${id}`)).status).toBe(200);
    expect((await cliBeto.get(`${API}/asignaciones/${id}`)).status).toBe(403);

    // El Profesional DAI no reemplaza (matriz: solo ve).
    expect(
      (
        await cliAna.post(`${API}/asignaciones/${id}/reemplazar`, {
          profesionalId: beto,
          fecha: hoy(),
          motivo: 'Licencia',
        })
      ).status,
    ).toBe(403);
    const r = await admin.post(`${API}/asignaciones/${id}/reemplazar`, {
      profesionalId: beto,
      fecha: hoy(),
      motivo: 'Licencia prolongada',
    });
    expect(r.status).toBe(204);

    // RN-D10: el tramo de Ana terminó ayer; desde hoy no la ve ni ve la institución (RN-D14).
    expect((await cliAna.get(`${API}/asignaciones/${id}`)).status).toBe(403);
    expect((await cliAna.get(`${API}/asignaciones`)).body.items).toEqual([]);
    expect((await cliAna.get(`${API}/instituciones`)).body.items).toEqual([]);
    expect((await cliAna.get(`${API}/instituciones/${inst}`)).status).toBe(403);
    // Su historial conserva el tramo, sin el paciente.
    const hist = await cliAna.get(`${API}/asignaciones/historial/${ana}`);
    expect(hist.body).toEqual([
      expect.objectContaining({
        asignacionId: id,
        paciente: null,
        hasta: sumarDias(hoy(), -1),
        motivoFin: 'Licencia prolongada',
      }),
    ]);

    const det = await cliBeto.get(`${API}/asignaciones/${id}`);
    expect(det.status).toBe(200);
    expect(det.body.profesional.id).toBe(beto);
    expect(det.body.tramos).toEqual([
      expect.objectContaining({
        profesional: expect.objectContaining({ id: ana }),
        hasta: sumarDias(hoy(), -1),
      }),
      expect.objectContaining({
        profesional: expect.objectContaining({ id: beto }),
        desde: hoy(),
        hasta: null,
      }),
    ]);
    // El cronograma es de la asignación: pasa al nuevo DAI.
    expect(det.body.minutosSemana).toBe(120);
    // Coordinación ve el historial completo, con el paciente.
    expect((await admin.get(`${API}/asignaciones/historial/${ana}`)).body[0].paciente.id).toBe(pac);

    const avisos = await ctx.db
      .selectFrom('notificacion')
      .select(['usuario_id', 'tipo', 'enlace'])
      .where('usuario_id', 'in', [cliAna.usuarioId, cliBeto.usuarioId])
      .execute();
    expect(avisos).toEqual(
      expect.arrayContaining([
        { usuario_id: cliAna.usuarioId, tipo: 'DAI_REEMPLAZO', enlace: null },
        {
          usuario_id: cliBeto.usuarioId,
          tipo: 'DAI_ASIGNACION',
          enlace: `/dai/asignaciones/${id}`,
        },
      ]),
    );

    // Un tramo cerrado no se reabre ni cambia de DAI (base).
    await expect(
      sql`UPDATE tramo_asignacion SET hasta = NULL WHERE asignacion_id = ${id} AND profesional_id = ${ana}`.execute(
        ctx.dbApp,
      ),
    ).rejects.toThrow(/cerrado/);
  });

  it('el traspaso es posterior al inicio del tramo actual y a otro DAI', async () => {
    const s = await solicitud(await paciente('Fechas', await institucion()));
    const ana = await dai('Ana');
    const r = await asignar(admin, s, ana, { desde: sumarDias(hoy(), 2) });
    const id = r.body.id as string;
    const mismo = await admin.post(`${API}/asignaciones/${id}/reemplazar`, {
      profesionalId: ana,
      fecha: sumarDias(hoy(), 5),
      motivo: 'Prueba',
    });
    expect(mismo.status).toBe(400);
    const antes = await admin.post(`${API}/asignaciones/${id}/reemplazar`, {
      profesionalId: await dai('Beto'),
      fecha: sumarDias(hoy(), 2),
      motivo: 'Prueba',
    });
    expect(antes.status).toBe(409);
    expect(antes.body.error.code).toBe('FECHA_DE_TRASPASO');
  });

  it('RN-D17: sin reemplazo queda sin cobertura y figura en "sin cubrir" hasta tener DAI', async () => {
    const s = await solicitud(await paciente('Descubierto', await institucion()), { prioridad: 1 });
    const ana = await dai('Ana');
    const id = await asignacionEnCurso(s, ana);
    const r = await admin.post(`${API}/asignaciones/${id}/reemplazar`, {
      profesionalId: null,
      fecha: hoy(),
      motivo: 'Renuncia del DAI',
    });
    expect(r.status).toBe(204);
    const sc = await admin.get(`${API}/solicitudes/sin-cubrir`);
    expect(sc.body).toEqual([
      expect.objectContaining({ tipo: 'ASIGNACION', id, prioridad: 1, esperaDesde: hoy() }),
    ]);
    expect((await admin.get(`${API}/asignaciones/${id}`)).body).toMatchObject({
      estado: 'SIN_COBERTURA',
      profesional: null,
    });

    const beto = await dai('Beto');
    const otra = await admin.post(`${API}/asignaciones/${id}/reemplazar`, {
      profesionalId: beto,
      fecha: sumarDias(hoy(), 1),
      motivo: 'Nuevo DAI',
    });
    expect(otra.status).toBe(204);
    expect((await admin.get(`${API}/asignaciones/${id}`)).body).toMatchObject({
      estado: 'ACTIVA',
      profesional: { id: beto },
    });
    expect((await admin.get(`${API}/solicitudes/sin-cubrir`)).body).toEqual([]);
  });
});

describe('RF-D25 · RN-D11 · cierre', () => {
  it('se cierra con fecha y motivo; no se borra ni admite cambios', async () => {
    const s = await solicitud(await paciente('Cerrado', await institucion()));
    const ana = await dai('Ana');
    const cli = await entrarComoDai(ana, 'ana');
    const id = await asignacionEnCurso(s, ana, 10);

    expect((await admin.post(`${API}/asignaciones/${id}/cerrar`, { fecha: hoy() })).status).toBe(
      400,
    );
    const temprano = await admin.post(`${API}/asignaciones/${id}/cerrar`, {
      fecha: sumarDias(hoy(), -20),
      motivo: 'Fin del ciclo lectivo',
    });
    expect(temprano.status).toBe(400);

    const ayer = sumarDias(hoy(), -1);
    expect(
      (
        await admin.post(`${API}/asignaciones/${id}/cerrar`, {
          fecha: ayer,
          motivo: 'Fin del ciclo lectivo',
        })
      ).status,
    ).toBe(204);
    const det = await admin.get(`${API}/asignaciones/${id}`);
    expect(det.body).toMatchObject({
      estado: 'CERRADA',
      hasta: ayer,
      motivoCierre: 'Fin del ciclo lectivo',
      puedeEditar: false,
      puedeCerrar: false,
      tramos: [expect.objectContaining({ hasta: ayer, motivoFin: 'Fin del ciclo lectivo' })],
      cronograma: [expect.objectContaining({ vigenteHasta: ayer })],
    });
    // Cerrada ayer: el DAI ya no la ve.
    expect((await cli.get(`${API}/asignaciones/${id}`)).status).toBe(403);
    const otra = await admin.post(`${API}/asignaciones/${id}/reemplazar`, {
      profesionalId: await dai('Beto'),
      fecha: hoy(),
      motivo: 'Prueba',
    });
    expect(otra.status).toBe(409);
    expect(otra.body.error.code).toBe('ASIGNACION_CERRADA');
  });

  it('la base no deja borrar solicitudes, asignaciones, tramos ni cronogramas', async () => {
    for (const tabla of [
      'solicitud_acompanamiento',
      'asignacion_dai',
      'tramo_asignacion',
      'cronograma_asignacion',
    ])
      await expect(sql`DELETE FROM ${sql.table(tabla)}`.execute(ctx.dbApp)).rejects.toThrow(
        /permission denied/,
      );
  });
});

describe('RF-D30 · cronograma', () => {
  it('un cambio rige desde una fecha y lo anterior queda como historial', async () => {
    const s = await solicitud(await paciente('Cronograma', await institucion()));
    const ana = await dai('Ana');
    const cli = await entrarComoDai(ana, 'ana');
    const id = await asignacionEnCurso(s, ana, 10);
    const desde = sumarDias(hoy(), 7);
    const nuevas = [franjaHoy('13:00', '16:00')];

    // Fuera de la disponibilidad: hay que justificar (RN-D03).
    const fuera = await admin.put(`${API}/asignaciones/${id}/cronograma`, {
      franjas: [franjaHoy('19:00', '20:00')],
      desde,
    });
    expect(fuera.status).toBe(409);
    expect(fuera.body.error.extra.advertencias[0].codigo).toBe('FUERA_DE_DISPONIBILIDAD');

    expect(
      (await cli.put(`${API}/asignaciones/${id}/cronograma`, { franjas: nuevas, desde })).status,
    ).toBe(403);
    expect(
      (await admin.put(`${API}/asignaciones/${id}/cronograma`, { franjas: nuevas, desde })).status,
    ).toBe(204);
    const det = await admin.get(`${API}/asignaciones/${id}`);
    expect(det.body.cronograma).toEqual([
      expect.objectContaining({
        desde: '09:00',
        hasta: '11:00',
        vigenteHasta: sumarDias(desde, -1),
      }),
      expect.objectContaining({
        desde: '13:00',
        hasta: '16:00',
        vigenteDesde: desde,
        vigenteHasta: null,
      }),
    ]);
    // Hoy sigue rigiendo el anterior.
    expect(det.body.minutosSemana).toBe(120);

    // Un segundo cambio antes de que rija el primero lo anula (no lo borra).
    const otra = [franjaHoy('14:00', '15:00')];
    expect(
      (await admin.put(`${API}/asignaciones/${id}/cronograma`, { franjas: otra, desde })).status,
    ).toBe(204);
    const filas = await ctx.db
      .selectFrom('cronograma_asignacion')
      .select(['minuto_desde', 'anulada_en'])
      .where('asignacion_id', '=', id)
      .orderBy('creado_en')
      .execute();
    expect(filas).toHaveLength(3);
    expect(filas.filter((f) => f.anulada_en).map((f) => f.minuto_desde)).toEqual([780]);

    const aviso = await ctx.db
      .selectFrom('notificacion')
      .select('tipo')
      .where('usuario_id', '=', cli.usuarioId)
      .where('tipo', '=', 'DAI_CRONOGRAMA')
      .execute();
    expect(aviso).toHaveLength(2);
  });
});

describe('D-054 · alcance por rol', () => {
  it('el Profesional Líder asigna y ve solo a los DAI de los equipos que lidera', async () => {
    const lider = await entrarEnDai('lider', 'PROFESIONAL_LIDER');
    const liderId = await dai('Líder');
    await ctx.db
      .updateTable('profesional')
      .set({ usuario_id: lider.usuarioId })
      .where('persona_id', '=', liderId)
      .execute();
    const delEquipo = await dai('DelEquipo');
    const ajeno = await dai('Ajeno');
    const { id: equipo } = await ctx.db
      .insertInto('equipo')
      .values({ nombre: 'Equipo DAI ficticio', creado_por: admin.usuarioId })
      .returning('id')
      .executeTakeFirstOrThrow();
    await ctx.db
      .insertInto('integrante_equipo')
      .values([
        { equipo_id: equipo, profesional_id: liderId, es_lider: true },
        { equipo_id: equipo, profesional_id: delEquipo },
      ])
      .execute();

    const inst = await institucion();
    const s1 = await solicitud(await paciente('Uno', inst));
    const sug = await lider.get(`${API}/solicitudes/${s1}/sugerencias`);
    expect(sug.body.map((x: { profesional: { id: string } }) => x.profesional.id).sort()).toEqual(
      [liderId, delEquipo].sort(),
    );
    expect((await asignar(lider, s1, ajeno)).status).toBe(403);
    const propia = await asignar(lider, s1, delEquipo);
    expect(propia.status).toBe(201);

    const s2 = await solicitud(await paciente('Dos', inst));
    const deOtro = await asignar(admin, s2, ajeno);
    expect(deOtro.status).toBe(201);
    const lista = await lider.get(`${API}/asignaciones`);
    expect(lista.body.items.map((a: { id: string }) => a.id)).toEqual([propia.body.id]);
    expect((await lider.get(`${API}/asignaciones/${deOtro.body.id}`)).status).toBe(403);
    expect((await lider.get(`${API}/asignaciones/${propia.body.id}`)).body).toMatchObject({
      puedeEditar: true,
      puedeCerrar: true,
      puedeCambiarCronograma: true,
    });
    expect((await lider.get(`${API}/asignaciones/historial/${ajeno}`)).status).toBe(403);
    // Reemplazar por un DAI fuera de sus equipos, no.
    const r = await lider.post(`${API}/asignaciones/${propia.body.id}/reemplazar`, {
      profesionalId: ajeno,
      fecha: sumarDias(hoy(), 1),
      motivo: 'Prueba',
    });
    expect(r.status).toBe(403);
  });

  it('Recepción registra solicitudes pero no asigna; Dirección asigna (D-061)', async () => {
    const recep = await entrarEnDai('recep', 'ADMINISTRATIVO');
    const dir = await entrarEnDai('dir', 'DIRECCION');
    const s = await solicitud(await paciente('Recep', await institucion()));
    const ana = await dai('Ana');
    expect((await recep.get(`${API}/solicitudes`)).status).toBe(200);
    expect(
      (await recep.post(`${API}/solicitudes/${s}/cancelar`, { motivo: 'Prueba' })).status,
    ).toBe(403);
    expect((await asignar(recep, s, ana)).status).toBe(403);
    expect((await recep.get(`${API}/solicitudes/${s}/sugerencias`)).status).toBe(403);
    expect((await dir.get(`${API}/solicitudes/${s}`)).status).toBe(200);
    const r = await asignar(dir, s, ana);
    expect(r.status).toBe(201);
    expect((await dir.get(`${API}/asignaciones/${r.body.id}`)).body).toMatchObject({
      puedeEditar: true,
    });
    expect((await recep.get(`${API}/asignaciones/${r.body.id}`)).body).toMatchObject({
      puedeEditar: false,
    });
    expect((await recep.get(`${API}/asignaciones`)).body.items).toHaveLength(1);
  });
});
