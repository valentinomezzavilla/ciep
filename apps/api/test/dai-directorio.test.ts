import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { tareaDiariaDai } from '../src/modules/dai-directorio/tarea-diaria';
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
 * Fase 2 · Etapa D1: directorio DAI, zonas e instituciones (RF-D01 a RF-D08, RF-D10 a RF-D14;
 * RN-D05, RN-D15, RN-D16, RN-D18) y la institución registrada en la ficha del paciente (AD-D08).
 */

let ctx: Contexto;
let admin: Cliente;
let lider: Cliente;

const API = '/api/v1/dai';
const PDF = Buffer.from('%PDF-1.4\n% documento ficticio de prueba\n').toString('base64');

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  await sql`DELETE FROM tarea_diaria WHERE tarea = 'dai_diaria'`.execute(ctx.db);
  admin = await entrarEnDai('admin', 'ADMINISTRADOR');
  lider = await entrarEnDai('lider', 'PROFESIONAL_LIDER');
});

async function entrarEnDai(nombre: string, rol: string, centro?: string): Promise<Cliente> {
  const correo = `${nombre}.dai@ciep.example`;
  await crearUsuarioDePrueba(ctx.db, {
    correo,
    accesos: [{ portal: 'DAI', rol }, ...(centro ? [{ portal: 'CENTRO', rol: centro }] : [])],
  });
  return entrar(ctx.app, correo);
}

async function zona(nombre: string) {
  const r = await admin.post(`${API}/zonas`, { nombre });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function especialidad(nombre: string) {
  const id = (
    await ctx.db
      .insertInto('especialidad')
      .values({ nombre })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
  return id;
}

const altaDai = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Ana',
  apellido: 'Acompañante',
  fechaNacimiento: '1995-03-10',
  email: 'ana.dai@ciep.example',
  telefono: '351 555 0303',
  domicilio: 'Pasaje Ficticio 45',
  especialidadIds: [] as string[],
  zonaIds: [] as string[],
  perfil: { formacion: 'Acompañante terapéutica', experienciaAnios: 4, radioKm: 10 },
  ...extra,
});

async function crearDai(extra: Record<string, unknown> = {}) {
  const r = await admin.post(`${API}/profesionales`, altaDai(extra));
  expect(r.status).toBe(201);
  return r.body.id as string;
}

async function disponibilidad(id: string, franjas: object[]) {
  const r = await admin.put(`${API}/profesionales/${id}/disponibilidad`, { franjas });
  expect(r.status).toBe(200);
}

/** Vincula la ficha a un usuario con rol Profesional DAI y entra con él. */
async function entrarComoDai(id: string, nombre: string) {
  const cliente = await entrarEnDai(nombre, 'PROFESIONAL_DAI');
  await ctx.db
    .updateTable('profesional')
    .set({ usuario_id: cliente.usuarioId })
    .where('persona_id', '=', id)
    .execute();
  return cliente;
}

describe('D1 · acceso al portal DAI', () => {
  it('RN-21: sin rol en el portal DAI no se usa el directorio, aunque tenga el Centro', async () => {
    const soloCentro = await entrarComo(ctx, 'ADMINISTRADOR');
    const r = await soloCentro.get(`${API}/profesionales`);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('PORTAL_NO_HABILITADO');
  });

  it('el rol Profesional DAI existe y es de sistema', async () => {
    const rol = await ctx.db
      .selectFrom('rol')
      .select(['es_sistema', 'requiere_2fa'])
      .where('codigo', '=', 'PROFESIONAL_DAI')
      .executeTakeFirstOrThrow();
    expect(rol).toEqual({ es_sistema: true, requiere_2fa: false });
  });
});

describe('RF-D01 a RF-D05 · CU-D01 · CU-D02 · directorio DAI', () => {
  it('da de alta un DAI con perfil, especialidades y zonas (CU-D01)', async () => {
    const at = await especialidad('Acompañamiento terapéutico');
    const centro = await zona('Barrio Ficticio Centro');
    const id = await crearDai({ especialidadIds: [at], zonaIds: [centro] });
    const r = await admin.get(`${API}/profesionales/${id}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      tipo: 'DAI',
      nombre: 'Ana',
      especialidades: [{ id: at }],
      zonas: [{ id: centro, nombre: 'Barrio Ficticio Centro' }],
      perfil: { formacion: 'Acompañante terapéutica', experienciaAnios: 4, radioKm: 10 },
      estado: 'DISPONIBLE',
      edicion: 'TOTAL',
      // Sin franjas no recibe sugerencias (D-054, P1).
      datosIncompletos: true,
    });
    expect(r.body.edad).toBeGreaterThanOrEqual(30);
    const prof = await ctx.db
      .selectFrom('profesional')
      .select('tipo')
      .where('persona_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(prof.tipo).toBe('DAI');
  });

  it('suma el perfil DAI a un profesional del Centro, que pasa a "Centro y DAI" (AD-D02)', async () => {
    const persona = await ctx.db
      .insertInto('persona')
      .values({ nombre: 'Bruno', apellido: 'Centro' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await ctx.db
      .insertInto('profesional')
      .values({ persona_id: persona.id, tipo: 'CENTRO' })
      .execute();
    const sin = await admin.get(`${API}/profesionales/sin-perfil`);
    expect(sin.body.map((p: { id: string }) => p.id)).toContain(persona.id);
    const r = await admin.post(`${API}/profesionales/${persona.id}/perfil`, { perfil: {} });
    expect(r.status).toBe(201);
    expect(r.body.tipo).toBe('AMBOS');
    const otra = await admin.post(`${API}/profesionales/${persona.id}/perfil`, { perfil: {} });
    expect(otra.status).toBe(409);
  });

  it('D-055: quien trabaja en el DAI tiene perfil aunque lo carguen desde el Centro; si vuelve a "Centro", queda inactivo', async () => {
    const persona = await ctx.db
      .insertInto('persona')
      .values({ nombre: 'Carla', apellido: 'Desde Centro' })
      .returning('id')
      .executeTakeFirstOrThrow();
    // Como lo hace la pantalla de Profesionales del Centro (Fase 1): tipo "Centro y DAI".
    await ctx.db
      .insertInto('profesional')
      .values({ persona_id: persona.id, tipo: 'AMBOS' })
      .execute();
    const listado = await admin.get(`${API}/profesionales?q=Carla`);
    expect(listado.body.items).toMatchObject([{ id: persona.id, estado: 'DISPONIBLE' }]);

    await ctx.db
      .updateTable('profesional')
      .set({ tipo: 'CENTRO' })
      .where('persona_id', '=', persona.id)
      .execute();
    expect((await admin.get(`${API}/profesionales/${persona.id}`)).body.estado).toBe('INACTIVO');
    expect((await admin.get(`${API}/profesionales?q=Carla`)).body.items).toEqual([]);
    const sin = await admin.get(`${API}/profesionales/sin-perfil`);
    expect(sin.body.map((p: { id: string }) => p.id)).toContain(persona.id);
    // Sumarlo otra vez lo reactiva en el DAI con el mismo perfil.
    const r = await admin.post(`${API}/profesionales/${persona.id}/perfil`, {
      perfil: { titulo: 'Acompañante' },
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      tipo: 'AMBOS',
      estado: 'DISPONIBLE',
      perfil: { titulo: 'Acompañante' },
    });
  });

  it('RF-D05: filtra por especialidad, zona, edad, día y horario de disponibilidad', async () => {
    const at = await especialidad('Acompañamiento terapéutico');
    const ps = await especialidad('Psicopedagogía');
    const norte = await zona('Zona Ficticia Norte');
    const sur = await zona('Zona Ficticia Sur');
    // El portal DAI lee el catálogo de especialidades sin pasar por el Centro.
    const catalogo = await lider.get(`${API}/profesionales/especialidades`);
    expect(catalogo.status).toBe(200);
    expect(catalogo.body.map((e: { id: string }) => e.id).sort()).toEqual([at, ps].sort());
    const ana = await crearDai({ especialidadIds: [at], zonaIds: [norte] });
    const beto = await crearDai({
      nombre: 'Beto',
      email: 'beto.dai@ciep.example',
      fechaNacimiento: '1970-01-01',
      especialidadIds: [ps],
      zonaIds: [sur],
    });
    await disponibilidad(ana, [{ diaSemana: 1, desde: '08:00', hasta: '12:00' }]);
    await disponibilidad(beto, [{ diaSemana: 2, desde: '14:00', hasta: '18:00' }]);
    const ids = async (q: string) =>
      (await lider.get(`${API}/profesionales?${q}`)).body.items.map((d: { id: string }) => d.id);
    expect(await ids('')).toEqual([ana, beto]);
    expect(await ids(`especialidadId=${ps}`)).toEqual([beto]);
    expect(await ids(`zonaId=${norte}`)).toEqual([ana]);
    expect(await ids('edadMin=40')).toEqual([beto]);
    expect(await ids('edadMax=40')).toEqual([ana]);
    expect(await ids('diaSemana=1')).toEqual([ana]);
    expect(await ids('diaSemana=1&desde=09:00&hasta=11:00')).toEqual([ana]);
    expect(await ids('diaSemana=1&desde=11:00&hasta=13:00')).toEqual([]);
    expect(await ids('diaSemana=2&desde=15:00')).toEqual([beto]);
    expect(await ids('q=bet')).toEqual([beto]);
    const lista = (await lider.get(`${API}/profesionales`)).body.items;
    expect(lista[0]).toMatchObject({ minutosDisponibles: 240, datosIncompletos: false });
    // Mínimo dato en listados: sin domicilio ni documento.
    expect(lista[0]).not.toHaveProperty('domicilio');
    expect(lista[0]).not.toHaveProperty('datos');
    expect((await lider.get(`${API}/profesionales?desde=09:00`)).status).toBe(400);
  });

  it('RN-D05: el estado se calcula (inactivo si se archiva o se inactiva la ficha)', async () => {
    const id = await crearDai();
    expect((await admin.get(`${API}/profesionales/${id}`)).body.estado).toBe('DISPONIBLE');
    await ctx.db
      .updateTable('profesional')
      .set({ estado: 'INACTIVO' })
      .where('persona_id', '=', id)
      .execute();
    expect((await admin.get(`${API}/profesionales/${id}`)).body.estado).toBe('INACTIVO');
    const inactivos = await admin.get(`${API}/profesionales?estado=INACTIVO`);
    expect(inactivos.body.items.map((d: { id: string }) => d.id)).toEqual([id]);
  });
});

describe('RF-D08 · RN-D18 · archivar sin borrar', () => {
  it('archiva con motivo, sale del listado, conserva la ficha y se reactiva', async () => {
    const id = await crearDai();
    expect((await admin.post(`${API}/profesionales/${id}/archivar`, {})).status).toBe(400);
    const r = await admin.post(`${API}/profesionales/${id}/archivar`, {
      motivo: 'Dejó el servicio',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      estado: 'INACTIVO',
      perfil: { archivado: true, motivoArchivo: 'Dejó el servicio' },
    });
    expect((await admin.get(`${API}/profesionales`)).body.items).toEqual([]);
    const fila = await ctx.db
      .selectFrom('perfil_dai')
      .select('archivado_en')
      .where('profesional_id', '=', id)
      .executeTakeFirst();
    expect(fila?.archivado_en).not.toBeNull();
    const re = await admin.post(`${API}/profesionales/${id}/reactivar`);
    expect(re.body.estado).toBe('DISPONIBLE');
    // Recepción no archiva (matriz §5.2).
    const recep = await entrarEnDai('recep', 'ADMINISTRATIVO');
    expect(
      (await recep.post(`${API}/profesionales/${id}/archivar`, { motivo: 'X motivo' })).status,
    ).toBe(403);
  });

  it('la base no deja borrar perfiles, documentos ni instituciones (RN-D18)', async () => {
    const id = await crearDai();
    await expect(
      sql`DELETE FROM perfil_dai WHERE profesional_id = ${id}`.execute(ctx.dbApp),
    ).rejects.toThrow(/permission denied/);
    await expect(sql`DELETE FROM institucion`.execute(ctx.dbApp)).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('RN-D15 · domicilio exacto del DAI', () => {
  it('lo ven el Líder, Recepción y Dirección (D-060), auditado; otro DAI no; cada DAI ve el suyo', async () => {
    const ana = await crearDai();
    const beto = await crearDai({ nombre: 'Beto', email: 'beto.dai@ciep.example' });
    const recep = await entrarEnDai('recep', 'ADMINISTRATIVO');
    const dir = await entrarEnDai('direccion', 'DIRECCION');
    const anaCliente = await entrarComoDai(ana, 'ana');

    const deLider = await lider.get(`${API}/profesionales/${ana}`);
    expect(deLider.body.domicilio).toBe('Pasaje Ficticio 45');
    expect((await recep.get(`${API}/profesionales/${ana}`)).body.domicilio).toBe(
      'Pasaje Ficticio 45',
    );
    const deDireccion = await dir.get(`${API}/profesionales/${ana}`);
    expect(deDireccion.status).toBe(200);
    expect(deDireccion.body.domicilio).toBe('Pasaje Ficticio 45');
    expect((await anaCliente.get(`${API}/profesionales/${ana}`)).body.domicilio).toBe(
      'Pasaje Ficticio 45',
    );
    expect((await anaCliente.get(`${API}/profesionales/${beto}`)).body).not.toHaveProperty(
      'domicilio',
    );

    const auditados = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['usuario_id', 'detalle'])
      .where('accion', '=', 'DAI_DOMICILIO_CONSULTADO')
      .where('recurso_id', '=', ana)
      .execute();
    expect(auditados.map((a) => a.usuario_id).sort()).toEqual(
      [lider.usuarioId, recep.usuarioId, dir.usuarioId].sort(),
    );
    // El detalle no lleva el domicilio.
    expect(JSON.stringify(auditados)).not.toContain('Pasaje');
  });
});

describe('Alcance propio del Profesional DAI (matriz §5.2)', () => {
  it('edita su contacto y su disponibilidad, no los de otro ni el resto de su ficha', async () => {
    const at = await especialidad('Acompañamiento terapéutico');
    const ana = await crearDai();
    const beto = await crearDai({ nombre: 'Beto', email: 'beto.dai@ciep.example' });
    const cli = await entrarComoDai(ana, 'ana');

    expect((await cli.get(`${API}/profesionales/mio`)).body).toEqual({ id: ana });
    const ficha = await cli.get(`${API}/profesionales/${ana}`);
    expect(ficha.body.edicion).toBe('CONTACTO');
    expect(
      (await cli.patch(`${API}/profesionales/${ana}`, { telefono: '351 555 9999' })).status,
    ).toBe(200);
    const fuera = await cli.patch(`${API}/profesionales/${ana}`, { especialidadIds: [at] });
    expect(fuera.status).toBe(403);
    expect(fuera.body.error.code).toBe('SOLO_CONTACTO');
    const franjas = { franjas: [{ diaSemana: 3, desde: '09:00', hasta: '12:00' }] };
    const disp = await cli.put(`${API}/profesionales/${ana}/disponibilidad`, franjas);
    expect(disp.status).toBe(200);
    expect(disp.body.minutosDisponibles).toBe(180);

    expect((await cli.patch(`${API}/profesionales/${beto}`, { telefono: '1' })).status).toBe(403);
    expect((await cli.put(`${API}/profesionales/${beto}/disponibilidad`, franjas)).status).toBe(
      403,
    );
    expect((await cli.post(`${API}/profesionales`, altaDai())).status).toBe(403);
    // Ve el directorio (matriz: V) y no las instituciones ajenas a sus asignaciones (RN-D14).
    expect((await cli.get(`${API}/profesionales`)).status).toBe(200);
    expect((await cli.get(`${API}/instituciones`)).body.items).toEqual([]);
  });
});

describe('RF-D06 · RN-D16 · documentación del DAI', () => {
  it('carga cifrado, descarga auditada, marca vencidos y archiva con motivo', async () => {
    const ana = await crearDai();
    const r = await lider.post(`${API}/profesionales/${ana}/documentos`, {
      tipo: 'SEGURO',
      descripcion: 'Seguro de responsabilidad civil',
      venceEl: '2020-01-31',
      archivo: { nombre: 'seguro.pdf', contenido: PDF },
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ tipo: 'SEGURO', vencido: true, venceEl: '2020-01-31' });

    const enBase = await ctx.db
      .selectFrom('documento_dai')
      .select('contenido')
      .where('id', '=', r.body.id)
      .executeTakeFirstOrThrow();
    expect(enBase.contenido.equals(Buffer.from(PDF, 'base64'))).toBe(false);

    const archivo = await lider.get(`${API}/profesionales/${ana}/documentos/${r.body.id}/archivo`);
    expect(archivo.status).toBe(200);
    expect(archivo.headers['content-disposition']).toContain('attachment');
    expect(Buffer.from(archivo.body).toString()).toContain('%PDF-1.4');

    const lista = await admin.get(`${API}/profesionales`);
    expect(lista.body.items[0].documentacionVencida).toBe(true);

    const falso = await lider.post(`${API}/profesionales/${ana}/documentos`, {
      tipo: 'OTRO',
      descripcion: 'No es un PDF',
      archivo: { nombre: 'x.pdf', contenido: Buffer.from('hola').toString('base64') },
    });
    expect(falso.status).toBe(400);

    const arch = await lider.post(`${API}/profesionales/${ana}/documentos/${r.body.id}/archivar`, {
      motivo: 'Se renovó',
    });
    expect(arch.status).toBe(204);
    expect((await lider.get(`${API}/profesionales/${ana}/documentos`)).body).toEqual([]);
    expect(
      (await lider.get(`${API}/profesionales/${ana}/documentos?archivados=1`)).body,
    ).toHaveLength(1);
  });

  it('cada DAI ve y carga solo su documentación; Dirección ve y carga la de todos (D-061); nadie la borra', async () => {
    const ana = await crearDai();
    const beto = await crearDai({ nombre: 'Beto', email: 'beto.dai@ciep.example' });
    const cli = await entrarComoDai(ana, 'ana');
    const doc = {
      tipo: 'TITULO',
      descripcion: 'Título',
      archivo: { nombre: 't.pdf', contenido: PDF },
    };
    expect((await cli.post(`${API}/profesionales/${ana}/documentos`, doc)).status).toBe(201);
    expect((await cli.post(`${API}/profesionales/${beto}/documentos`, doc)).status).toBe(403);
    expect((await cli.get(`${API}/profesionales/${beto}/documentos`)).status).toBe(403);
    const dir = await entrarEnDai('direccion', 'DIRECCION');
    expect((await dir.get(`${API}/profesionales/${ana}/documentos`)).body).toHaveLength(1);
    expect((await dir.post(`${API}/profesionales/${ana}/documentos`, doc)).status).toBe(201);
  });

  it('RN-D16: la tarea diaria avisa una sola vez lo que vence pronto, al DAI y a quien gestiona', async () => {
    const ana = await crearDai();
    const cli = await entrarComoDai(ana, 'ana');
    const hoy = await sql<{
      d: string;
    }>`SELECT to_char((now() at time zone 'America/Argentina/Cordoba')::date + 10, 'YYYY-MM-DD') AS d`.execute(
      ctx.db,
    );
    const lejos = '2099-12-31';
    for (const venceEl of [hoy.rows[0]!.d, lejos])
      await admin.post(`${API}/profesionales/${ana}/documentos`, {
        tipo: 'SEGURO',
        descripcion: `Seguro ${venceEl}`,
        venceEl,
        archivo: { nombre: 's.pdf', contenido: PDF },
      });
    const r = await tareaDiariaDai(ctx.db, '2026-12-22');
    expect(r).not.toBeNull();
    expect(await tareaDiariaDai(ctx.db, '2026-12-22')).toBeNull();
    const avisos = await ctx.db
      .selectFrom('notificacion')
      .select(['usuario_id', 'tipo', 'titulo', 'cuerpo'])
      .where('tipo', '=', 'DAI_DOCUMENTO_VENCE')
      .execute();
    const destinatarios = avisos.map((a) => a.usuario_id);
    expect(destinatarios).toEqual(
      expect.arrayContaining([cli.usuarioId, admin.usuarioId, lider.usuarioId]),
    );
    // Un aviso por persona (solo el documento que vence en 10 días) y sin datos personales.
    expect(new Set(destinatarios).size).toBe(destinatarios.length);
    expect(JSON.stringify(avisos)).not.toContain('Ana');
    // Al día siguiente no se repite.
    await tareaDiariaDai(ctx.db, '2026-12-23');
    const despues = await ctx.db
      .selectFrom('notificacion')
      .select('id')
      .where('tipo', '=', 'DAI_DOCUMENTO_VENCE')
      .execute();
    expect(despues).toHaveLength(avisos.length);
  });
});

describe('RF-D10 a RF-D14 · CU-D03 · instituciones', () => {
  it('alta, contactos, requisitos, pacientes vinculados y archivo sin perder historial', async () => {
    const z = await zona('Zona Ficticia Oeste');
    const r = await admin.post(`${API}/instituciones`, {
      nombre: 'Escuela Ficticia N° 10',
      tipo: 'ESCUELA_COMUN',
      domicilio: 'Calle Inventada 10',
      zonaId: z,
    });
    expect(r.status).toBe(201);
    const id = r.body.id as string;
    const c = await admin.post(`${API}/instituciones/${id}/contactos`, {
      nombre: 'Directora Ficticia',
      cargo: 'Directora',
      telefono: '351 555 1010',
      correo: 'direccion@escuela.example',
    });
    expect(c.status).toBe(201);
    expect(
      (
        await admin.patch(`${API}/instituciones/${id}/contactos/${c.body.id}`, {
          cargo: 'Vicedirectora',
        })
      ).body.cargo,
    ).toBe('Vicedirectora');
    const req = await admin.post(`${API}/instituciones/${id}/requisitos`, {
      descripcion: 'Seguro vigente del acompañante',
    });
    expect(req.status).toBe(201);

    const det = await lider.get(`${API}/instituciones/${id}`);
    expect(det.body).toMatchObject({
      nombre: 'Escuela Ficticia N° 10',
      zona: { id: z },
      contactos: [{ nombre: 'Directora Ficticia', cargo: 'Vicedirectora' }],
      requisitos: [{ descripcion: 'Seguro vigente del acompañante' }],
      archivada: false,
    });

    // Un paciente del Centro con esta institución aparece vinculado (RF-D13).
    const p = await ctx.db
      .insertInto('persona')
      .values({ nombre: 'Lucía', apellido: 'Paciente' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await ctx.db.insertInto('paciente').values({ persona_id: p.id, institucion_id: id }).execute();
    const vinc = await lider.get(`${API}/instituciones/${id}/vinculados`);
    expect(vinc.body).toEqual({
      pacientes: [{ id: p.id, nombre: 'Lucía', apellido: 'Paciente' }],
      dai: [],
    });
    expect((await lider.get(`${API}/instituciones`)).body.items[0].cantidadPacientes).toBe(1);

    expect(
      (await admin.post(`${API}/instituciones/${id}/contactos/${c.body.id}/archivar`)).status,
    ).toBe(204);
    const arch = await admin.post(`${API}/instituciones/${id}/archivar`, { motivo: 'Cerró' });
    expect(arch.body).toMatchObject({ archivada: true, motivoArchivo: 'Cerró', contactos: [] });
    expect((await admin.get(`${API}/instituciones`)).body.items).toEqual([]);
    expect((await admin.get(`${API}/instituciones?archivadas=1`)).body.items).toHaveLength(1);
    expect(
      await ctx.db
        .selectFrom('contacto_institucion')
        .select('archivado_en')
        .where('id', '=', c.body.id)
        .executeTakeFirst(),
    ).toBeDefined();
  });

  it('Recepción carga y edita pero no archiva; Dirección hace todo (D-061); el DAI no ve ajenas', async () => {
    const recep = await entrarEnDai('recep', 'ADMINISTRATIVO');
    const dir = await entrarEnDai('direccion', 'DIRECCION');
    const r = await recep.post(`${API}/instituciones`, {
      nombre: 'Jardín Ficticio',
      tipo: 'JARDIN',
    });
    expect(r.status).toBe(201);
    expect((await recep.patch(`${API}/instituciones/${r.body.id}`, { tipo: 'OTRA' })).status).toBe(
      200,
    );
    expect(
      (await recep.post(`${API}/instituciones/${r.body.id}/archivar`, { motivo: 'X motivo' }))
        .status,
    ).toBe(403);
    expect((await dir.get(`${API}/instituciones/${r.body.id}`)).status).toBe(200);
    expect((await dir.post(`${API}/instituciones`, { nombre: 'Otra', tipo: 'OTRA' })).status).toBe(
      201,
    );
    expect(
      (await dir.post(`${API}/instituciones/${r.body.id}/archivar`, { motivo: 'X motivo' })).status,
    ).toBe(200);
    const ana = await crearDai();
    const cli = await entrarComoDai(ana, 'ana');
    expect((await cli.get(`${API}/instituciones/${r.body.id}`)).status).toBe(403);
    expect((await cli.get(`${API}/instituciones/${r.body.id}/vinculados`)).status).toBe(403);
  });

  it('zonas: las edita quien configura; nombres únicos sin distinguir mayúsculas', async () => {
    await zona('Zona Ficticia Este');
    const dup = await admin.post(`${API}/zonas`, { nombre: 'zona ficticia este' });
    expect(dup.status).toBe(409);
    expect((await lider.post(`${API}/zonas`, { nombre: 'Otra zona' })).status).toBe(403);
    expect((await lider.get(`${API}/zonas`)).body).toHaveLength(1);
  });
});

describe('AD-D08 · institución registrada en la ficha del paciente (portal CENTRO)', () => {
  it('Recepción la elige o la crea rápido; una archivada no se puede elegir', async () => {
    const recep = await entrarComo(ctx, 'ADMINISTRATIVO');
    const rapida = await recep.post('/api/v1/instituciones/rapida', { nombre: 'Escuela Rápida' });
    expect(rapida.status).toBe(201);
    expect(rapida.body.tipo).toBe('SIN_CLASIFICAR');
    const opciones = await recep.get('/api/v1/instituciones/opciones?q=rápida');
    expect(opciones.body.map((o: { id: string }) => o.id)).toEqual([rapida.body.id]);

    const p = await recep.post('/api/v1/pacientes', {
      nombre: 'Tomás',
      apellido: 'Ficticio',
      institucionId: rapida.body.id,
    });
    expect(p.status).toBe(201);
    expect(p.body.institucion).toEqual({
      id: rapida.body.id,
      nombre: 'Escuela Rápida',
      archivada: false,
    });

    await admin.post(`${API}/instituciones/${rapida.body.id}/archivar`, { motivo: 'Duplicada' });
    const otro = await recep.post('/api/v1/pacientes', {
      nombre: 'Sol',
      apellido: 'Ficticia',
      institucionId: rapida.body.id,
    });
    expect(otro.status).toBe(400);
    expect(otro.body.error.code).toBe('INSTITUCION_INVALIDA');
    // El paciente que ya la tenía la sigue mostrando, marcada como archivada.
    const ficha = await recep.get(`/api/v1/pacientes/${p.body.datos.id}`);
    expect(ficha.body.institucion).toMatchObject({ archivada: true });
    const quitar = await recep.patch(`/api/v1/pacientes/${p.body.datos.id}`, {
      institucionId: null,
    });
    expect(quitar.body.institucion).toBeNull();
  });

  it('el Profesional del Centro no crea instituciones', async () => {
    const pro = await entrarComo(ctx, 'PROFESIONAL');
    expect((await pro.post('/api/v1/instituciones/rapida', { nombre: 'Algo' })).status).toBe(403);
  });
});
