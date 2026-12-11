import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearContexto, entrarComo, limpiarUsuarios, type Cliente, type Contexto } from './helpers';

let ctx: Contexto;
let admin: Cliente;
let recep: Cliente;

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
});

const anioHace = (anios: number) => {
  const f = new Date(Date.now() - 86_400_000 * 366 * anios);
  return f.toISOString().slice(0, 10);
};

const alta = (extra: Record<string, unknown> = {}) => ({
  nombre: 'Lucas',
  apellido: 'Ficticio',
  documentoTipo: 'DNI',
  documentoNumero: '50.123.456',
  fechaNacimiento: anioHace(10),
  email: 'familia.f@ciep.example',
  telefono: '351 555 0202',
  domicilio: 'Av. Inventada 100',
  institucionEducativa: 'Escuela Ficticia N° 1',
  observaciones: 'Prefiere turnos por la tarde',
  ...extra,
});

describe('RF-20 · RF-22 · CU-04 · registrar un paciente', () => {
  it('lo crea (Recepción) con los datos de la ficha y el documento normalizado', async () => {
    const res = await recep.post('/api/v1/pacientes', alta());
    expect(res.status).toBe(201);
    expect(res.body.datos).toMatchObject({
      nombre: 'Lucas',
      apellido: 'Ficticio',
      documentoTipo: 'DNI',
      documentoNumero: '50123456',
      email: 'familia.f@ciep.example',
    });
    expect(res.body).toMatchObject({
      institucionEducativa: 'Escuela Ficticia N° 1',
      observaciones: 'Prefiere turnos por la tarde',
      archivado: false,
      vinculos: [],
      coberturas: [],
    });
  });

  it('admite un paciente sin documento (un menor que todavía no lo tiene)', async () => {
    const res = await recep.post(
      '/api/v1/pacientes',
      alta({ documentoTipo: undefined, documentoNumero: undefined }),
    );
    expect(res.status).toBe(201);
    expect(res.body.datos.documentoNumero).toBeNull();
  });

  it('valida los datos y exige tipo y número de documento juntos', async () => {
    const a = await recep.post('/api/v1/pacientes', alta({ nombre: ' ', apellido: '' }));
    expect(a.status).toBe(400);
    expect(Object.keys(a.body.error.campos)).toEqual(
      expect.arrayContaining(['nombre', 'apellido']),
    );
    expect((await recep.post('/api/v1/pacientes', alta({ documentoTipo: undefined }))).status).toBe(
      400,
    );
    expect((await recep.post('/api/v1/pacientes', alta({ documentoNumero: '12' }))).status).toBe(
      400,
    );
    expect(
      (await recep.post('/api/v1/pacientes', alta({ observaciones: 'x'.repeat(1001) }))).status,
    ).toBe(400);
  });

  it('solo crean los roles con permiso (Dirección y Profesional no)', async () => {
    const dir = await entrarComo(ctx, 'DIRECCION');
    const pro = await entrarComo(ctx, 'PROFESIONAL');
    expect((await dir.post('/api/v1/pacientes', alta())).status).toBe(403);
    expect((await pro.post('/api/v1/pacientes', alta())).status).toBe(403);
  });

  it('edita la ficha y audita solo los nombres de los campos', async () => {
    const { body } = await recep.post('/api/v1/pacientes', alta());
    const id = body.datos.id;
    const res = await recep.patch(`/api/v1/pacientes/${id}`, {
      telefono: '351 000 1111',
      observaciones: null,
    });
    expect(res.status).toBe(200);
    expect(res.body.datos.telefono).toBe('351 000 1111');
    expect(res.body.observaciones).toBeNull();
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['detalle', 'paciente_id'])
      .where('accion', '=', 'PACIENTE_EDITADO')
      .where('recurso_id', '=', id)
      .executeTakeFirstOrThrow();
    expect(evento.paciente_id).toBe(id);
    expect(evento.detalle).toEqual({ campos: ['telefono', 'observaciones'] });
    expect((await recep.patch(`/api/v1/pacientes/${id}`, {})).status).toBe(400);
  });
});

describe('RF-28 · duplicados por documento', () => {
  it('avisa con los datos mínimos y deja crear igual si se confirma', async () => {
    const original = await recep.post('/api/v1/pacientes', alta());
    const dup = await recep.post(
      '/api/v1/pacientes',
      alta({ nombre: 'Lucía', documentoNumero: '50123456' }),
    );
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('POSIBLE_DUPLICADO');
    expect(dup.body.error.extra.candidatos).toEqual([
      {
        id: original.body.datos.id,
        nombre: 'Lucas',
        apellido: 'Ficticio',
        documentoTipo: 'DNI',
        documentoNumero: '50123456',
        archivado: false,
      },
    ]);
    // Solo lo mínimo para decidir: ni contacto ni domicilio ni fecha de nacimiento.
    expect(Object.keys(dup.body.error.extra.candidatos[0]).sort()).toEqual([
      'apellido',
      'archivado',
      'documentoNumero',
      'documentoTipo',
      'id',
      'nombre',
    ]);
    expect(await ctx.db.selectFrom('paciente').select('persona_id').execute()).toHaveLength(1);

    const confirmado = await recep.post(
      '/api/v1/pacientes',
      alta({ nombre: 'Lucía', documentoNumero: '50123456', confirmarDuplicado: true }),
    );
    expect(confirmado.status).toBe(201);
    expect(await ctx.db.selectFrom('paciente').select('persona_id').execute()).toHaveLength(2);
  });

  it('detecta el duplicado aunque el documento venga con puntos y aunque el primero esté archivado', async () => {
    const a = await recep.post('/api/v1/pacientes', alta());
    await admin.post(`/api/v1/pacientes/${a.body.datos.id}/archivar`, {});
    const dup = await recep.post('/api/v1/pacientes', alta({ documentoNumero: '50.123.456' }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.extra.candidatos[0].archivado).toBe(true);
  });

  it('un mismo número con otro tipo de documento no es duplicado', async () => {
    await recep.post('/api/v1/pacientes', alta());
    expect(
      (await recep.post('/api/v1/pacientes', alta({ documentoTipo: 'PASAPORTE' }))).status,
    ).toBe(201);
  });

  it('se puede consultar antes de guardar', async () => {
    await recep.post('/api/v1/pacientes', alta());
    const res = await recep.get(
      '/api/v1/pacientes/duplicados?documentoTipo=DNI&documentoNumero=50.123.456',
    );
    expect(res.body).toHaveLength(1);
    expect(
      (await recep.get('/api/v1/pacientes/duplicados?documentoTipo=DNI&documentoNumero=99999999'))
        .body,
    ).toEqual([]);
    expect(
      (await recep.get('/api/v1/pacientes/duplicados?documentoTipo=XX&documentoNumero=1234'))
        .status,
    ).toBe(400);
  });
});

describe('RNF-04 · listados con el mínimo dato', () => {
  it('el listado muestra solo nombre y documento, nunca contacto, observaciones ni nacimiento', async () => {
    await recep.post('/api/v1/pacientes', alta());
    const res = await recep.get('/api/v1/pacientes');
    expect(res.body.total).toBe(1);
    expect(Object.keys(res.body.items[0]).sort()).toEqual([
      'apellido',
      'archivado',
      'documentoNumero',
      'documentoTipo',
      'id',
      'nombre',
    ]);
    const texto = JSON.stringify(res.body);
    for (const privado of [
      'familia.f@',
      '351 555',
      'Av. Inventada',
      'Prefiere turnos',
      'Escuela Ficticia',
    ]) {
      expect(texto).not.toContain(privado);
    }
  });

  it('busca por apellido, nombre completo y documento (con o sin puntos) y pagina', async () => {
    await recep.post(
      '/api/v1/pacientes',
      alta({ nombre: 'Ana', apellido: 'Zorro', documentoNumero: '41222333' }),
    );
    await recep.post(
      '/api/v1/pacientes',
      alta({ nombre: 'Beto', apellido: 'Yupanqui', documentoNumero: '42333444' }),
    );
    await recep.post(
      '/api/v1/pacientes',
      alta({ nombre: 'Cora', apellido: 'Xalap', documentoNumero: '43444555' }),
    );
    const total = async (q: string) =>
      (await recep.get(`/api/v1/pacientes?q=${encodeURIComponent(q)}`)).body.total;
    expect(await total('zor')).toBe(1);
    expect(await total('Beto Yupanqui')).toBe(1);
    expect(await total('Yupanqui Beto')).toBe(1);
    expect(await total('42.333.444')).toBe(1);
    expect(await total('4344')).toBe(1);
    expect(await total('inexistente')).toBe(0);
    const p2 = await recep.get('/api/v1/pacientes?porPagina=2&pagina=2');
    expect(p2.body.items.map((i: { apellido: string }) => i.apellido)).toEqual(['Zorro']);
    // Un % o un _ en la búsqueda no funciona como comodín.
    expect(await total('%')).toBe(0);
  });
});

describe('RF-29 · RN-18 · archivar sin borrar', () => {
  it('archiva (con permiso), conserva todo y se ve solo en el listado de archivados', async () => {
    const { body } = await recep.post('/api/v1/pacientes', alta());
    const id = body.datos.id;
    // D-045: todos los roles archivan; el Profesional sin asignación no ve al paciente.
    const prof = await entrarComo(ctx, 'PROFESIONAL');
    expect((await prof.post(`/api/v1/pacientes/${id}/archivar`, {})).status).toBe(404);

    const res = await admin.post(`/api/v1/pacientes/${id}/archivar`, {
      motivo: 'Se mudó de ciudad',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ archivado: true, motivoArchivo: 'Se mudó de ciudad' });
    expect((await recep.get('/api/v1/pacientes')).body.total).toBe(0);
    expect((await recep.get('/api/v1/pacientes?archivados=1')).body.total).toBe(1);
    expect((await recep.get(`/api/v1/pacientes/${id}`)).body.datos.nombre).toBe('Lucas');
    expect(await ctx.db.selectFrom('paciente').select('persona_id').execute()).toHaveLength(1);

    expect((await admin.post(`/api/v1/pacientes/${id}/archivar`, {})).status).toBe(409);
    const reactivado = await admin.post(`/api/v1/pacientes/${id}/reactivar`);
    expect(reactivado.body.archivado).toBe(false);
    expect((await admin.post(`/api/v1/pacientes/${id}/reactivar`)).status).toBe(409);
    expect((await recep.get('/api/v1/pacientes')).body.total).toBe(1);
  });

  it('un paciente archivado no se modifica hasta reactivarlo', async () => {
    const { body } = await recep.post('/api/v1/pacientes', alta());
    const id = body.datos.id;
    await admin.post(`/api/v1/pacientes/${id}/archivar`, {});
    for (const [metodo, ruta, cuerpo] of [
      ['patch', `/api/v1/pacientes/${id}`, { telefono: '1' }],
      [
        'post',
        `/api/v1/pacientes/${id}/vinculos`,
        { persona: { nombre: 'A', apellido: 'B' }, tipoVinculo: 'MADRE' },
      ],
      [
        'post',
        `/api/v1/pacientes/${id}/coberturas`,
        { financiadorId: '33333333-3333-4333-8333-333333333333', vigenteDesde: '2026-01-01' },
      ],
    ] as const) {
      const res = await recep[metodo](ruta, cuerpo);
      expect(res.status, ruta).toBe(409);
      expect(res.body.error.code).toBe('PACIENTE_ARCHIVADO');
    }
  });

  it('la auditoría registra el archivo y la reactivación con el paciente', async () => {
    const { body } = await recep.post('/api/v1/pacientes', alta());
    const id = body.datos.id;
    await admin.post(`/api/v1/pacientes/${id}/archivar`, { motivo: 'Dato sensible del motivo' });
    await admin.post(`/api/v1/pacientes/${id}/reactivar`);
    const eventos = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['accion', 'detalle'])
      .where('paciente_id', '=', id)
      .orderBy('id')
      .execute();
    expect(eventos.map((e) => e.accion)).toEqual([
      'PACIENTE_CREADO',
      'PACIENTE_ARCHIVADO',
      'PACIENTE_REACTIVADO',
    ]);
    expect(JSON.stringify(eventos)).not.toContain('Dato sensible');
  });
});

describe('RNF-05 · abrir una ficha queda registrado', () => {
  it('registra la consulta de la ficha con usuario, paciente e IP, y es filtrable por paciente (RF-08)', async () => {
    const { body } = await recep.post('/api/v1/pacientes', alta());
    const id = body.datos.id;
    await recep.get(`/api/v1/pacientes/${id}`);
    await recep.get(`/api/v1/pacientes/${id}`);
    await recep.get('/api/v1/pacientes'); // el listado no se registra
    const res = await admin.get(
      `/api/v1/auditoria?pacienteId=${id}&accion=PACIENTE_FICHA_CONSULTADA`,
    );
    expect(res.body.total).toBe(2);
    expect(res.body.items[0]).toMatchObject({
      usuario: { id: recep.usuarioId },
      pacienteId: id,
      portal: 'CENTRO',
    });
    expect(res.body.items[0].ip).not.toBeNull();
  });

  it('un paciente inexistente da 404 y no deja evento', async () => {
    const antes = await ctx.db
      .selectFrom('evento_auditoria')
      .select('id')
      .where('accion', '=', 'PACIENTE_FICHA_CONSULTADA')
      .execute();
    expect((await recep.get('/api/v1/pacientes/44444444-4444-4444-8444-444444444444')).status).toBe(
      404,
    );
    expect((await recep.get('/api/v1/pacientes/no-es-un-id')).status).toBe(400);
    const despues = await ctx.db
      .selectFrom('evento_auditoria')
      .select('id')
      .where('accion', '=', 'PACIENTE_FICHA_CONSULTADA')
      .execute();
    expect(despues).toHaveLength(antes.length);
  });
});

describe('RN-15 · alcance "propio" (falla cerrado hasta que existan las asignaciones)', () => {
  it('un Profesional con "ver propio" no ve ningún paciente: el caseload llega con la Etapa 4', async () => {
    const { body } = await recep.post('/api/v1/pacientes', alta());
    const pro = await entrarComo(ctx, 'PROFESIONAL');
    const lista = await pro.get('/api/v1/pacientes');
    expect(lista.status).toBe(200);
    expect(lista.body).toMatchObject({ items: [], total: 0 });
    const ficha = await pro.get(`/api/v1/pacientes/${body.datos.id}`);
    expect(ficha.status).toBe(404); // no se confirma ni que exista
    expect((await pro.patch(`/api/v1/pacientes/${body.datos.id}`, { telefono: '1' })).status).toBe(
      403,
    );
  });

  it('Dirección y Administrador ven todos; el Profesional Líder, solo los de su equipo (D-045)', async () => {
    await recep.post('/api/v1/pacientes', alta());
    const direccion = await entrarComo(ctx, 'DIRECCION');
    expect((await direccion.get('/api/v1/pacientes')).body.total).toBe(1);
    const lider = await entrarComo(ctx, 'PROFESIONAL_LIDER');
    expect((await lider.get('/api/v1/pacientes')).body.total).toBe(0);
    expect((await admin.get('/api/v1/pacientes')).body.total).toBe(1);
  });

  it('sin sesión no se accede', async () => {
    const { default: request } = await import('supertest');
    expect((await request(ctx.app).get('/api/v1/pacientes')).status).toBe(401);
  });
});

describe('RN-11 · el servidor informa si es menor y si tiene responsable legal vigente', () => {
  it('calcula la mayoría de edad con la fecha de hoy y sin fecha devuelve null', async () => {
    const menor = await recep.post(
      '/api/v1/pacientes',
      alta({ fechaNacimiento: anioHace(10), documentoNumero: '51111111' }),
    );
    const adulto = await recep.post(
      '/api/v1/pacientes',
      alta({ fechaNacimiento: anioHace(30), documentoNumero: '52222222' }),
    );
    const sinFecha = await recep.post(
      '/api/v1/pacientes',
      alta({ fechaNacimiento: undefined, documentoNumero: '53333333' }),
    );
    expect(menor.body.esMenor).toBe(true);
    expect(adulto.body.esMenor).toBe(false);
    expect(sinFecha.body.esMenor).toBeNull();
  });

  it('el día en que cumple 18 deja de ser menor', async () => {
    const hoy = new Date();
    const cumple18 = new Date(
      Date.UTC(hoy.getUTCFullYear() - 18, hoy.getUTCMonth(), hoy.getUTCDate() - 1),
    )
      .toISOString()
      .slice(0, 10);
    const casi18 = new Date(
      Date.UTC(hoy.getUTCFullYear() - 18, hoy.getUTCMonth(), hoy.getUTCDate() + 2),
    )
      .toISOString()
      .slice(0, 10);
    expect(
      (
        await recep.post(
          '/api/v1/pacientes',
          alta({ fechaNacimiento: cumple18, documentoNumero: '54444444' }),
        )
      ).body.esMenor,
    ).toBe(false);
    expect(
      (
        await recep.post(
          '/api/v1/pacientes',
          alta({ fechaNacimiento: casi18, documentoNumero: '55555555' }),
        )
      ).body.esMenor,
    ).toBe(true);
  });
});
