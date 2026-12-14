import { diaDeLaSemana, hoyCordoba, instanteCordoba, minutosDeHora, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { horarioDelCentro } from '../src/modules/configuracion/configuracion.service';
import { enCsv } from '../src/modules/reportes/reportes.exportar';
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
 * Etapa 9 · Reportes (RF-71 a RF-74, D-051): asistencia, ocupación y movimientos por período, con alcance
 * por rol y exportación a CSV y PDF auditada. Todo es ficticio.
 */
let ctx: Contexto;
let admin: Cliente;
let prof: Cliente;
let recep: Cliente;
let profA: string;
let profB: string;
let pac1: string;
let pac2: string;
let pac3: string;
let individual: string;
let sede: string;
let externo: string;
let lunes: string;

const API = '/api/v1/reportes';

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

async function nuevoPaciente(nombre: string, documento: string) {
  const r = await admin.post('/api/v1/pacientes', {
    nombre,
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
    documentoTipo: 'DNI',
    documentoNumero: documento,
  });
  expect(r.status).toBe(201);
  return r.body.datos.id as string;
}

/** Turno de 45 minutos del lunes del período, cargado directo (la agenda ya se probó en la Etapa 5). */
async function turno(
  profesional: string,
  paciente: string,
  hora: string,
  estado: string,
  asistencia: string | null,
  consultorio: string | null = null,
) {
  const inicio = instanteCordoba(lunes, hora);
  const fin = new Date(inicio.getTime() + 45 * 60_000);
  const { id } = await ctx.db
    .insertInto('turno')
    .values({
      tipo_turno_id: individual,
      profesional_id: profesional,
      consultorio_id: consultorio,
      modalidad: consultorio ? 'PRESENCIAL' : 'VIRTUAL',
      inicio,
      fin,
      estado,
      motivo_cambio: ['CANCELADO', 'REPROGRAMADO'].includes(estado) ? 'Motivo ficticio' : null,
      origen_cancelacion: estado === 'CANCELADO' ? 'CENTRO' : null,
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
      vigente: !['CANCELADO', 'REPROGRAMADO'].includes(estado),
      asistencia,
    })
    .execute();
}

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  prof = await entrarComo(ctx, 'PROFESIONAL');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'otro@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
  });
  const otro = await entrar(ctx.app, 'otro@ciep.example');
  individual = (
    await ctx.db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;
  profA = await nuevoProfesional('Reportes', prof.usuarioId);
  profB = await nuevoProfesional('Otra', otro.usuarioId);
  pac1 = await nuevoPaciente('Uno', '30111001');
  pac2 = await nuevoPaciente('Dos', '30111002');
  pac3 = await nuevoPaciente('Tres', '30111003');
  await ctx.db
    .insertInto('asignacion_paciente')
    .values([
      { paciente_id: pac1, profesional_id: profA, responsable_id: admin.usuarioId },
      { paciente_id: pac2, profesional_id: profB, responsable_id: admin.usuarioId },
    ])
    .execute();
  const lugares = await ctx.db
    .insertInto('lugar')
    .values([
      { nombre: 'Sede ficticia', tipo: 'SEDE' },
      { nombre: 'Club ficticio', tipo: 'EXTERNO' },
    ])
    .returning('id')
    .execute();
  const consultorios = await ctx.db
    .insertInto('consultorio')
    .values([
      { nombre: 'Consultorio 1', lugar_id: lugares[0]!.id },
      { nombre: 'Salón', lugar_id: lugares[1]!.id },
    ])
    .returning('id')
    .execute();
  sede = consultorios[0]!.id;
  externo = consultorios[1]!.id;

  // El lunes de hace dos semanas: siempre en el pasado.
  const hoy = hoyCordoba();
  lunes = sumarDias(hoy, -(diaDeLaSemana(hoy) - 1) - 14);
  // Profesional A: disponible los lunes de 09:00 a 13:00 (240 minutos) y de licencia el lunes siguiente.
  await ctx.db
    .insertInto('disponibilidad')
    .values({ profesional_id: profA, dia_semana: 1, minuto_desde: 540, minuto_hasta: 780 })
    .execute();
  await ctx.db
    .insertInto('licencia')
    .values({
      profesional_id: profA,
      tipo: 'LICENCIA',
      desde: sumarDias(lunes, 7),
      hasta: sumarDias(lunes, 7),
    })
    .execute();
  await turno(profA, pac1, '09:00', 'FINALIZADO', 'PRESENTE', sede);
  await turno(profA, pac1, '09:45', 'FINALIZADO', 'PRESENTE');
  await turno(profA, pac1, '10:30', 'AUSENTE', 'AUSENTE_SIN_AVISO');
  await turno(profA, pac1, '11:15', 'PROGRAMADO', null); // quedó sin registrar
  await turno(profA, pac1, '12:00', 'CANCELADO', 'CANCELADO_CENTRO');
  await turno(profA, pac1, '12:00', 'REPROGRAMADO', null); // no cuenta: cuenta el turno nuevo
  await turno(profB, pac2, '14:00', 'FINALIZADO', 'PRESENTE', sede);
});

describe('RF-71 · reporte de asistencia', () => {
  it('cuenta por profesional y por paciente; RN-09: la cancelación del centro no es falta', async () => {
    const r = await admin.get(`${API}/asistencia?desde=${lunes}&hasta=${lunes}`);
    expect(r.status).toBe(200);
    const a = r.body.filas.find((f: { id: string }) => f.id === profA);
    expect(a).toMatchObject({
      turnos: 5,
      presentes: 2,
      ausentesConAviso: 0,
      ausentesSinAviso: 1,
      canceladosCentro: 1,
      sinRegistrar: 1,
      porcentaje: 66.7,
    });
    expect(r.body.filas.find((f: { id: string }) => f.id === profB)).toMatchObject({
      turnos: 1,
      porcentaje: 100,
    });
    expect(r.body.total).toMatchObject({ turnos: 6, presentes: 3, porcentaje: 75 });

    const porPaciente = await admin.get(
      `${API}/asistencia?desde=${lunes}&hasta=${lunes}&agrupar=paciente&pacienteId=${pac2}`,
    );
    expect(porPaciente.body.filas).toEqual([
      expect.objectContaining({ id: pac2, nombre: 'Ficticio, Dos', turnos: 1 }),
    ]);
  });

  it('alcance propio: el Profesional ve solo lo suyo; Recepción no tiene reportes', async () => {
    const r = await prof.get(`${API}/asistencia?desde=${lunes}&hasta=${lunes}`);
    expect(r.status).toBe(200);
    expect(r.body.filas.map((f: { id: string }) => f.id)).toEqual([profA]);
    expect(r.body.total.turnos).toBe(5);
    const ajeno = await prof.get(
      `${API}/asistencia?desde=${lunes}&hasta=${lunes}&agrupar=paciente&pacienteId=${pac2}`,
    );
    expect(ajeno.body.filas).toEqual([]);
    expect((await recep.get(`${API}/asistencia?desde=${lunes}&hasta=${lunes}`)).status).toBe(403);
    expect((await prof.get(`${API}/alcance`)).body).toEqual({ todos: false });
    expect((await admin.get(`${API}/alcance`)).body).toEqual({ todos: true });
  });

  it('valida el período: orden de las fechas y hasta un año', async () => {
    const al = await admin.get(`${API}/asistencia?desde=${lunes}&hasta=${sumarDias(lunes, -1)}`);
    expect(al.status).toBe(400);
    const largo = await admin.get(
      `${API}/asistencia?desde=${lunes}&hasta=${sumarDias(lunes, 366)}`,
    );
    expect(largo.status).toBe(400);
  });
});

describe('RF-72 · reporte de ocupación', () => {
  it('por profesional: agendado contra disponibilidad menos los días de licencia', async () => {
    // Dos lunes: el primero con turnos y el segundo de licencia (no suma disponibilidad).
    const r = await admin.get(`${API}/ocupacion?desde=${lunes}&hasta=${sumarDias(lunes, 7)}`);
    expect(r.status).toBe(200);
    expect(r.body.filas.find((f: { id: string }) => f.id === profA)).toMatchObject({
      turnos: 4,
      minutosAgendados: 180,
      minutosDisponibles: 240,
      porcentaje: 75,
    });
    // Sin disponibilidad cargada no hay base: aparece por sus turnos, sin porcentaje.
    expect(r.body.filas.find((f: { id: string }) => f.id === profB)).toMatchObject({
      turnos: 1,
      minutosAgendados: 45,
      minutosDisponibles: null,
      porcentaje: null,
    });
    expect(r.body.total).toMatchObject({ turnos: 5, minutosAgendados: 225, porcentaje: 75 });
  });

  it('por consultorio: horario de la sede; los lugares externos no tienen base; solo alcance total', async () => {
    const horario = await horarioDelCentro(ctx.db);
    const sedeLunes = horario
      .filter((f) => f.dia === 1)
      .reduce((s, f) => s + minutosDeHora(f.hasta) - minutosDeHora(f.desde), 0);
    const r = await admin.get(`${API}/ocupacion?desde=${lunes}&hasta=${lunes}&agrupar=consultorio`);
    expect(r.status).toBe(200);
    expect(r.body.filas.find((f: { id: string }) => f.id === sede)).toMatchObject({
      turnos: 2,
      minutosAgendados: 90,
      minutosDisponibles: sedeLunes,
    });
    expect(r.body.filas.find((f: { id: string }) => f.id === externo)).toMatchObject({
      turnos: 0,
      minutosDisponibles: null,
      porcentaje: null,
    });
    const propio = await prof.get(
      `${API}/ocupacion?desde=${lunes}&hasta=${lunes}&agrupar=consultorio`,
    );
    expect(propio.status).toBe(403);
    expect(propio.body.error.code).toBe('REPORTE_SOLO_CENTRO');
  });
});

describe('RF-73 · ingresos, altas, bajas y abandonos', () => {
  it('cuenta los cambios de estado; la baja desde una alerta es por abandono; alcance propio', async () => {
    const hoy = hoyCordoba();
    const admisiones = await ctx.db
      .insertInto('admision')
      .values([
        { paciente_id: pac1, estado: 'INGRESO' },
        { paciente_id: pac2, estado: 'INGRESO' },
        { paciente_id: pac3, estado: 'ALTA' },
      ])
      .returning('id')
      .execute();
    await ctx.db
      .insertInto('cambio_estado_admision')
      .values([
        {
          admision_id: admisiones[0]!.id,
          estado: 'INGRESO',
          motivo: 'Ingreso ficticio',
          responsable_id: admin.usuarioId,
        },
        {
          admision_id: admisiones[2]!.id,
          estado: 'ALTA',
          motivo: 'Alta ficticia',
          responsable_id: admin.usuarioId,
        },
        // Fuera del período: no cuenta.
        {
          admision_id: admisiones[1]!.id,
          estado: 'INGRESO',
          motivo: 'Ingreso ficticio',
          responsable_id: admin.usuarioId,
          fecha: instanteCordoba(sumarDias(hoy, -40), '10:00'),
        },
      ])
      .execute();
    const regla = await ctx.db
      .insertInto('regla_alerta')
      .values({ nombre: 'Faltas ficticias', tipo: 'FALTAS_CONSECUTIVAS', umbral: 3 })
      .returning('id')
      .executeTakeFirstOrThrow();
    const alerta = await ctx.db
      .insertInto('alerta')
      .values({ paciente_id: pac2, regla_id: regla.id, valor: 3 })
      .returning('id')
      .executeTakeFirstOrThrow();
    const baja = await admin.post(`/api/v1/alertas/${alerta.id}/cerrar`, {
      cierre: 'BAJA_POR_ABANDONO',
      motivo: 'Sin respuesta (ficticio)',
    });
    expect(baja.status).toBe(204);

    const r = await admin.get(`${API}/movimientos?desde=${hoy}&hasta=${hoy}`);
    expect(r.status).toBe(200);
    expect(r.body.totales).toEqual({ INGRESO: 1, ALTA: 1, BAJA: 0, ABANDONO: 1, DERIVACION: 0 });
    expect(r.body.filas).toHaveLength(3);
    // Sin motivos: pueden tener datos sensibles.
    expect(JSON.stringify(r.body)).not.toMatch(/ficticio\)|Alta ficticia|Ingreso ficticio/);

    const propio = await prof.get(`${API}/movimientos?desde=${hoy}&hasta=${hoy}`);
    expect(propio.body.filas).toEqual([
      expect.objectContaining({ pacienteId: pac1, movimiento: 'INGRESO' }),
    ]);
  });
});

describe('RF-74 · exportación a CSV y PDF', () => {
  it('exporta CSV y PDF sin caché y deja la exportación en la auditoría (sin nombres)', async () => {
    const csv = await admin.get(`${API}/asistencia?desde=${lunes}&hasta=${lunes}&formato=csv`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['cache-control']).toBe('no-store');
    expect(csv.headers['content-disposition']).toContain(
      `reporte-asistencia-${lunes}-a-${lunes}.csv`,
    );
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain('Profesional;Turnos;Presentes');
    expect(csv.text).toContain('Ficticio, Reportes;5;2;0;1;1;1;66,7 %');

    const pdf = await admin
      .get(`${API}/ocupacion?desde=${lunes}&hasta=${lunes}&formato=pdf`)
      .buffer(true)
      .parse((res, fin) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => fin(null, Buffer.concat(partes)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    const eventos = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['detalle', 'categoria'])
      .where('accion', '=', 'EXPORTACION')
      .where('recurso', '=', 'reportes')
      .where('usuario_id', '=', admin.usuarioId)
      .orderBy('ocurrio_en')
      .execute();
    expect(eventos).toHaveLength(2);
    expect(eventos[0]).toMatchObject({
      categoria: 'EXPORTACION',
      detalle: { reporte: 'asistencia', formato: 'csv', desde: lunes, hasta: lunes, filas: 2 },
    });
    expect(JSON.stringify(eventos)).not.toContain('Ficticio');
    // Ver el reporte en pantalla no es una exportación.
    await admin.get(`${API}/movimientos?desde=${lunes}&hasta=${lunes}`);
    const otra = await ctx.db
      .selectFrom('evento_auditoria')
      .select('id')
      .where('accion', '=', 'EXPORTACION')
      .where('usuario_id', '=', admin.usuarioId)
      .execute();
    expect(otra).toHaveLength(2);
  });

  it('el CSV neutraliza fórmulas y escapa separadores y comillas', () => {
    const texto = enCsv({
      titulo: 't',
      subtitulo: 's',
      columnas: ['A', 'B'],
      anchos: [1, 1],
      filas: [
        ['=HYPERLINK("x")', 'a;b'],
        ['-2+3', 1234.5],
      ],
      pie: null,
    }).toString('utf8');
    expect(texto).toContain(`"'=HYPERLINK(""x"")";"a;b"`);
    expect(texto).toContain(`'-2+3;1.234,5`);
  });
});
