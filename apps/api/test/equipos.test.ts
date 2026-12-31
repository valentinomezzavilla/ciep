import { hoyCordoba, instanteCordoba, problemaDeJerarquia, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
 * Etapa 8 · Equipos, jerarquía y organigrama: RF-60 a RF-63, RN-19, RN-20 (D-050). Todo es ficticio.
 * Equipo: Líder → Referente (Profesional) → Integrante (Profesional). "Ajeno" no integra el equipo.
 */
let ctx: Contexto;
let admin: Cliente;
let recep: Cliente;
let lider: Cliente;
let referente: Cliente;
let integrante: Cliente;
let ajeno: Cliente;
let liderId: string;
let refId: string;
let intId: string;
let ajenoId: string;
let equipoId: string;
let paciente: string;
let individual: string;

const API = '/api/v1';

async function ficha(nombre: string, usuarioId: string) {
  const r = await admin.post(`${API}/profesionales`, {
    nombre,
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId,
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function usuario(correo: string, rol: string) {
  await crearUsuarioDePrueba(ctx.db, { correo, accesos: [{ portal: 'CENTRO', rol }] });
  return entrar(ctx.app, correo);
}

const composicion = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Equipo Norte',
  tipo: 'ESPECIALIDAD',
  liderId,
  integrantes: [
    { profesionalId: liderId, cargo: 'Coordinación' },
    { profesionalId: refId, cargo: 'Referente', superiorId: liderId },
    { profesionalId: intId, superiorId: refId },
  ],
  ...extra,
});

async function turnoDe(profesionalId: string, diasAtras = 1) {
  const inicio = instanteCordoba(sumarDias(hoyCordoba(), -diasAtras), '10:00');
  const fin = new Date(inicio.getTime() + 45 * 60_000);
  const { id } = await ctx.db
    .insertInto('turno')
    .values({
      tipo_turno_id: individual,
      profesional_id: profesionalId,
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
  return id;
}

const turnosQueVe = async (c: Cliente) => {
  const desde = sumarDias(hoyCordoba(), -7);
  const r = await c.get(`${API}/turnos?desde=${desde}&hasta=${hoyCordoba()}`);
  expect(r.status).toBe(200);
  return (r.body as { id: string }[]).map((t) => t.id);
};

const acciones = (valores: Record<string, boolean>) =>
  admin.put(`${API}/equipos/${equipoId}`, composicion({ acciones: valores }));

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  lider = await entrarComo(ctx, 'PROFESIONAL_LIDER');
  referente = await entrarComo(ctx, 'PROFESIONAL');
  integrante = await usuario('integrante@ciep.example', 'PROFESIONAL');
  ajeno = await usuario('ajeno@ciep.example', 'PROFESIONAL');
  liderId = await ficha('Líder', lider.usuarioId);
  refId = await ficha('Referente', referente.usuarioId);
  intId = await ficha('Integrante', integrante.usuarioId);
  ajenoId = await ficha('Ajeno', ajeno.usuarioId);
  individual = (
    await ctx.db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;
  const e = await admin.post(`${API}/equipos`, composicion());
  expect(e.status).toBe(201);
  equipoId = e.body.id;
  const p = await admin.post(`${API}/pacientes`, {
    nombre: 'Supervisado',
    apellido: 'Ficticio',
    fechaNacimiento: '2012-01-01',
    documentoTipo: 'DNI',
    documentoNumero: '30777666',
  });
  expect(p.status).toBe(201);
  paciente = p.body.datos.id;
  await ctx.db
    .insertInto('asignacion_paciente')
    .values({ paciente_id: paciente, profesional_id: intId, responsable_id: admin.usuarioId })
    .execute();
});

describe('RF-60, RF-61 · equipos con integrantes y jerarquía', () => {
  it('crea el equipo, lo lista y avisa en la app a sus integrantes; la auditoría no lleva nombres', async () => {
    const lista = await integrante.get(`${API}/equipos`);
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([
      expect.objectContaining({
        id: equipoId,
        nombre: 'Equipo Norte',
        tipo: 'ESPECIALIDAD',
        lider: 'Líder Ficticio',
        cantidadIntegrantes: 3,
        soyIntegrante: true,
      }),
    ]);
    const d = await ajeno.get(`${API}/equipos/${equipoId}`);
    expect(d.status).toBe(200);
    const porId = Object.fromEntries(
      (d.body.integrantes as { profesionalId: string }[]).map((i) => [i.profesionalId, i]),
    );
    expect(porId[refId]).toMatchObject({ cargo: 'Referente', superiorId: liderId, esLider: false });
    expect(porId[intId]).toMatchObject({ superiorId: refId });
    expect(porId[liderId]).toMatchObject({ esLider: true, superiorId: null, especialidades: [] });
    expect(d.body.puede).toEqual({
      editarTodo: false,
      editarJerarquia: false,
      archivar: false,
      reasignar: false,
    });
    expect(d.body.acciones).toContainEqual({
      accion: 'EDITAR_EVOLUTIVAS',
      permitida: false,
      porDefecto: false,
    });

    const avisos = await ctx.db
      .selectFrom('notificacion')
      .select('usuario_id')
      .where('tipo', '=', 'EQUIPO_ALTA')
      .execute();
    expect(avisos.map((a) => a.usuario_id).sort()).toEqual(
      [lider.usuarioId, referente.usuarioId, integrante.usuarioId].sort(),
    );
    const ev = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'EQUIPO_CREADO')
      .executeTakeFirstOrThrow();
    expect(JSON.stringify(ev.detalle)).not.toMatch(/Norte|Ficticio|Referente/);
  });

  it('un nombre repetido entre equipos activos se rechaza; sin permiso no se crea', async () => {
    expect((await admin.post(`${API}/equipos`, composicion())).body.error.code).toBe(
      'EQUIPO_REPETIDO',
    );
    expect((await lider.post(`${API}/equipos`, composicion({ nombre: 'Otro' }))).status).toBe(403);
  });
});

describe('RN-19 · un superior por integrante y sin ciclos', () => {
  it('la validación rechaza ciclos, superiores ajenos al equipo y un Líder que reporta a otro', () => {
    expect(
      problemaDeJerarquia(
        [
          { profesionalId: 'a', superiorId: 'c' },
          { profesionalId: 'b', superiorId: 'a' },
          { profesionalId: 'c', superiorId: 'b' },
        ],
        null,
      ),
    ).toMatch(/ciclos/);
    expect(problemaDeJerarquia([{ profesionalId: 'a', superiorId: 'z' }], null)).toMatch(
      /integrante/,
    );
    expect(
      problemaDeJerarquia(
        [
          { profesionalId: 'a', superiorId: null },
          { profesionalId: 'b', superiorId: 'a' },
        ],
        'b',
      ),
    ).toMatch(/Líder/);
  });

  it('la API responde 400 ante un ciclo y la base lo impide aunque se saltee la API', async () => {
    const r = await admin.put(
      `${API}/equipos/${equipoId}`,
      composicion({
        liderId: null,
        integrantes: [
          { profesionalId: liderId, superiorId: intId },
          { profesionalId: refId, superiorId: liderId },
          { profesionalId: intId, superiorId: refId },
        ],
      }),
    );
    expect(r.status).toBe(400);
    // El Líder no puede tener superior y Referente no puede reportarle a Integrante (que le reporta).
    await expect(
      ctx.db
        .updateTable('integrante_equipo')
        .set({ superior_id: intId })
        .where('equipo_id', '=', equipoId)
        .where('profesional_id', '=', refId)
        .execute(),
    ).rejects.toThrow(/ciclos/);
    // El superior tiene que ser del mismo equipo (clave foránea compuesta).
    const otro = await admin.post(`${API}/equipos`, {
      nombre: 'Equipo Sur',
      integrantes: [{ profesionalId: ajenoId }],
    });
    await expect(
      ctx.db
        .updateTable('integrante_equipo')
        .set({ superior_id: liderId })
        .where('equipo_id', '=', otro.body.id)
        .where('profesional_id', '=', ajenoId)
        .execute(),
    ).rejects.toThrow();
  });

  it('el Líder cambia cargos, "reporta a" y acciones, pero no integrantes; nadie más del equipo edita', async () => {
    const nueva = composicion({
      integrantes: [
        { profesionalId: liderId },
        { profesionalId: refId, cargo: 'Referente clínica' },
        { profesionalId: intId, superiorId: liderId },
      ],
      acciones: { VER_AGENDA: false },
    });
    expect((await lider.put(`${API}/equipos/${equipoId}`, nueva)).status).toBe(204);
    const d = await lider.get(`${API}/equipos/${equipoId}`);
    expect(d.body.puede).toMatchObject({ editarTodo: false, editarJerarquia: true });
    expect(d.body.acciones).toContainEqual({
      accion: 'VER_AGENDA',
      permitida: false,
      porDefecto: true,
    });
    const sumar = await lider.put(
      `${API}/equipos/${equipoId}`,
      composicion({ integrantes: [...composicion().integrantes, { profesionalId: ajenoId }] }),
    );
    expect(sumar.status).toBe(403);
    expect(sumar.body.error.code).toBe('SOLO_JERARQUIA');
    expect((await referente.put(`${API}/equipos/${equipoId}`, composicion())).status).toBe(403);
    const ev = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'EQUIPO_EDITADO')
      .executeTakeFirstOrThrow();
    expect(ev.detalle).toMatchObject({ acciones: ['VER_AGENDA'], agregados: [], quitados: [] });
  });
});

describe('RF-62, RN-20 · acciones del superior sobre quienes le reportan', () => {
  it('ver su agenda: el Referente ve la del Integrante mientras el equipo lo permita', async () => {
    const t = await turnoDe(intId);
    expect(await turnosQueVe(referente)).toContain(t);
    expect(await turnosQueVe(ajeno)).not.toContain(t);
    // El Integrante no ve la agenda de su superior.
    const delRef = await turnoDe(refId, 2);
    expect(await turnosQueVe(integrante)).not.toContain(delRef);
    expect((await acciones({ VER_AGENDA: false })).status).toBe(204);
    expect(await turnosQueVe(referente)).not.toContain(t);
  });

  it('ver sus evolutivas: lectura auditada sin escribir; apagada, queda fuera de su alcance', async () => {
    const base = `${API}/pacientes/${paciente}/historial`;
    const h = await referente.get(base);
    expect(h.status).toBe(200);
    expect(h.body).toMatchObject({ modo: 'jerarquia', puede: { crear: false } });
    const ev = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'LECTURA_CLINICA')
      .where('usuario_id', '=', referente.usuarioId)
      .executeTakeFirstOrThrow();
    expect(ev.detalle).toMatchObject({ jerarquia: true });
    expect((await ajeno.get(base)).status).toBe(404);
    // Editar sus evolutivas no está permitido por defecto.
    const escribir = await referente.post(`${base}/entradas`, {
      tipo: 'NOTA',
      texto: 'Texto ficticio',
    });
    expect(escribir.status).toBe(404);
    expect((await acciones({ VER_EVOLUTIVAS: false })).status).toBe(204);
    expect((await referente.get(base)).status).toBe(404);
  });

  it('RN-20: un superior cuyo rol no ve lo clínico no lo ve por la jerarquía', async () => {
    const recepId = await ficha('Recepción', recep.usuarioId);
    const r = await admin.put(
      `${API}/equipos/${equipoId}`,
      composicion({
        integrantes: [
          { profesionalId: liderId },
          { profesionalId: refId, superiorId: liderId },
          { profesionalId: recepId, superiorId: liderId },
          { profesionalId: intId, superiorId: recepId },
        ],
      }),
    );
    expect(r.status).toBe(204);
    expect((await recep.get(`${API}/pacientes/${paciente}/historial`)).status).toBe(403);
    const sup = await recep.get(`${API}/equipos/supervision`);
    expect(sup.body).toEqual([
      expect.objectContaining({ pacienteId: paciente, verHistorial: false, reasignar: true }),
    ]);
  });

  it('registrar su licencia: el Referente sí, alguien ajeno no', async () => {
    const lic = { tipo: 'VACACIONES', desde: hoyCordoba(), hasta: hoyCordoba() };
    expect((await referente.get(`${API}/profesionales/${intId}`)).body.licencias).toBe(true);
    expect((await referente.post(`${API}/profesionales/${intId}/licencias`, lic)).status).toBe(201);
    expect((await ajeno.post(`${API}/profesionales/${intId}/licencias`, lic)).status).toBe(403);
    // Hacia arriba no: el Integrante no registra licencias de su superior.
    expect((await integrante.post(`${API}/profesionales/${refId}/licencias`, lic)).status).toBe(
      403,
    );
    expect((await acciones({ APROBAR_LICENCIA: false })).status).toBe(204);
    expect((await referente.post(`${API}/profesionales/${intId}/licencias`, lic)).status).toBe(403);
  });

  it('reasignar: RN-20 frena al Referente (su rol no edita admisiones); el Líder reasigna y avisa', async () => {
    const datos = { pacienteId: paciente, deProfesionalId: intId, aProfesionalId: refId };
    expect((await referente.post(`${API}/equipos/${equipoId}/reasignar`, datos)).status).toBe(403);
    const sup = await referente.get(`${API}/equipos/supervision`);
    expect(sup.body).toEqual([
      expect.objectContaining({ pacienteId: paciente, verHistorial: true, reasignar: false }),
    ]);
    const fuera = await lider.post(`${API}/equipos/${equipoId}/reasignar`, {
      ...datos,
      aProfesionalId: ajenoId,
    });
    expect(fuera.body.error.code).toBe('FUERA_DEL_EQUIPO');
    expect((await referente.get(`${API}/equipos/${equipoId}/pacientes`)).status).toBe(403);
    expect((await lider.get(`${API}/equipos/${equipoId}/pacientes`)).body).toEqual([
      expect.objectContaining({ pacienteId: paciente, profesionalId: intId }),
    ]);
    const r = await lider.post(`${API}/equipos/${equipoId}/reasignar`, datos);
    expect(r.status).toBe(201);
    const vigentes = await ctx.db
      .selectFrom('asignacion_paciente')
      .select('profesional_id')
      .where('paciente_id', '=', paciente)
      .where('hasta', 'is', null)
      .execute();
    expect(vigentes).toEqual([{ profesional_id: refId }]);
    const aviso = await ctx.db
      .selectFrom('notificacion')
      .select(['titulo', 'paciente_id'])
      .where('usuario_id', '=', referente.usuarioId)
      .where('tipo', '=', 'PACIENTE_ASIGNADO')
      .executeTakeFirstOrThrow();
    expect(aviso).toEqual({
      titulo: 'Te asignaron un paciente de tu equipo',
      paciente_id: paciente,
    });
    expect(aviso.titulo).not.toMatch(/Supervisado/);
    // Ya no está asignado a Integrante: no se puede repetir.
    expect((await lider.post(`${API}/equipos/${equipoId}/reasignar`, datos)).status).toBe(404);
  });
});

describe('Quitar integrantes y archivar equipos', () => {
  it('quitar a un integrante corta el alcance del Líder sobre sus pacientes y libera a quienes le reportaban', async () => {
    expect((await lider.get(`${API}/pacientes/${paciente}`)).status).toBe(200);
    const r = await admin.put(
      `${API}/equipos/${equipoId}`,
      composicion({
        integrantes: [{ profesionalId: liderId }, { profesionalId: intId, superiorId: liderId }],
      }),
    );
    expect(r.status).toBe(204);
    const fila = await ctx.db
      .selectFrom('integrante_equipo')
      .select(['hasta'])
      .where('equipo_id', '=', equipoId)
      .where('profesional_id', '=', refId)
      .executeTakeFirstOrThrow();
    expect(fila.hasta).not.toBeNull();
    expect((await referente.get(`${API}/pacientes/${paciente}/historial`)).status).toBe(404);

    const sinInt = await admin.put(
      `${API}/equipos/${equipoId}`,
      composicion({ integrantes: [{ profesionalId: liderId }] }),
    );
    expect(sinInt.status).toBe(204);
    expect((await lider.get(`${API}/pacientes/${paciente}`)).status).toBe(404);
    // Volver a sumarlo reactiva la fila (no se duplica).
    expect((await admin.put(`${API}/equipos/${equipoId}`, composicion())).status).toBe(204);
    expect((await lider.get(`${API}/pacientes/${paciente}`)).status).toBe(200);
  });

  it('archivar quita los efectos del equipo y lo deja de solo lectura', async () => {
    expect((await lider.post(`${API}/equipos/${equipoId}/archivar`, {})).status).toBe(403);
    expect((await admin.post(`${API}/equipos/${equipoId}/archivar`, {})).status).toBe(204);
    expect((await lider.get(`${API}/pacientes/${paciente}`)).status).toBe(404);
    expect((await referente.get(`${API}/pacientes/${paciente}/historial`)).status).toBe(404);
    expect((await admin.get(`${API}/equipos`)).body).toEqual([]);
    expect((await admin.get(`${API}/equipos?archivados=1`)).body).toHaveLength(1);
    expect((await admin.put(`${API}/equipos/${equipoId}`, composicion())).status).toBe(409);
    expect((await admin.get(`${API}/admisiones/equipos`)).body).toEqual([]);
  });
});

describe('RF-63 · organigrama del centro', () => {
  it('sigue el orden de los roles, arma el árbol del equipo y deja aparte a Recepción', async () => {
    const r = await ajeno.get(`${API}/equipos/organigrama`);
    expect(r.status).toBe(200);
    expect(r.body.niveles.map((n: { rol: string }) => n.rol)).toEqual(['Administrador']);
    const [equipo] = r.body.equipos;
    expect(equipo.arbol).toHaveLength(1);
    expect(equipo.arbol[0]).toMatchObject({ id: liderId, esLider: true });
    expect(equipo.arbol[0].hijos[0]).toMatchObject({ id: refId, detalle: 'Referente' });
    expect(equipo.arbol[0].hijos[0].hijos[0]).toMatchObject({ id: intId });
    expect(r.body.aparte).toEqual([
      { rol: 'Recepción', personas: [expect.objectContaining({ usuarioId: recep.usuarioId })] },
    ]);
    expect(r.body.sinEquipo).toEqual([{ profesionalId: ajenoId, nombre: 'Ajeno Ficticio' }]);
  });
});
