import { diaDeLaSemana, hoyCordoba, instanteCordoba, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearContexto, entrarComo, limpiarUsuarios, type Cliente, type Contexto } from './helpers';

/**
 * Etapa 5 · Agenda y turnos: RF-40 a RF-49, RN-01 a RN-06, RN-09, A6, A7, A8 y el módulo
 * Configuración (D-046). Las fechas se calculan desde hoy para que la suite no envejezca.
 */
let ctx: Contexto;
let admin: Cliente;
let recep: Cliente;
let prof: Cliente;
let profesionalId: string;
let otroProfesionalId: string;
let sedeId: string;
let consultorioId: string;
let consultorio2Id: string;
let salaId: string;
let individual: string;
let taller: string;
let evaluacion: string;
let paciente: string;
let paciente2: string;

/** Un lunes dentro de 1 a 2 semanas (siempre a futuro, dentro del horario por defecto de la sede). */
function lunes(semanasDespues = 0) {
  let f = sumarDias(hoyCordoba(), 7);
  while (diaDeLaSemana(f) !== 1) f = sumarDias(f, 1);
  return sumarDias(f, 7 * semanasDespues);
}

async function nuevoProfesional(nombre: string, usuarioId?: string) {
  const r = await admin.post('/api/v1/profesionales', {
    nombre,
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId,
    especialidadIds: [],
  });
  expect(r.status).toBe(201);
  // Lunes a sábado de 8 a 20 (la sede decide el resto).
  const franjas = [1, 2, 3, 4, 5, 6].map((d) => ({ diaSemana: d, desde: '08:00', hasta: '20:00' }));
  expect(
    (await admin.put(`/api/v1/profesionales/${r.body.id}/disponibilidad`, { franjas })).status,
  ).toBe(200);
  return r.body.id as string;
}

/** Paciente ficticio con ingreso registrado (precondición de CU-07), asignado al profesional. */
async function pacienteIngresado(nombre: string, asignadoA?: string) {
  const p = await admin.post('/api/v1/pacientes', {
    nombre,
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
  });
  expect(p.status).toBe(201);
  const id = p.body.datos.id as string;
  await ctx.db.insertInto('admision').values({ paciente_id: id, estado: 'INGRESO' }).execute();
  if (asignadoA)
    await ctx.db
      .insertInto('asignacion_paciente')
      .values({ paciente_id: id, profesional_id: asignadoA, responsable_id: admin.usuarioId })
      .execute();
  return id;
}

const turno = (extra: Record<string, unknown> = {}) => ({
  tipoTurnoId: individual,
  profesionalId,
  pacienteIds: [paciente],
  modalidad: 'PRESENCIAL',
  consultorioId,
  fecha: lunes(),
  hora: '10:00',
  ...extra,
});

async function crear(cliente: Cliente, extra: Record<string, unknown> = {}) {
  return cliente.post('/api/v1/turnos', turno(extra));
}

async function estadoDe(id: string) {
  return (
    await ctx.db.selectFrom('turno').select('estado').where('id', '=', id).executeTakeFirstOrThrow()
  ).estado;
}

/** Turno de HOY a la hora que sea, cargado directo en la base (para probar el check-in a cualquier hora). */
async function turnoDeHoy(pacienteId = paciente, modalidad = 'PRESENCIAL') {
  const ahora = Date.now();
  const inicio = new Date(ahora - (ahora % 60_000));
  const finDelDia = instanteCordoba(sumarDias(hoyCordoba(), 1), '00:00');
  const fin = new Date(Math.min(inicio.getTime() + 30 * 60_000, finDelDia.getTime()));
  const { id } = await ctx.db
    .insertInto('turno')
    .values({
      tipo_turno_id: individual,
      profesional_id: profesionalId,
      modalidad,
      consultorio_id: modalidad === 'PRESENCIAL' ? consultorio2Id : null,
      inicio,
      fin: fin > inicio ? fin : new Date(inicio.getTime() + 60_000),
      creado_por: admin.usuarioId,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('turno_participante')
    .values({
      turno_id: id,
      paciente_id: pacienteId,
      agregado_por: admin.usuarioId,
      rango: sql<string>`tstzrange(now(), now() + interval '1 minute')`,
      vigente: true,
    })
    .execute();
  return id;
}

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(async () => {
  // Los parámetros de la agenda vuelven a sus valores iniciales.
  await ctx.db
    .updateTable('configuracion')
    .set({ valor: JSON.stringify(15) })
    .where('clave', '=', 'agenda_intervalo_minutos')
    .execute();
  await ctx.cerrar();
});

beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  prof = await entrarComo(ctx, 'PROFESIONAL');
  const tipos = await ctx.db.selectFrom('tipo_turno').select(['id', 'codigo']).execute();
  individual = tipos.find((t) => t.codigo === 'SESION_INDIVIDUAL')!.id;
  taller = tipos.find((t) => t.codigo === 'TALLER')!.id;
  evaluacion = tipos.find((t) => t.codigo === 'EVALUACION_ADMISION')!.id;
  const sede = await admin.post('/api/v1/agenda/lugares', {
    nombre: 'Sede ficticia',
    tipo: 'SEDE',
  });
  expect(sede.status).toBe(201);
  sedeId = sede.body.id;
  const c1 = await admin.post('/api/v1/agenda/consultorios', {
    lugarId: sedeId,
    nombre: 'Consultorio 1',
  });
  const c2 = await admin.post('/api/v1/agenda/consultorios', {
    lugarId: sedeId,
    nombre: 'Consultorio 2',
  });
  const sala = await admin.post('/api/v1/agenda/consultorios', {
    lugarId: sedeId,
    nombre: 'Salón',
    tipo: 'SALA',
    capacidad: 3,
  });
  consultorioId = c1.body.id;
  consultorio2Id = c2.body.id;
  salaId = sala.body.id;
  profesionalId = await nuevoProfesional('Agenda', prof.usuarioId);
  otroProfesionalId = await nuevoProfesional('Otra');
  paciente = await pacienteIngresado('Uno', profesionalId);
  paciente2 = await pacienteIngresado('Dos', profesionalId);
});

describe('D-046 · módulo Configuración', () => {
  it('el Administrador edita el horario de la sede y el intervalo; se valida cada valor', async () => {
    const lista = await admin.get('/api/v1/configuracion/parametros');
    expect(lista.status).toBe(200);
    expect(lista.body.map((p: { clave: string }) => p.clave)).toEqual(
      expect.arrayContaining(['agenda_horario_centro', 'agenda_intervalo_minutos']),
    );
    expect(
      (await admin.put('/api/v1/configuracion/parametros/agenda_intervalo_minutos', { valor: 7 }))
        .status,
    ).toBe(400);
    const solapado = [
      { dia: 1, desde: '08:00', hasta: '12:00' },
      { dia: 1, desde: '11:00', hasta: '13:00' },
    ];
    expect(
      (
        await admin.put('/api/v1/configuracion/parametros/agenda_horario_centro', {
          valor: solapado,
        })
      ).status,
    ).toBe(400);
    expect(
      (await admin.put('/api/v1/configuracion/parametros/agenda_intervalo_minutos', { valor: 30 }))
        .status,
    ).toBe(204);
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'CONFIGURACION_EDITADA')
      .where('usuario_id', '=', admin.usuarioId)
      .executeTakeFirstOrThrow();
    expect(evento.detalle).toEqual({ clave: 'agenda_intervalo_minutos' });
    expect(
      (await admin.put('/api/v1/configuracion/parametros/no_existe', { valor: 1 })).status,
    ).toBe(404);
    await admin.put('/api/v1/configuracion/parametros/agenda_intervalo_minutos', { valor: 15 });
  });

  it('Dirección consulta y edita la configuración (D-061); Recepción no la ve', async () => {
    const direccion = await entrarComo(ctx, 'DIRECCION');
    expect((await direccion.get('/api/v1/configuracion/parametros')).status).toBe(200);
    expect(
      (
        await direccion.put('/api/v1/configuracion/parametros/agenda_intervalo_minutos', {
          valor: 15,
        })
      ).status,
    ).toBe(204);
    expect((await recep.get('/api/v1/configuracion/parametros')).status).toBe(403);
    // Quien agenda sí ve los tipos de turno activos.
    expect((await recep.get('/api/v1/configuracion/tipos-turno')).status).toBe(200);
  });

  it('tipos de turno: se crean, se editan, y los del sistema no se desactivan', async () => {
    const nuevo = await admin.post('/api/v1/configuracion/tipos-turno', {
      nombre: 'Taller de lectura',
      grupal: true,
      duracionMinutos: 60,
      cupoMaximo: 8,
    });
    expect(nuevo.status).toBe(201);
    expect(nuevo.body).toMatchObject({ codigo: 'TALLER_DE_LECTURA', grupal: true, cupoMaximo: 8 });
    expect(
      (
        await admin.post('/api/v1/configuracion/tipos-turno', {
          nombre: 'Sin cupo',
          grupal: true,
          duracionMinutos: 60,
        })
      ).status,
    ).toBe(400);
    expect(
      (await admin.patch(`/api/v1/configuracion/tipos-turno/${nuevo.body.id}`, { activo: false }))
        .body.activo,
    ).toBe(false);
    expect(
      (await admin.patch(`/api/v1/configuracion/tipos-turno/${evaluacion}`, { activo: false }))
        .status,
    ).toBe(409);
  });
});

describe('RF-45 · lugares, consultorios y salas', () => {
  it('Recepción ve los consultorios pero no los crea; los nombres no se repiten por lugar', async () => {
    const lista = await recep.get('/api/v1/agenda/lugares');
    expect(lista.status).toBe(200);
    expect(lista.body[0].consultorios).toHaveLength(3);
    expect(
      (await recep.post('/api/v1/agenda/consultorios', { lugarId: sedeId, nombre: 'Otro' })).status,
    ).toBe(403);
    expect(
      (
        await admin.post('/api/v1/agenda/consultorios', {
          lugarId: sedeId,
          nombre: 'consultorio 1',
        })
      ).status,
    ).toBe(409);
  });

  it('un consultorio con turnos futuros no se desactiva; sin turnos, sí', async () => {
    expect((await crear(recep)).status).toBe(201);
    expect(
      (await admin.post(`/api/v1/agenda/consultorios/${consultorioId}/desactivar`)).status,
    ).toBe(409);
    expect(
      (await admin.post(`/api/v1/agenda/consultorios/${consultorio2Id}/desactivar`)).status,
    ).toBe(204);
    expect((await crear(recep, { consultorioId: consultorio2Id, hora: '12:00' })).status).toBe(400);
  });
});

describe('RF-40, RF-43, RF-44 · alta de turnos y solapamientos', () => {
  it('Recepción agenda un turno individual presencial; queda programado y auditado', async () => {
    const r = await crear(recep);
    expect(r.status).toBe(201);
    expect(r.body.ids).toHaveLength(1);
    const detalle = await recep.get(`/api/v1/turnos/${r.body.ids[0]}`);
    expect(detalle.body).toMatchObject({
      estado: 'PROGRAMADO',
      fecha: lunes(),
      hora: '10:00',
      horaFin: '10:45',
      modalidad: 'PRESENCIAL',
      consultorio: { id: consultorioId, nombre: 'Consultorio 1', lugar: 'Sede ficticia' },
      participantes: [{ pacienteId: paciente, asistencia: null }],
      habilitaEvolutiva: false,
    });
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['paciente_id', 'detalle'])
      .where('accion', '=', 'TURNO_CREADO')
      .where('recurso_id', '=', r.body.ids[0])
      .executeTakeFirstOrThrow();
    expect(evento.paciente_id).toBe(paciente);
  });

  it('RN-01: el profesional no tiene dos turnos superpuestos; se sugiere el horario libre más cercano', async () => {
    expect((await crear(recep)).status).toBe(201);
    const r = await crear(recep, {
      pacienteIds: [paciente2],
      consultorioId: consultorio2Id,
      hora: '10:30',
    });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('AGENDA_CONFLICTO');
    expect(r.body.error.extra.conflictos[0].motivo).toMatch(/profesional ya tiene un turno/);
    expect(r.body.error.extra.sugerencia).toMatchObject({ fecha: lunes(), hora: '10:45' });
  });

  it('RN-02: un consultorio no aloja dos turnos superpuestos', async () => {
    expect((await crear(recep)).status).toBe(201);
    const r = await crear(recep, { profesionalId: otroProfesionalId, pacienteIds: [paciente2] });
    expect(r.status).toBe(409);
    expect(r.body.error.extra.conflictos[0].motivo).toMatch(/consultorio está ocupado/);
  });

  it('RN-03: un paciente no tiene dos turnos superpuestos', async () => {
    expect((await crear(recep)).status).toBe(201);
    const r = await crear(recep, {
      profesionalId: otroProfesionalId,
      modalidad: 'VIRTUAL',
      consultorioId: null,
      hora: '10:15',
    });
    expect(r.status).toBe(409);
    expect(r.body.error.extra.conflictos[0].motivo).toMatch(/Uno Ficticio ya tiene un turno/);
  });

  it('la base también impide la superposición aunque se saltee la API (RN-01)', async () => {
    const r = await crear(recep);
    const t = await ctx.db
      .selectFrom('turno')
      .selectAll()
      .where('id', '=', r.body.ids[0])
      .executeTakeFirstOrThrow();
    await expect(
      ctx.db
        .insertInto('turno')
        .values({
          tipo_turno_id: t.tipo_turno_id,
          profesional_id: t.profesional_id,
          modalidad: 'VIRTUAL',
          inicio: t.inicio,
          fin: t.fin,
          creado_por: admin.usuarioId,
        })
        .execute(),
    ).rejects.toThrow(/turno_profesional_sin_superposicion/);
  });

  it('RN-04: fuera del horario de la sede, de la disponibilidad o con licencia, no se agenda', async () => {
    const fuera = await crear(recep, { hora: '20:30' });
    expect(fuera.status).toBe(409);
    expect(fuera.body.error.extra.conflictos[0].motivo).toMatch(/horario de atención de la sede/);
    await admin.put(`/api/v1/profesionales/${profesionalId}/disponibilidad`, {
      franjas: [{ diaSemana: 1, desde: '14:00', hasta: '18:00' }],
    });
    const sinDisponibilidad = await crear(recep);
    expect(sinDisponibilidad.body.error.extra.conflictos[0].motivo).toMatch(
      /disponibilidad del profesional/,
    );
    await admin.post(`/api/v1/profesionales/${profesionalId}/licencias`, {
      tipo: 'VACACIONES',
      desde: lunes(),
      hasta: lunes(),
    });
    const conLicencia = await crear(recep, { hora: '15:00' });
    expect(conLicencia.body.error.extra.conflictos[0].motivo).toMatch(/licencia/);
    expect(conLicencia.body.error.extra.sugerencia.fecha > lunes()).toBe(true);
  });

  it('D-047: en un lugar externo no rige el horario de la sede, pero sí la disponibilidad', async () => {
    const externo = await admin.post('/api/v1/agenda/lugares', {
      nombre: 'Club ficticio',
      tipo: 'EXTERNO',
      direccion: 'Calle Falsa 123',
    });
    const salon = await admin.post('/api/v1/agenda/consultorios', {
      lugarId: externo.body.id,
      nombre: 'Salón del club',
      tipo: 'SALA',
      capacidad: 20,
    });
    // Sábado 15 h: la sede cierra a las 13, el profesional atiende hasta las 20.
    const sabado = sumarDias(lunes(), 5);
    expect(
      (await crear(recep, { fecha: sabado, hora: '15:00', consultorioId: consultorioId })).status,
    ).toBe(409);
    expect(
      (await crear(recep, { fecha: sabado, hora: '15:00', consultorioId: salon.body.id })).status,
    ).toBe(201);
  });

  it('CU-07: sin ingreso solo se agenda una evaluación; A7: la evaluación pasa la admisión a "evaluación"', async () => {
    const p = await admin.post('/api/v1/pacientes', { nombre: 'Nuevo', apellido: 'Ficticio' });
    const nuevo = p.body.datos.id as string;
    const sinIngreso = await crear(recep, { pacienteIds: [nuevo] });
    expect(sinIngreso.status).toBe(400);
    expect(sinIngreso.body.error.message).toMatch(/no completó el ingreso/);
    const adm = await recep.post('/api/v1/admisiones', {
      pacienteId: nuevo,
      motivo: 'Consulta ficticia',
    });
    expect((await crear(recep, { tipoTurnoId: evaluacion, pacienteIds: [nuevo] })).status).toBe(
      400,
    );
    const r = await crear(recep, {
      tipoTurnoId: evaluacion,
      pacienteIds: [nuevo],
      admisionId: adm.body.id,
    });
    expect(r.status).toBe(201);
    const a = await recep.get(`/api/v1/admisiones/${adm.body.id}`);
    expect(a.body.estado).toBe('EVALUACION');
    expect(a.body.cambios.at(-1).motivo).toMatch(/Evaluación agendada/);
    expect((await recep.get(`/api/v1/turnos/${r.body.ids[0]}`)).body).toMatchObject({
      admisionId: adm.body.id,
      tipo: { esEvaluacion: true },
      horaFin: '11:00',
    });
  });

  it('RF-46: un turno virtual no lleva consultorio y guarda el enlace https', async () => {
    expect(
      (
        await crear(recep, {
          modalidad: 'VIRTUAL',
          consultorioId: null,
          enlace: 'http://meet.example/x',
        })
      ).status,
    ).toBe(400);
    const r = await crear(recep, {
      modalidad: 'VIRTUAL',
      consultorioId: null,
      enlace: 'https://meet.google.com/abc-defg-hij',
    });
    expect(r.status).toBe(201);
    expect((await recep.get(`/api/v1/turnos/${r.body.ids[0]}`)).body.enlace).toBe(
      'https://meet.google.com/abc-defg-hij',
    );
  });

  it('A6: con más de una cobertura vigente hay que elegir cuál usar', async () => {
    const os1 = await admin.post('/api/v1/financiadores', {
      nombre: 'OS Uno',
      tipo: 'OBRA_SOCIAL',
    });
    const os2 = await admin.post('/api/v1/financiadores', { nombre: 'OS Dos', tipo: 'PREPAGA' });
    const c1 = await recep.post(`/api/v1/pacientes/${paciente}/coberturas`, {
      financiadorId: os1.body.id,
      vigenteDesde: '2026-01-01',
    });
    await recep.post(`/api/v1/pacientes/${paciente}/coberturas`, {
      financiadorId: os2.body.id,
      vigenteDesde: '2026-01-01',
    });
    expect((await crear(recep)).status).toBe(400);
    const r = await crear(recep, { coberturas: { [paciente]: c1.body.id } });
    expect(r.status).toBe(201);
    expect(
      (await recep.get(`/api/v1/turnos/${r.body.ids[0]}`)).body.participantes[0].cobertura,
    ).toBe('OS Uno');
  });
});

describe('RF-41, RN-06 · series recurrentes', () => {
  it('una serie semanal crea una ocurrencia por semana hasta la fecha de fin', async () => {
    const r = await crear(recep, { recurrencia: { frecuenciaSemanas: 1, hasta: lunes(3) } });
    expect(r.status).toBe(201);
    expect(r.body.ids).toHaveLength(4);
    const lista = await recep.get(
      `/api/v1/turnos?desde=${lunes()}&hasta=${lunes(3)}&pacienteId=${paciente}`,
    );
    expect(lista.body.map((t: { fecha: string }) => t.fecha)).toEqual([
      lunes(),
      lunes(1),
      lunes(2),
      lunes(3),
    ]);
    expect(new Set(lista.body.map((t: { serieId: string }) => t.serieId)).size).toBe(1);
  });

  it('una ocurrencia con conflicto frena la serie; con "omitir conflictos" se crea el resto', async () => {
    await crear(recep, { fecha: lunes(2), pacienteIds: [paciente2] });
    const r = await crear(recep, { recurrencia: { frecuenciaSemanas: 1, hasta: lunes(3) } });
    expect(r.status).toBe(409);
    expect(r.body.error.extra.conflictos).toEqual([
      expect.objectContaining({ fecha: lunes(2), hora: '10:00' }),
    ]);
    const omitiendo = await crear(recep, {
      recurrencia: { frecuenciaSemanas: 1, hasta: lunes(3) },
      omitirConflictos: true,
    });
    expect(omitiendo.status).toBe(201);
    expect(omitiendo.body.ids).toHaveLength(3);
    expect(omitiendo.body.omitidos).toHaveLength(1);
  });

  it('RF-41: una serie por cantidad crea esas sesiones y guarda la fecha de la última', async () => {
    const r = await crear(recep, { recurrencia: { frecuenciaSemanas: 2, cantidad: 3 } });
    expect(r.status).toBe(201);
    expect(r.body.ids).toHaveLength(3);
    const ultimo = (await recep.get(`/api/v1/turnos/${r.body.ids[2]}`)).body;
    expect(ultimo.fecha).toBe(lunes(4));
    expect(ultimo.serie).toEqual({ frecuenciaSemanas: 2, fechaFin: lunes(4) });
  });

  it('RF-41: por cantidad, omitir una fecha ocupada extiende la serie hasta completarla', async () => {
    await crear(recep, { fecha: lunes(1), pacienteIds: [paciente2] });
    const recurrencia = { frecuenciaSemanas: 1, cantidad: 3 };
    const frenada = await crear(recep, { recurrencia });
    expect(frenada.status).toBe(409);
    expect(frenada.body.error.extra.conflictos).toHaveLength(1);
    const r = await crear(recep, { recurrencia, omitirConflictos: true });
    expect(r.status).toBe(201);
    expect(r.body.omitidos).toHaveLength(1);
    const lista = await recep.get(
      `/api/v1/turnos?desde=${lunes()}&hasta=${lunes(5)}&pacienteId=${paciente}`,
    );
    expect(lista.body.map((t: { fecha: string }) => t.fecha)).toEqual([
      lunes(),
      lunes(2),
      lunes(3),
    ]);
  });

  it('RF-41: la serie lleva fecha de fin o cantidad, no las dos, y dura hasta un año', async () => {
    for (const fin of [
      {},
      { cantidad: 3, hasta: lunes(3) },
      { cantidad: 1 },
      { cantidad: 2.5 },
      { cantidad: 54 },
      { frecuenciaSemanas: 4, cantidad: 15 },
    ])
      expect((await crear(recep, { recurrencia: { frecuenciaSemanas: 1, ...fin } })).status).toBe(
        400,
      );
  });

  it('RN-06: editar una ocurrencia no toca el resto; "esta y las siguientes" sí', async () => {
    const r = await crear(recep, { recurrencia: { frecuenciaSemanas: 1, hasta: lunes(3) } });
    const [primero, segundo, tercero, cuarto] = r.body.ids as string[];
    const virtual = {
      modalidad: 'VIRTUAL',
      consultorioId: null,
      enlace: 'https://meet.google.com/x',
    };
    expect((await recep.patch(`/api/v1/turnos/${segundo}`, virtual)).body.cantidad).toBe(1);
    const modalidades = async () =>
      Promise.all(
        [primero, segundo, tercero, cuarto].map(
          async (id) => (await recep.get(`/api/v1/turnos/${id}`)).body.modalidad,
        ),
      );
    expect(await modalidades()).toEqual(['PRESENCIAL', 'VIRTUAL', 'PRESENCIAL', 'PRESENCIAL']);
    const serie = await recep.patch(`/api/v1/turnos/${tercero}`, {
      ...virtual,
      alcance: 'SIGUIENTES',
    });
    expect(serie.body.cantidad).toBe(2);
    expect(await modalidades()).toEqual(['PRESENCIAL', 'VIRTUAL', 'VIRTUAL', 'VIRTUAL']);
  });
});

describe('RF-42, RN-05 · reprogramar y cancelar con motivo', () => {
  it('reprogramar exige motivo, crea un turno nuevo y conserva el original', async () => {
    const r = await crear(recep);
    const id = r.body.ids[0] as string;
    expect(
      (await recep.post(`/api/v1/turnos/${id}/reprogramar`, { fecha: lunes(), hora: '11:00' }))
        .status,
    ).toBe(400);
    const nuevo = await recep.post(`/api/v1/turnos/${id}/reprogramar`, {
      fecha: sumarDias(lunes(), 1),
      hora: '11:00',
      motivo: 'Pedido del responsable',
    });
    expect(nuevo.status).toBe(200);
    const original = (await recep.get(`/api/v1/turnos/${id}`)).body;
    expect(original).toMatchObject({
      estado: 'REPROGRAMADO',
      motivoCambio: 'Pedido del responsable',
      reprogramadoA: nuevo.body.ids[0],
    });
    const reemplazo = (await recep.get(`/api/v1/turnos/${nuevo.body.ids[0]}`)).body;
    expect(reemplazo).toMatchObject({
      estado: 'PROGRAMADO',
      fecha: sumarDias(lunes(), 1),
      hora: '11:00',
      reprogramadoDesde: id,
      participantes: [{ pacienteId: paciente }],
    });
    // El horario original quedó libre.
    expect((await crear(recep, { pacienteIds: [paciente2] })).status).toBe(201);
  });

  it('RN-06: reprogramar "esta y las siguientes" corre toda la serie desde esa ocurrencia', async () => {
    const r = await crear(recep, { recurrencia: { frecuenciaSemanas: 1, hasta: lunes(2) } });
    const [, segundo] = r.body.ids as string[];
    const nuevo = await recep.post(`/api/v1/turnos/${segundo}/reprogramar`, {
      alcance: 'SIGUIENTES',
      fecha: sumarDias(lunes(1), 2),
      hora: '16:00',
      motivo: 'Cambio de horario escolar',
    });
    expect(nuevo.status).toBe(200);
    expect(nuevo.body.ids).toHaveLength(2);
    const lista = await recep.get(`/api/v1/turnos?desde=${lunes()}&hasta=${lunes(3)}`);
    expect(lista.body.map((t: { fecha: string; hora: string }) => `${t.fecha} ${t.hora}`)).toEqual([
      `${lunes()} 10:00`,
      `${sumarDias(lunes(1), 2)} 16:00`,
      `${sumarDias(lunes(2), 2)} 16:00`,
    ]);
  });

  it('RN-09: la cancelación del centro no cuenta como falta; la del paciente es ausencia con aviso', async () => {
    const a = (await crear(recep)).body.ids[0];
    const b = (await crear(recep, { hora: '12:00' })).body.ids[0];
    expect((await recep.post(`/api/v1/turnos/${a}/cancelar`, { origen: 'CENTRO' })).status).toBe(
      400,
    );
    expect(
      (
        await recep.post(`/api/v1/turnos/${a}/cancelar`, {
          origen: 'CENTRO',
          motivo: 'Corte de luz',
        })
      ).status,
    ).toBe(200);
    await recep.post(`/api/v1/turnos/${b}/cancelar`, {
      origen: 'PACIENTE',
      motivo: 'Avisó la madre',
    });
    const asistencia = async (id: string) =>
      (await recep.get(`/api/v1/turnos/${id}`)).body.participantes[0].asistencia;
    expect(await asistencia(a)).toBe('CANCELADO_CENTRO');
    expect(await asistencia(b)).toBe('AUSENTE_CON_AVISO');
    // Los cancelados no se listan salvo que se pidan, y se conservan.
    const lista = await recep.get(`/api/v1/turnos?desde=${lunes()}&hasta=${lunes()}`);
    expect(lista.body).toHaveLength(0);
    const todos = await recep.get(
      `/api/v1/turnos?desde=${lunes()}&hasta=${lunes()}&incluirCancelados=1`,
    );
    expect(todos.body.map((t: { estado: string }) => t.estado)).toEqual(['CANCELADO', 'CANCELADO']);
  });

  it('la API no borra turnos: el usuario de la aplicación no tiene DELETE', async () => {
    const id = (await crear(recep)).body.ids[0];
    await expect(ctx.dbApp.deleteFrom('turno').where('id', '=', id).execute()).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('RF-40, A8 · turnos grupales', () => {
  it('un taller suma pacientes hasta el cupo y la capacidad de la sala', async () => {
    const tercero = await pacienteIngresado('Tres', profesionalId);
    const cuarto = await pacienteIngresado('Cuatro', profesionalId);
    const r = await crear(recep, {
      tipoTurnoId: taller,
      pacienteIds: [paciente, paciente2],
      consultorioId: salaId,
      hora: '14:00',
    });
    expect(r.status).toBe(201);
    const id = r.body.ids[0];
    expect((await recep.get(`/api/v1/turnos/${id}`)).body.horaFin).toBe('15:30');
    expect(
      (await recep.post(`/api/v1/turnos/${id}/participantes`, { pacienteId: tercero })).status,
    ).toBe(204);
    const lleno = await recep.post(`/api/v1/turnos/${id}/participantes`, { pacienteId: cuarto });
    expect(lleno.status).toBe(400);
    expect(lleno.body.error.message).toMatch(/cupo/);
    expect(
      (
        await recep.post(`/api/v1/turnos/${id}/participantes/${tercero}/quitar`, {
          motivo: 'Cambió de grupo',
        })
      ).status,
    ).toBe(204);
    expect(
      (await recep.post(`/api/v1/turnos/${id}/participantes`, { pacienteId: cuarto })).status,
    ).toBe(204);
    // RN-03 también en grupales: el participante no puede estar en otro turno a la misma hora.
    const choque = await crear(recep, {
      profesionalId: otroProfesionalId,
      pacienteIds: [cuarto],
      consultorioId,
      hora: '14:30',
    });
    expect(choque.status).toBe(409);
  });

  it('un turno individual no lleva más de un paciente', async () => {
    expect((await crear(recep, { pacienteIds: [paciente, paciente2] })).status).toBe(400);
  });
});

describe('RF-48, RF-49, A6 · check-in y atención', () => {
  it('llegada → en espera → en atención → finalizado, con asistencia y cobertura copiadas', async () => {
    const os = await admin.post('/api/v1/financiadores', {
      nombre: 'OS Check',
      tipo: 'OBRA_SOCIAL',
    });
    await recep.post(`/api/v1/pacientes/${paciente}/coberturas`, {
      financiadorId: os.body.id,
      plan: 'Plan ficticio',
      numeroAfiliado: 'FICT-1',
      vigenteDesde: '2026-01-01',
    });
    const id = await turnoDeHoy();
    expect((await prof.post(`/api/v1/turnos/${id}/iniciar`)).status).toBe(409);
    expect((await prof.post(`/api/v1/turnos/${id}/finalizar`, {})).status).toBe(409);
    expect((await recep.post(`/api/v1/turnos/${id}/llegada`, {})).status).toBe(204);
    expect(await estadoDe(id)).toBe('EN_ESPERA');
    expect((await prof.post(`/api/v1/turnos/${id}/iniciar`)).status).toBe(204);
    expect(await estadoDe(id)).toBe('EN_ATENCION');
    expect((await prof.post(`/api/v1/turnos/${id}/finalizar`, {})).status).toBe(204);
    const detalle = (await prof.get(`/api/v1/turnos/${id}`)).body;
    expect(detalle).toMatchObject({
      estado: 'FINALIZADO',
      habilitaEvolutiva: true,
      profesionalAtendio: { id: profesionalId },
      participantes: [{ asistencia: 'PRESENTE', cobertura: 'OS Check' }],
    });
    const copia = await ctx.db
      .selectFrom('turno_participante')
      .select(['cobertura_plan', 'cobertura_numero_afiliado', 'cobertura_registrada_en'])
      .where('turno_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(copia).toMatchObject({
      cobertura_plan: 'Plan ficticio',
      cobertura_numero_afiliado: 'FICT-1',
    });
    expect(copia.cobertura_registrada_en).not.toBeNull();
  });

  it('RN-09: ausencia con o sin aviso; un turno futuro no se marca ausente', async () => {
    const hoy = await turnoDeHoy();
    expect((await recep.post(`/api/v1/turnos/${hoy}/ausente`, { conAviso: false })).status).toBe(
      204,
    );
    expect(await estadoDe(hoy)).toBe('AUSENTE');
    const futuro = (await crear(recep)).body.ids[0];
    expect((await recep.post(`/api/v1/turnos/${futuro}/ausente`, { conAviso: true })).status).toBe(
      409,
    );
    expect((await recep.post(`/api/v1/turnos/${futuro}/llegada`, {})).status).toBe(409);
  });

  it('un turno virtual se inicia sin registrar la llegada', async () => {
    const id = await turnoDeHoy(paciente2, 'VIRTUAL');
    expect((await prof.post(`/api/v1/turnos/${id}/iniciar`)).status).toBe(204);
  });
});

describe('Alcance "propio" (RN-15, D-045) en la agenda', () => {
  it('el Profesional ve solo su agenda, agenda solo para sí y no cancela (sin "archivar")', async () => {
    const propio = (await crear(recep)).body.ids[0];
    const ajeno = (
      await crear(recep, {
        profesionalId: otroProfesionalId,
        pacienteIds: [paciente2],
        consultorioId: consultorio2Id,
      })
    ).body.ids[0];
    const lista = await prof.get(`/api/v1/turnos?desde=${lunes()}&hasta=${lunes()}`);
    expect(lista.body.map((t: { id: string }) => t.id)).toEqual([propio]);
    expect((await prof.get(`/api/v1/turnos/${ajeno}`)).status).toBe(404);
    expect((await crear(prof, { profesionalId: otroProfesionalId, hora: '15:00' })).status).toBe(
      403,
    );
    expect((await crear(prof, { hora: '15:00', pacienteIds: [paciente2] })).status).toBe(201);
    expect(
      (await prof.post(`/api/v1/turnos/${propio}/cancelar`, { origen: 'CENTRO', motivo: 'Prueba' }))
        .status,
    ).toBe(403);
  });

  it('el Profesional Líder ve la agenda de los integrantes de su equipo', async () => {
    const lider = await entrarComo(ctx, 'PROFESIONAL_LIDER');
    const liderId = await nuevoProfesional('Líder', lider.usuarioId);
    await admin.post('/api/v1/admisiones/equipos', {
      nombre: 'Equipo agenda',
      profesionalIds: [liderId, profesionalId],
      liderId,
    });
    const delEquipo = (await crear(recep)).body.ids[0];
    const ajeno = (
      await crear(recep, {
        profesionalId: otroProfesionalId,
        pacienteIds: [paciente2],
        consultorioId: consultorio2Id,
      })
    ).body.ids[0];
    expect((await lider.get(`/api/v1/turnos/${delEquipo}`)).status).toBe(200);
    expect((await lider.get(`/api/v1/turnos/${ajeno}`)).status).toBe(404);
  });
});

describe('RF-47 · vistas y horarios libres', () => {
  it('lista por profesional, consultorio o paciente, con un rango de hasta 62 días', async () => {
    await crear(recep);
    await crear(recep, {
      profesionalId: otroProfesionalId,
      pacienteIds: [paciente2],
      consultorioId: consultorio2Id,
    });
    const base = `/api/v1/turnos?desde=${lunes()}&hasta=${sumarDias(lunes(), 6)}`;
    expect((await recep.get(`${base}&profesionalId=${otroProfesionalId}`)).body).toHaveLength(1);
    expect((await recep.get(`${base}&consultorioId=${consultorioId}`)).body).toHaveLength(1);
    expect((await recep.get(`${base}&pacienteId=${paciente2}`)).body).toHaveLength(1);
    expect((await recep.get(base)).body).toHaveLength(2);
    expect(
      (await recep.get(`/api/v1/turnos?desde=${lunes()}&hasta=${sumarDias(lunes(), 70)}`)).status,
    ).toBe(400);
  });

  it('CU-07: los horarios libres respetan la ocupación y ofrecen los consultorios libres', async () => {
    await crear(recep);
    const r = await recep.get(
      `/api/v1/agenda/horarios-libres?profesionalId=${profesionalId}&fecha=${lunes()}&duracionMinutos=45&modalidad=PRESENCIAL&pacienteIds=${paciente2}`,
    );
    expect(r.status).toBe(200);
    const horas = r.body.map((h: { hora: string }) => h.hora);
    expect(horas[0]).toBe('08:00');
    expect(horas).not.toContain('10:00');
    expect(horas).not.toContain('09:30');
    expect(horas).toContain('10:45');
    expect(horas.at(-1)).toBe('19:15');
    expect(r.body[0].consultorios.map((c: { nombre: string }) => c.nombre)).toEqual([
      'Consultorio 1',
      'Consultorio 2',
      'Salón',
    ]);
    const parametros = await recep.get('/api/v1/agenda/parametros');
    expect(parametros.body.intervaloMinutos).toBe(15);
    expect(parametros.body.tiposTurno.length).toBeGreaterThanOrEqual(3);
  });
});
