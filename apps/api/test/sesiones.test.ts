import request from 'supertest';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  limpiarUsuarios,
  PASSWORD_DE_PRUEBA,
  type Contexto,
} from './helpers';

let ctx: Contexto;
beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.db.destroy());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'admin@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
  });
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'prof@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
  });
});

describe('RNF-02 · sesión con expiración y cierre remoto', () => {
  it('vence a los 30 minutos sin actividad', async () => {
    expect(ctx.config.sesion.inactividadMin).toBe(30);
    const cliente = await entrar(ctx.app, 'prof@ciep.example');
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(200);
    await sql`UPDATE sesion SET ultima_actividad_en = now() - interval '31 minutes'`.execute(
      ctx.db,
    );
    const res = await cliente.get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SESION_EXPIRADA');
  });

  it('con actividad dentro de los 30 minutos la sesión sigue viva y se renueva', async () => {
    const cliente = await entrar(ctx.app, 'prof@ciep.example');
    await sql`UPDATE sesion SET ultima_actividad_en = now() - interval '29 minutes'`.execute(
      ctx.db,
    );
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(200);
    const fila = await ctx.db
      .selectFrom('sesion')
      .select(sql<boolean>`ultima_actividad_en > now() - interval '1 minute'`.as('renovada'))
      .executeTakeFirstOrThrow();
    expect(fila.renovada).toBe(true);
  });

  it('vence al llegar al máximo absoluto aunque haya actividad', async () => {
    const cliente = await entrar(ctx.app, 'prof@ciep.example');
    await sql`UPDATE sesion SET expira_absoluta_en = now() - interval '1 minute'`.execute(ctx.db);
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('el usuario ve sus sesiones abiertas y puede cerrar otra (cierre remoto)', async () => {
    const compu = await entrar(ctx.app, 'prof@ciep.example');
    const celu = await entrar(ctx.app, 'prof@ciep.example');
    const lista = await compu.get('/api/v1/sesiones');
    expect(lista.body).toHaveLength(2);
    const otra = lista.body.find((s: { esActual: boolean }) => !s.esActual);
    expect(lista.body.filter((s: { esActual: boolean }) => s.esActual)).toHaveLength(1);
    expect((await compu.delete(`/api/v1/sesiones/${otra.id}`)).status).toBe(204);
    expect((await celu.get('/api/v1/auth/me')).status).toBe(401);
    expect((await compu.get('/api/v1/auth/me')).status).toBe(200);
  });

  it('un usuario común no puede cerrar la sesión de otra persona', async () => {
    const admin = await entrar(ctx.app, 'admin@ciep.example');
    const prof = await entrar(ctx.app, 'prof@ciep.example');
    const sesionAdmin = (await admin.get('/api/v1/sesiones')).body[0];
    const res = await prof.delete(`/api/v1/sesiones/${sesionAdmin.id}`);
    expect(res.status).toBe(403);
    expect((await admin.get('/api/v1/auth/me')).status).toBe(200);
  });

  it('el Administrador cierra todas las sesiones de un usuario', async () => {
    const admin = await entrar(ctx.app, 'admin@ciep.example');
    const a = await entrar(ctx.app, 'prof@ciep.example');
    const b = await entrar(ctx.app, 'prof@ciep.example');
    const res = await admin.post(`/api/v1/usuarios/${a.usuarioId}/cerrar-sesiones`);
    expect(res.status).toBe(200);
    expect(res.body.cerradas).toBe(2);
    expect((await a.get('/api/v1/auth/me')).status).toBe(401);
    expect((await b.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('el Administrador puede revocar una sesión puntual de otro usuario', async () => {
    const admin = await entrar(ctx.app, 'admin@ciep.example');
    const prof = await entrar(ctx.app, 'prof@ciep.example');
    const sesionProf = (await prof.get('/api/v1/sesiones')).body[0];
    expect((await admin.delete(`/api/v1/sesiones/${sesionProf.id}`)).status).toBe(204);
    expect((await prof.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('la sesión de un usuario desactivado deja de servir aunque el token siga vigente', async () => {
    const prof = await entrar(ctx.app, 'prof@ciep.example');
    await sql`UPDATE usuario SET estado = 'INACTIVO' WHERE correo = 'prof@ciep.example'`.execute(
      ctx.db,
    );
    expect((await prof.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('el token de sesión no se guarda en claro', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'prof@ciep.example', password: PASSWORD_DE_PRUEBA });
    const token = /ciep_sid=([^;]+)/.exec(res.headers['set-cookie']![0]!)![1]!;
    const filas = await ctx.db.selectFrom('sesion').select('token_hash').execute();
    expect(filas.some((f) => f.token_hash === token)).toBe(false);
    expect(filas[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('Seguridad HTTP (RNF-03)', () => {
  it('rechaza peticiones que modifican datos sin el token CSRF', async () => {
    const cliente = await entrar(ctx.app, 'admin@ciep.example');
    const res = await cliente.postSinCsrf('/api/v1/auth/logout');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_INVALIDO');
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(200);
  });

  it('rechaza un token CSRF ajeno', async () => {
    const a = await entrar(ctx.app, 'admin@ciep.example');
    const b = await entrar(ctx.app, 'prof@ciep.example');
    const res = await request(ctx.app)
      .post('/api/v1/usuarios')
      .set('Cookie', `ciep_sid=invalida`)
      .set('X-CSRF-Token', b.csrf)
      .send({});
    expect(res.status).toBe(401);
    expect(a.csrf).not.toBe(b.csrf);
  });

  it('rechaza un Origin que no es el del frontend en peticiones que modifican datos', async () => {
    const res = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://sitio-malicioso.example')
      .send({ correo: 'prof@ciep.example', password: PASSWORD_DE_PRUEBA });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGEN_NO_PERMITIDO');
    const permitido = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ correo: 'prof@ciep.example', password: PASSWORD_DE_PRUEBA });
    expect(permitido.status).toBe(200);
  });

  it('manda las cabeceras de seguridad y no revela el framework', async () => {
    const res = await request(ctx.app).get('/api/v1/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeTruthy();
  });

  it('un JSON inválido da 400 y una ruta inexistente 404, sin detalles internos', async () => {
    const malo = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{no es json');
    expect(malo.status).toBe(400);
    expect(malo.body.error.code).toBe('JSON_INVALIDO');
    const nada = await request(ctx.app).get('/ruta/que/no/existe');
    expect(nada.status).toBe(404);
    expect(JSON.stringify(nada.body)).not.toMatch(/stack|at /);
  });
});

describe('A11 · /health', () => {
  it('informa API y base sin datos de las personas', async () => {
    for (const ruta of ['/health', '/api/v1/health']) {
      const res = await request(ctx.app).get(ruta);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ estado: 'ok', base: 'ok' });
    }
  });
});
