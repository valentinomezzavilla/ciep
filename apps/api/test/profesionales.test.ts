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

let ctx: Contexto;
let admin: Cliente;

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
});

async function especialidad(nombre = 'Psicología') {
  const r = await admin.post('/api/v1/profesionales/especialidades', { nombre });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

const alta = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Paula',
  apellido: 'Ficticia',
  documentoTipo: 'DNI',
  documentoNumero: '30.111.222',
  fechaNacimiento: '1985-04-10',
  email: 'paula.f@ciep.example',
  telefono: '351 555 0101',
  domicilio: 'Calle Falsa 123',
  matricula: 'MP 1234',
  tipo: 'CENTRO',
  especialidadIds: [] as string[],
  ...extra,
});

describe('RF-10 · CU-03 · ficha del profesional', () => {
  it('crea la ficha con especialidades y devuelve el documento sin puntos', async () => {
    const psico = await especialidad();
    const res = await admin.post('/api/v1/profesionales', alta({ especialidadIds: [psico] }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      nombre: 'Paula',
      apellido: 'Ficticia',
      tipo: 'CENTRO',
      estado: 'ACTIVO',
      matricula: 'MP 1234',
      completo: true,
      especialidades: [{ id: psico, nombre: 'Psicología' }],
    });
    expect(res.body.datos).toMatchObject({
      documentoTipo: 'DNI',
      documentoNumero: '30111222',
      fechaNacimiento: '1985-04-10',
    });
  });

  it('admite profesionales de Centro, DAI o de ambos portales en una sola ficha', async () => {
    for (const tipo of ['CENTRO', 'DAI', 'AMBOS']) {
      expect(
        (
          await admin.post(
            '/api/v1/profesionales',
            alta({ tipo, documentoNumero: undefined, documentoTipo: undefined }),
          )
        ).status,
      ).toBe(201);
    }
    expect((await admin.post('/api/v1/profesionales', alta({ tipo: 'OTRO' }))).status).toBe(400);
  });

  it('valida los datos: nombre, documento incompleto, fecha futura y correo', async () => {
    const mal = await admin.post(
      '/api/v1/profesionales',
      alta({
        nombre: '',
        documentoNumero: undefined,
        fechaNacimiento: '2999-01-01',
        email: 'no-es-correo',
      }),
    );
    expect(mal.status).toBe(400);
    expect(Object.keys(mal.body.error.campos)).toEqual(
      expect.arrayContaining(['nombre', 'fechaNacimiento', 'email', 'documentoNumero']),
    );
  });

  it('rechaza especialidades inexistentes o inactivas', async () => {
    const psico = await especialidad();
    await admin.patch(`/api/v1/profesionales/especialidades/${psico}`, { activo: false });
    const res = await admin.post('/api/v1/profesionales', alta({ especialidadIds: [psico] }));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ESPECIALIDAD_INVALIDA');
  });

  it('vincula un usuario a la ficha, y un usuario no puede estar en dos fichas', async () => {
    const u = await crearUsuarioDePrueba(ctx.db, {
      correo: 'pro@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const a = await admin.post('/api/v1/profesionales', alta({ usuarioId: u.id }));
    expect(a.status).toBe(201);
    expect(a.body.usuario).toEqual({ id: u.id, correo: 'pro@ciep.example' });
    const b = await admin.post(
      '/api/v1/profesionales',
      alta({ usuarioId: u.id, documentoNumero: undefined, documentoTipo: undefined }),
    );
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('USUARIO_YA_VINCULADO');
    const c = await admin.post(
      '/api/v1/profesionales',
      alta({ usuarioId: '11111111-1111-4111-8111-111111111111' }),
    );
    expect(c.status).toBe(400);
  });

  it('edita la ficha, cambia especialidades y audita solo los nombres de los campos', async () => {
    const psico = await especialidad();
    const fono = await especialidad('Fonoaudiología');
    const { body } = await admin.post('/api/v1/profesionales', alta({ especialidadIds: [psico] }));
    const res = await admin.patch(`/api/v1/profesionales/${body.id}`, {
      apellido: 'Reservada',
      matricula: 'MP 9',
      especialidadIds: [fono],
    });
    expect(res.status).toBe(200);
    expect(res.body.apellido).toBe('Reservada');
    expect(res.body.especialidades).toEqual([{ id: fono, nombre: 'Fonoaudiología' }]);
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'PROFESIONAL_EDITADO')
      .where('recurso_id', '=', body.id)
      .executeTakeFirstOrThrow();
    expect(evento.detalle).toEqual({ campos: ['apellido', 'matricula', 'especialidadIds'] });
    expect(JSON.stringify(evento.detalle)).not.toContain('Reservada');
    expect((await admin.patch(`/api/v1/profesionales/${body.id}`, {})).status).toBe(400);
  });

  it('editar un campo no toca las especialidades ni el resto de la ficha', async () => {
    const psico = await especialidad();
    const { body } = await admin.post('/api/v1/profesionales', alta({ especialidadIds: [psico] }));
    const res = await admin.patch(`/api/v1/profesionales/${body.id}`, { telefono: '351 000 0000' });
    expect(res.body.especialidades).toHaveLength(1);
    expect(res.body).toMatchObject({ matricula: 'MP 1234', tipo: 'CENTRO' });
  });

  it('archiva y reactiva sin eliminar la ficha', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    const a = await admin.post(`/api/v1/profesionales/${body.id}/archivar`);
    expect(a.body.estado).toBe('INACTIVO');
    expect((await admin.get(`/api/v1/profesionales/${body.id}`)).status).toBe(200);
    expect((await admin.post(`/api/v1/profesionales/${body.id}/reactivar`)).body.estado).toBe(
      'ACTIVO',
    );
    const filas = await ctx.db.selectFrom('profesional').select('inactivado_en').execute();
    expect(filas).toHaveLength(1);
    expect(filas[0]?.inactivado_en).toBeNull();
  });
});

describe('RF-13 · listar y buscar profesionales', () => {
  it('filtra por texto, especialidad, tipo y estado, y pagina', async () => {
    const psico = await especialidad();
    const fono = await especialidad('Fonoaudiología');
    await admin.post(
      '/api/v1/profesionales',
      alta({
        nombre: 'Ana',
        apellido: 'Alfa',
        tipo: 'CENTRO',
        especialidadIds: [psico],
        documentoTipo: undefined,
        documentoNumero: undefined,
      }),
    );
    const b = await admin.post(
      '/api/v1/profesionales',
      alta({
        nombre: 'Beto',
        apellido: 'Beta',
        tipo: 'DAI',
        especialidadIds: [fono],
        documentoTipo: undefined,
        documentoNumero: undefined,
        matricula: 'XYZ-77',
      }),
    );
    await admin.post(
      '/api/v1/profesionales',
      alta({
        nombre: 'Cora',
        apellido: 'Gamma',
        tipo: 'AMBOS',
        especialidadIds: [psico, fono],
        documentoTipo: undefined,
        documentoNumero: undefined,
      }),
    );
    await admin.post(`/api/v1/profesionales/${b.body.id}/archivar`);

    const lista = async (q: string) => (await admin.get(`/api/v1/profesionales?${q}`)).body;
    expect((await lista('')).items.map((p: { apellido: string }) => p.apellido)).toEqual([
      'Alfa',
      'Beta',
      'Gamma',
    ]);
    expect((await lista('q=bet')).total).toBe(1);
    expect((await lista('q=XYZ')).total).toBe(1); // matrícula, con permiso completo
    expect((await lista(`especialidadId=${fono}`)).total).toBe(2);
    expect((await lista('tipo=DAI')).total).toBe(1);
    expect((await lista('estado=INACTIVO')).total).toBe(1);
    expect((await lista('porPagina=2&pagina=2')).items).toHaveLength(1);
    expect((await admin.get('/api/v1/profesionales?tipo=NADA')).status).toBe(400);
  });
});

describe('matriz · profesionales completo, básico y propio', () => {
  it('Administrativo ve solo los datos básicos: sin matrícula, contacto ni usuario', async () => {
    const psico = await especialidad();
    const { body } = await admin.post('/api/v1/profesionales', alta({ especialidadIds: [psico] }));
    const recep = await entrarComo(ctx, 'ADMINISTRATIVO');
    const lista = await recep.get('/api/v1/profesionales');
    expect(lista.status).toBe(200);
    expect(lista.body.items[0]).toEqual({
      id: body.id,
      nombre: 'Paula',
      apellido: 'Ficticia',
      tipo: 'CENTRO',
      estado: 'ACTIVO',
      especialidades: [{ id: psico, nombre: 'Psicología' }],
    });
    const ficha = await recep.get(`/api/v1/profesionales/${body.id}`);
    expect(ficha.body.completo).toBe(false);
    expect(ficha.body.datos).toBeUndefined();
    expect(JSON.stringify(ficha.body)).not.toContain('MP 1234');
    expect(JSON.stringify(ficha.body)).not.toContain('30111222');
    // La matrícula no se puede usar para buscar con permiso básico.
    expect((await recep.get('/api/v1/profesionales?q=MP 1234')).body.total).toBe(0);
    // Y no crea ni edita.
    expect((await recep.post('/api/v1/profesionales', alta())).status).toBe(403);
    expect((await recep.patch(`/api/v1/profesionales/${body.id}`, { apellido: 'X' })).status).toBe(
      403,
    );
  });

  it('Dirección ve la ficha completa pero no la modifica', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    const dir = await entrarComo(ctx, 'DIRECCION');
    expect((await dir.get(`/api/v1/profesionales/${body.id}`)).body.completo).toBe(true);
    expect((await dir.patch(`/api/v1/profesionales/${body.id}`, { telefono: '1' })).status).toBe(
      403,
    );
    expect((await dir.post(`/api/v1/profesionales/${body.id}/archivar`)).status).toBe(403);
  });

  it('el Profesional edita solo los datos de contacto de SU ficha', async () => {
    const u = await crearUsuarioDePrueba(ctx.db, {
      correo: 'pro@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const mia = await admin.post('/api/v1/profesionales', alta({ usuarioId: u.id }));
    const otra = await admin.post(
      '/api/v1/profesionales',
      alta({ nombre: 'Otra', documentoTipo: undefined, documentoNumero: undefined }),
    );
    const pro = await entrar(ctx.app, 'pro@ciep.example');

    const ok = await pro.patch(`/api/v1/profesionales/${mia.body.id}`, {
      telefono: '351 999 0000',
      email: 'nuevo@ciep.example',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.telefono).toBe('351 999 0000');

    const sinPermiso = await pro.patch(`/api/v1/profesionales/${mia.body.id}`, {
      matricula: 'NUEVA',
    });
    expect(sinPermiso.status).toBe(403);
    expect(sinPermiso.body.error.code).toBe('SOLO_CONTACTO');
    expect((await pro.patch(`/api/v1/profesionales/${mia.body.id}`, { tipo: 'DAI' })).status).toBe(
      403,
    );
    expect(
      (await pro.patch(`/api/v1/profesionales/${otra.body.id}`, { telefono: '1' })).status,
    ).toBe(403);
    // Tampoco toca la disponibilidad ni las licencias, ni archiva.
    expect(
      (await pro.put(`/api/v1/profesionales/${mia.body.id}/disponibilidad`, { franjas: [] }))
        .status,
    ).toBe(403);
    expect(
      (
        await pro.post(`/api/v1/profesionales/${mia.body.id}/licencias`, {
          tipo: 'LICENCIA',
          desde: '2026-01-01',
          hasta: '2026-01-02',
        })
      ).status,
    ).toBe(403);
    expect((await pro.post(`/api/v1/profesionales/${mia.body.id}/archivar`)).status).toBe(403);
    // Ve el resto de las fichas (matriz: "V").
    expect((await pro.get(`/api/v1/profesionales/${otra.body.id}`)).status).toBe(200);
  });
});

describe('RF-11 · disponibilidad semanal', () => {
  const franja = (diaSemana: number, desde: string, hasta: string) => ({ diaSemana, desde, hasta });

  it('guarda las franjas ordenadas y las reemplaza por completo', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    const url = `/api/v1/profesionales/${body.id}/disponibilidad`;
    const a = await admin.put(url, {
      franjas: [
        franja(3, '14:00', '18:00'),
        franja(1, '09:00', '13:00'),
        franja(1, '15:00', '19:30'),
      ],
    });
    expect(a.status).toBe(200);
    expect(
      a.body.map(
        (f: { diaSemana: number; desde: string; hasta: string }) =>
          `${f.diaSemana} ${f.desde}-${f.hasta}`,
      ),
    ).toEqual(['1 09:00-13:00', '1 15:00-19:30', '3 14:00-18:00']);
    const b = await admin.put(url, { franjas: [franja(5, '08:00', '12:00')] });
    expect(b.body).toHaveLength(1);
    expect((await admin.get(url)).body).toHaveLength(1);
    expect((await admin.put(url, { franjas: [] })).body).toEqual([]);
  });

  it('rechaza horas inválidas, franjas invertidas y superposiciones del mismo día', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    const url = `/api/v1/profesionales/${body.id}/disponibilidad`;
    expect((await admin.put(url, { franjas: [franja(1, '25:00', '26:00')] })).status).toBe(400);
    expect((await admin.put(url, { franjas: [franja(8, '09:00', '10:00')] })).status).toBe(400);
    expect((await admin.put(url, { franjas: [franja(1, '12:00', '09:00')] })).status).toBe(400);
    const solapa = await admin.put(url, {
      franjas: [franja(1, '09:00', '12:00'), franja(1, '11:00', '14:00')],
    });
    expect(solapa.status).toBe(400);
    // Mismo horario en días distintos o franjas contiguas sí se admiten.
    expect(
      (
        await admin.put(url, {
          franjas: [
            franja(1, '09:00', '12:00'),
            franja(2, '09:00', '12:00'),
            franja(1, '12:00', '14:00'),
          ],
        })
      ).status,
    ).toBe(200);
  });

  it('la base también impide la superposición (por si se salta la validación)', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    await ctx.db
      .insertInto('disponibilidad')
      .values({ profesional_id: body.id, dia_semana: 1, minuto_desde: 540, minuto_hasta: 720 })
      .execute();
    const error = await ctx.db
      .insertInto('disponibilidad')
      .values({ profesional_id: body.id, dia_semana: 1, minuto_desde: 600, minuto_hasta: 780 })
      .execute()
      .catch((e: unknown) => e);
    expect((error as { code?: string }).code).toBe('23P01');
  });

  it('la disponibilidad es visible con permiso básico (la agenda la necesita)', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    await admin.put(`/api/v1/profesionales/${body.id}/disponibilidad`, {
      franjas: [franja(1, '09:00', '12:00')],
    });
    const recep = await entrarComo(ctx, 'ADMINISTRATIVO');
    expect((await recep.get(`/api/v1/profesionales/${body.id}/disponibilidad`)).body).toHaveLength(
      1,
    );
  });
});

describe('RF-12 · licencias y excepciones', () => {
  it('registra, lista y anula licencias sin borrarlas', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    const url = `/api/v1/profesionales/${body.id}/licencias`;
    const a = await admin.post(url, {
      tipo: 'VACACIONES',
      desde: '2026-01-05',
      hasta: '2026-01-19',
      motivo: 'Verano',
    });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({
      tipo: 'VACACIONES',
      desde: '2026-01-05',
      hasta: '2026-01-19',
      anulada: false,
    });
    await admin.post(url, { tipo: 'EXCEPCION', desde: '2026-02-02', hasta: '2026-02-02' });
    expect((await admin.get(url)).body).toHaveLength(2);

    expect((await admin.post(`${url}/${a.body.id}/anular`)).status).toBe(204);
    expect((await admin.get(url)).body).toHaveLength(1);
    const todas = (await admin.get(`${url}?anuladas=1`)).body;
    expect(todas).toHaveLength(2);
    expect(todas.find((l: { id: string }) => l.id === a.body.id).anulada).toBe(true);
    expect((await admin.post(`${url}/${a.body.id}/anular`)).status).toBe(404);
    expect(await ctx.db.selectFrom('licencia').select('id').execute()).toHaveLength(2);
  });

  it('valida fechas y tipo', async () => {
    const { body } = await admin.post('/api/v1/profesionales', alta());
    const url = `/api/v1/profesionales/${body.id}/licencias`;
    expect(
      (await admin.post(url, { tipo: 'VACACIONES', desde: '2026-01-10', hasta: '2026-01-01' }))
        .status,
    ).toBe(400);
    expect(
      (await admin.post(url, { tipo: 'FERIADO', desde: '2026-01-01', hasta: '2026-01-02' })).status,
    ).toBe(400);
    expect(
      (await admin.post(url, { tipo: 'LICENCIA', desde: 'mañana', hasta: '2026-01-02' })).status,
    ).toBe(400);
    expect(
      (
        await admin.post(`/api/v1/profesionales/22222222-2222-4222-8222-222222222222/licencias`, {
          tipo: 'LICENCIA',
          desde: '2026-01-01',
          hasta: '2026-01-02',
        })
      ).status,
    ).toBe(404);
  });
});

describe('especialidades', () => {
  it('no admite nombres repetidos y se pueden desactivar', async () => {
    await especialidad('Terapia ocupacional');
    const rep = await admin.post('/api/v1/profesionales/especialidades', {
      nombre: 'terapia OCUPACIONAL',
    });
    expect(rep.status).toBe(409);
    const id = await especialidad('Psiquiatría');
    await admin.patch(`/api/v1/profesionales/especialidades/${id}`, { activo: false });
    expect((await admin.get('/api/v1/profesionales/especialidades')).body).toHaveLength(1);
    expect((await admin.get('/api/v1/profesionales/especialidades?todas=1')).body).toHaveLength(2);
  });
});
