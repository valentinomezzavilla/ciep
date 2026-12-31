import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  limpiarUsuarios,
  PASSWORD_DE_PRUEBA,
  type Cliente,
  type Contexto,
} from './helpers';

let ctx: Contexto;
let admin: Cliente;
let rolIds: Record<string, string>;

beforeAll(async () => {
  ctx = crearContexto();
  const roles = await ctx.db.selectFrom('rol').select(['id', 'codigo']).execute();
  rolIds = Object.fromEntries(roles.map((r) => [r.codigo, r.id]));
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  ctx.mailer.enviados = [];
  ctx.mailer.fallar = false;
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'admin@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
  });
  admin = await entrar(ctx.app, 'admin@ciep.example');
});

const nuevoUsuario = (sobrescribir: Record<string, unknown> = {}) => ({
  correo: 'nuevo@ciep.example',
  nombre: 'Nora',
  apellido: 'Ficticia',
  accesos: [{ portal: 'CENTRO', rolId: rolIds.PROFESIONAL }],
  ...sobrescribir,
});

describe('RF-05 · crear, editar y desactivar usuarios', () => {
  it('crea un usuario con acceso y rol por portal y le envía la invitación', async () => {
    const res = await admin.post(
      '/api/v1/usuarios',
      nuevoUsuario({
        accesos: [
          { portal: 'CENTRO', rolId: rolIds.PROFESIONAL },
          { portal: 'DAI', rolId: rolIds.PROFESIONAL_LIDER },
        ],
      }),
    );
    expect(res.status).toBe(201);
    expect(res.body.invitacionEnviada).toBe(true);
    expect(res.body.usuario).toMatchObject({ correo: 'nuevo@ciep.example', estado: 'PENDIENTE' });
    expect(res.body.usuario.accesos).toEqual([
      expect.objectContaining({ portal: 'CENTRO', rol: 'Profesional' }),
      expect.objectContaining({ portal: 'DAI', rol: 'Profesional Líder' }),
    ]);
    expect(ctx.mailer.enviados.at(-1)?.para).toBe('nuevo@ciep.example');
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash|token/i);
  });

  it('el usuario nuevo define su contraseña desde la invitación y queda activo', async () => {
    await admin.post('/api/v1/usuarios', nuevoUsuario());
    const token = ctx.mailer.ultimoToken('nuevo@ciep.example');
    const clave = 'Mi-Primera-Clave-Ficticia-1';
    expect(
      (await request(ctx.app).post('/api/v1/auth/restablecer').send({ token, password: clave }))
        .status,
    ).toBe(204);
    const sesion = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'nuevo@ciep.example', password: clave });
    expect(sesion.status).toBe(200);
    expect(sesion.body.portales.map((p: { codigo: string }) => p.codigo)).toEqual(['CENTRO']);
  });

  it('crea el usuario aunque falle el correo y avisa que la invitación no salió', async () => {
    ctx.mailer.fallar = true;
    const res = await admin.post('/api/v1/usuarios', nuevoUsuario());
    expect(res.status).toBe(201);
    expect(res.body.invitacionEnviada).toBe(false);
    ctx.mailer.fallar = false;
    const reenvio = await admin.post(`/api/v1/usuarios/${res.body.usuario.id}/reenviar-invitacion`);
    expect(reenvio.body.invitacionEnviada).toBe(true);
  });

  it('rechaza un correo duplicado (sin distinguir mayúsculas)', async () => {
    await admin.post('/api/v1/usuarios', nuevoUsuario());
    const res = await admin.post(
      '/api/v1/usuarios',
      nuevoUsuario({ correo: 'NUEVO@ciep.example' }),
    );
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CORREO_DUPLICADO');
  });

  it('rechaza portales o roles inexistentes y dos roles en el mismo portal', async () => {
    const portalFalso = await admin.post(
      '/api/v1/usuarios',
      nuevoUsuario({ accesos: [{ portal: 'NADA', rolId: rolIds.PROFESIONAL }] }),
    );
    expect(portalFalso.status).toBe(400);
    const rolFalso = await admin.post(
      '/api/v1/usuarios',
      nuevoUsuario({ accesos: [{ portal: 'CENTRO', rolId: crypto.randomUUID() }] }),
    );
    expect(rolFalso.status).toBe(400);
    const repetido = await admin.post(
      '/api/v1/usuarios',
      nuevoUsuario({
        accesos: [
          { portal: 'CENTRO', rolId: rolIds.PROFESIONAL },
          { portal: 'CENTRO', rolId: rolIds.PROFESIONAL_LIDER },
        ],
      }),
    );
    expect(repetido.status).toBe(400);
  });

  it('lista con búsqueda, filtro por estado y paginación', async () => {
    for (const [i, nombre] of ['Ana', 'Beto', 'Carla'].entries()) {
      await admin.post(
        '/api/v1/usuarios',
        nuevoUsuario({ correo: `u${i}@ciep.example`, nombre, apellido: 'Lista' }),
      );
    }
    const todos = await admin.get('/api/v1/usuarios?porPagina=2&pagina=1');
    expect(todos.status).toBe(200);
    expect(todos.body).toMatchObject({ total: 4, pagina: 1, porPagina: 2 });
    expect(todos.body.items).toHaveLength(2);
    const busqueda = await admin.get('/api/v1/usuarios?q=carl');
    expect(busqueda.body.items.map((u: { nombre: string }) => u.nombre)).toEqual(['Carla']);
    const pendientes = await admin.get('/api/v1/usuarios?estado=PENDIENTE');
    expect(pendientes.body.total).toBe(3);
    const comodin = await admin.get('/api/v1/usuarios?q=%25');
    expect(comodin.body.total).toBe(0);
  });

  it('edita nombre y correo', async () => {
    const creado = await admin.post('/api/v1/usuarios', nuevoUsuario());
    const res = await admin.patch(`/api/v1/usuarios/${creado.body.usuario.id}`, {
      nombre: 'Norma',
      correo: 'norma@ciep.example',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nombre: 'Norma', correo: 'norma@ciep.example' });
    expect((await admin.patch(`/api/v1/usuarios/${creado.body.usuario.id}`, {})).status).toBe(400);
  });

  it('reemplaza los accesos por portal', async () => {
    const creado = await admin.post('/api/v1/usuarios', nuevoUsuario());
    const id = creado.body.usuario.id;
    const res = await admin.put(`/api/v1/usuarios/${id}/accesos`, {
      accesos: [{ portal: 'DAI', rolId: rolIds.PROFESIONAL }],
    });
    expect(res.status).toBe(200);
    expect(res.body.accesos).toEqual([expect.objectContaining({ portal: 'DAI' })]);
    const vacio = await admin.put(`/api/v1/usuarios/${id}/accesos`, { accesos: [] });
    expect(vacio.body.accesos).toEqual([]);
  });

  it('desactivar es una baja lógica: corta sesiones, impide el ingreso y se puede revertir', async () => {
    const otro = await crearUsuarioDePrueba(ctx.db, {
      correo: 'otro@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const sesionOtro = await entrar(ctx.app, 'otro@ciep.example');
    expect((await sesionOtro.get('/api/v1/auth/me')).status).toBe(200);

    const baja = await admin.post(`/api/v1/usuarios/${otro.id}/desactivar`);
    expect(baja.status).toBe(200);
    expect(baja.body.estado).toBe('INACTIVO');
    expect((await sesionOtro.get('/api/v1/auth/me')).status).toBe(401);
    const login = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'otro@ciep.example', password: PASSWORD_DE_PRUEBA });
    expect(login.status).toBe(401);
    // nada se borra
    const fila = await ctx.db
      .selectFrom('usuario')
      .select('id')
      .where('id', '=', otro.id)
      .executeTakeFirst();
    expect(fila).toBeTruthy();

    const alta = await admin.post(`/api/v1/usuarios/${otro.id}/activar`);
    expect(alta.body.estado).toBe('ACTIVO');
    expect(
      (
        await request(ctx.app)
          .post('/api/v1/auth/login')
          .send({ correo: 'otro@ciep.example', password: PASSWORD_DE_PRUEBA })
      ).status,
    ).toBe(200);
  });

  it('no permite desactivarse a uno mismo', async () => {
    const autoBaja = await admin.post(`/api/v1/usuarios/${admin.usuarioId}/desactivar`);
    expect(autoBaja.status).toBe(400);
    expect(autoBaja.body.error.code).toBe('NO_AUTOCAMBIO');
  });

  it('permite cambiarse los accesos, sin quedarse sin la gestión de usuarios (D-064)', async () => {
    const ruta = `/api/v1/usuarios/${admin.usuarioId}/accesos`;
    const centro = { portal: 'CENTRO', rolId: rolIds.ADMINISTRADOR };
    const suma = await admin.put(ruta, {
      accesos: [centro, { portal: 'DAI', rolId: rolIds.ADMINISTRADOR }],
    });
    expect(suma.status).toBe(200);
    expect(suma.body.accesos).toHaveLength(2);
    for (const accesos of [
      [],
      [{ portal: 'DAI', rolId: rolIds.ADMINISTRADOR }],
      [{ portal: 'CENTRO', rolId: rolIds.PROFESIONAL }],
    ]) {
      const res = await admin.put(ruta, { accesos });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('NO_AUTOCAMBIO');
    }
    // Lo rechazado no cambió nada.
    expect((await admin.get(`/api/v1/usuarios/${admin.usuarioId}`)).body.accesos).toHaveLength(2);
  });

  it('devuelve 404 para un usuario inexistente y 400 para un id mal formado', async () => {
    expect((await admin.get(`/api/v1/usuarios/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await admin.get('/api/v1/usuarios/no-es-uuid')).status).toBe(400);
  });
});

describe('RF-05 · permisos sobre usuarios (matriz sección 11)', () => {
  it('Administrador: ver, crear, editar y archivar', async () => {
    expect((await admin.get('/api/v1/usuarios')).status).toBe(200);
    expect((await admin.post('/api/v1/usuarios', nuevoUsuario())).status).toBe(201);
  });

  it('Dirección: ver, crear, editar y desactivar (D-061)', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    const dir = await entrar(ctx.app, 'dir@ciep.example');
    expect((await dir.get('/api/v1/usuarios')).status).toBe(200);
    expect((await dir.post('/api/v1/usuarios', nuevoUsuario())).status).toBe(201);
    expect((await dir.patch(`/api/v1/usuarios/${admin.usuarioId}`, { nombre: 'X' })).status).toBe(
      200,
    );
  });

  it.each(['PROFESIONAL_LIDER', 'ADMINISTRATIVO', 'PROFESIONAL'])(
    '%s: sin acceso a usuarios',
    async (rol) => {
      const correo = `${rol.toLowerCase()}@ciep.example`;
      await crearUsuarioDePrueba(ctx.db, { correo, accesos: [{ portal: 'CENTRO', rol }] });
      const cliente = await entrar(ctx.app, correo);
      for (const res of [
        await cliente.get('/api/v1/usuarios'),
        await cliente.get(`/api/v1/usuarios/${admin.usuarioId}`),
        await cliente.post('/api/v1/usuarios', nuevoUsuario()),
        await cliente.get('/api/v1/roles'),
        await cliente.get('/api/v1/portales'),
      ]) {
        expect(res.status).toBe(403);
      }
    },
  );

  it('un Administrador solo en DAI no gestiona usuarios (se gestionan desde el portal CENTRO)', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'soloDai@ciep.example',
      accesos: [{ portal: 'DAI', rol: 'ADMINISTRADOR' }],
    });
    const cliente = await entrar(ctx.app, 'soloDai@ciep.example');
    expect((await cliente.get('/api/v1/usuarios')).status).toBe(403);
  });

  it('exige sesión', async () => {
    expect((await request(ctx.app).get('/api/v1/usuarios')).status).toBe(401);
  });

  it('expone los catálogos de portales y roles para asignar accesos', async () => {
    const portales = await admin.get('/api/v1/portales');
    expect(portales.body.map((p: { codigo: string }) => p.codigo)).toEqual(['CENTRO', 'DAI']);
    const roles = await admin.get('/api/v1/roles');
    expect(roles.body).toHaveLength(6);
  });
});
