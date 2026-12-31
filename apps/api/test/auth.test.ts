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
afterAll(() => ctx.cerrar());
beforeEach(() => limpiarUsuarios(ctx.db));

const login = (correo: string, password: string) =>
  request(ctx.app).post('/api/v1/auth/login').send({ correo, password });

describe('RF-01 · iniciar y cerrar sesión', () => {
  it('inicia sesión con usuario y contraseña y devuelve sus portales', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'coord@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL_LIDER' }],
    });
    const res = await login('coord@ciep.example', PASSWORD_DE_PRUEBA);
    expect(res.status).toBe(200);
    expect(res.body.usuario.correo).toBe('coord@ciep.example');
    expect(res.body.csrfToken).toBeTruthy();
    expect(res.body.portales).toHaveLength(1);
    expect(res.headers['set-cookie']?.[0]).toMatch(/ciep_sid=.*HttpOnly.*SameSite=Lax/i);
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
  });

  it('normaliza el correo (mayúsculas y espacios)', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'mayus@ciep.example' });
    const res = await login('  MAYUS@ciep.example ', PASSWORD_DE_PRUEBA);
    expect(res.status).toBe(200);
  });

  it('rechaza contraseña incorrecta, correo inexistente y cuenta inactiva con el mismo mensaje', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'ok@ciep.example' });
    await crearUsuarioDePrueba(ctx.db, { correo: 'baja@ciep.example', estado: 'INACTIVO' });
    const respuestas = await Promise.all([
      login('ok@ciep.example', 'Clave-Equivocada-1'),
      login('nadie@ciep.example', 'Clave-Equivocada-1'),
      login('baja@ciep.example', PASSWORD_DE_PRUEBA),
    ]);
    for (const r of respuestas) {
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('CREDENCIALES_INVALIDAS');
    }
    expect(new Set(respuestas.map((r) => r.body.error.message)).size).toBe(1);
  });

  it('un usuario pendiente (sin contraseña) no puede iniciar sesión', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'pendiente@ciep.example', password: null });
    expect((await login('pendiente@ciep.example', PASSWORD_DE_PRUEBA)).status).toBe(401);
  });

  it('valida el formato de la petición', async () => {
    const res = await request(ctx.app).post('/api/v1/auth/login').send({ correo: 'no-es-correo' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDACION');
    expect(res.body.error.campos.correo).toBeTruthy();
  });

  it('cierra la sesión: la cookie deja de servir', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'sal@ciep.example' });
    const cliente = await entrar(ctx.app, 'sal@ciep.example');
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(200);
    expect((await cliente.post('/api/v1/auth/logout')).status).toBe(204);
    const despues = await cliente.get('/api/v1/auth/me');
    expect(despues.status).toBe(401);
  });

  it('guarda las contraseñas con argon2id (RNF-01)', async () => {
    const u = await crearUsuarioDePrueba(ctx.db, { correo: 'hash@ciep.example' });
    const fila = await ctx.db
      .selectFrom('usuario')
      .select('password_hash')
      .where('id', '=', u.id)
      .executeTakeFirstOrThrow();
    expect(fila.password_hash).toMatch(/^\$argon2id\$/);
  });
});

describe('RF-02 · bloqueo tras intentos fallidos', () => {
  it('bloquea la cuenta al llegar al máximo, incluso con la contraseña correcta', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'bloq@ciep.example' });
    for (let i = 0; i < ctx.config.login.maxIntentos; i++) {
      expect((await login('bloq@ciep.example', 'Clave-Equivocada-1')).status).toBe(401);
    }
    const conClaveCorrecta = await login('bloq@ciep.example', PASSWORD_DE_PRUEBA);
    expect(conClaveCorrecta.status).toBe(401);
    const fila = await ctx.db
      .selectFrom('usuario')
      .select(['bloqueado_hasta', 'intentos_fallidos'])
      .where('correo', '=', 'bloq@ciep.example')
      .executeTakeFirstOrThrow();
    expect(fila.bloqueado_hasta).not.toBeNull();
    expect(fila.intentos_fallidos).toBe(ctx.config.login.maxIntentos);
  });

  it('no bloquea si hay menos intentos fallidos que el máximo y el acierto reinicia el contador', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'casi@ciep.example' });
    for (let i = 0; i < ctx.config.login.maxIntentos - 1; i++) {
      await login('casi@ciep.example', 'Clave-Equivocada-1');
    }
    expect((await login('casi@ciep.example', PASSWORD_DE_PRUEBA)).status).toBe(200);
    const fila = await ctx.db
      .selectFrom('usuario')
      .select('intentos_fallidos')
      .where('correo', '=', 'casi@ciep.example')
      .executeTakeFirstOrThrow();
    expect(fila.intentos_fallidos).toBe(0);
  });

  it('el bloqueo es temporal: al vencer vuelve a permitir el ingreso', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'temp@ciep.example' });
    for (let i = 0; i < ctx.config.login.maxIntentos; i++)
      await login('temp@ciep.example', 'Clave-Equivocada-1');
    await sql`UPDATE usuario SET bloqueado_hasta = now() - interval '1 minute' WHERE correo = 'temp@ciep.example'`.execute(
      ctx.db,
    );
    expect((await login('temp@ciep.example', PASSWORD_DE_PRUEBA)).status).toBe(200);
  });

  it('tras un bloqueo vencido otorga todos los intentos de nuevo', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'nuevo@ciep.example' });
    for (let i = 0; i < ctx.config.login.maxIntentos; i++)
      await login('nuevo@ciep.example', 'Clave-Equivocada-1');
    await sql`UPDATE usuario SET bloqueado_hasta = now() - interval '1 minute' WHERE correo = 'nuevo@ciep.example'`.execute(
      ctx.db,
    );
    await login('nuevo@ciep.example', 'Clave-Equivocada-1'); // 1 intento fallido, no se vuelve a bloquear
    expect((await login('nuevo@ciep.example', PASSWORD_DE_PRUEBA)).status).toBe(200);
  });
});

describe('RF-03 · RF-04 · RN-21 · portales del usuario', () => {
  it('cada usuario recibe solo los portales en los que tiene rol', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'ambos@ciep.example',
      accesos: [
        { portal: 'CENTRO', rol: 'PROFESIONAL_LIDER' },
        { portal: 'DAI', rol: 'PROFESIONAL_LIDER' },
      ],
    });
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'soloc@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const ambos = await login('ambos@ciep.example', PASSWORD_DE_PRUEBA);
    const soloC = await login('soloc@ciep.example', PASSWORD_DE_PRUEBA);
    expect(ambos.body.portales.map((p: { codigo: string }) => p.codigo)).toEqual(['CENTRO', 'DAI']);
    expect(soloC.body.portales.map((p: { codigo: string }) => p.codigo)).toEqual(['CENTRO']);
  });

  it('el portal DAI está disponible desde la Fase 2 (D1)', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dai@ciep.example',
      accesos: [{ portal: 'DAI', rol: 'PROFESIONAL_DAI' }],
    });
    const res = await login('dai@ciep.example', PASSWORD_DE_PRUEBA);
    expect(res.body.portales[0]).toMatchObject({ codigo: 'DAI', disponible: true });
  });

  it('RN-21: sin rol en un portal no se puede ingresar a él', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'sinrol@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    await crearUsuarioDePrueba(ctx.db, { correo: 'ningun@ciep.example' });
    const conRol = await entrar(ctx.app, 'sinrol@ciep.example');
    const sinNada = await entrar(ctx.app, 'ningun@ciep.example');
    expect((await conRol.get('/api/v1/portales/CENTRO/acceso')).status).toBe(204);
    const dai = await conRol.get('/api/v1/portales/DAI/acceso');
    expect(dai.status).toBe(403);
    expect(dai.body.error.code).toBe('PORTAL_NO_HABILITADO');
    expect((await sinNada.get('/api/v1/portales/CENTRO/acceso')).status).toBe(403);
    expect((await sinNada.get('/api/v1/auth/me')).body.portales).toEqual([]);
  });

  it('RF-04: un portal habilitado pero no disponible responde PORTAL_NO_DISPONIBLE', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dai2@ciep.example',
      accesos: [{ portal: 'DAI', rol: 'PROFESIONAL_LIDER' }],
    });
    const cliente = await entrar(ctx.app, 'dai2@ciep.example');
    expect((await cliente.get('/api/v1/portales/DAI/acceso')).status).toBe(204);
    // Un portal marcado "Próximamente" (A9: los futuros ADMIN o FAMILIAS) sigue sin dejar entrar.
    await ctx.db
      .updateTable('portal')
      .set({ disponible: false })
      .where('codigo', '=', 'DAI')
      .execute();
    try {
      const otra = await entrar(ctx.app, 'dai2@ciep.example');
      const res = await otra.get('/api/v1/portales/DAI/acceso');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PORTAL_NO_DISPONIBLE');
    } finally {
      await ctx.db
        .updateTable('portal')
        .set({ disponible: true })
        .where('codigo', '=', 'DAI')
        .execute();
    }
  });

  it('el rol puede ser distinto en cada portal (AD-03)', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'mixto@ciep.example',
      accesos: [
        { portal: 'CENTRO', rol: 'ADMINISTRADOR' },
        { portal: 'DAI', rol: 'PROFESIONAL' },
      ],
    });
    // El Administrador pasa por el segundo factor (A10); `entrar` lo completa.
    const cliente = await entrar(ctx.app, 'mixto@ciep.example');
    const res = await cliente.get('/api/v1/auth/me');
    const roles = Object.fromEntries(
      res.body.portales.map((p: { codigo: string; rol: { codigo: string } }) => [
        p.codigo,
        p.rol.codigo,
      ]),
    );
    expect(roles).toEqual({ CENTRO: 'ADMINISTRADOR', DAI: 'PROFESIONAL' });
  });
});

describe('RF-01 · recuperar la contraseña por correo', () => {
  it('envía un enlace y permite definir una contraseña nueva una sola vez', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'olvido@ciep.example' });
    const pedido = await request(ctx.app)
      .post('/api/v1/auth/recuperar')
      .send({ correo: 'olvido@ciep.example' });
    expect(pedido.status).toBe(204);
    expect(ctx.mailer.enviados.at(-1)?.para).toBe('olvido@ciep.example');
    const token = ctx.mailer.ultimoToken('olvido@ciep.example');

    const nueva = 'Otra-Clave-Ficticia-77';
    const ok = await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token, password: nueva });
    expect(ok.status).toBe(204);
    expect((await login('olvido@ciep.example', PASSWORD_DE_PRUEBA)).status).toBe(401);
    expect((await login('olvido@ciep.example', nueva)).status).toBe(200);

    const reuso = await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token, password: 'Tercera-Clave-Ficticia-1' });
    expect(reuso.status).toBe(400);
    expect(reuso.body.error.code).toBe('TOKEN_INVALIDO');
  });

  it('responde igual si el correo no existe y no envía nada (no revela cuentas)', async () => {
    const antes = ctx.mailer.enviados.length;
    const res = await request(ctx.app)
      .post('/api/v1/auth/recuperar')
      .send({ correo: 'fantasma@ciep.example' });
    expect(res.status).toBe(204);
    expect(ctx.mailer.enviados.length).toBe(antes);
  });

  it('no envía nada a una cuenta inactiva', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'inactiva@ciep.example', estado: 'INACTIVO' });
    const antes = ctx.mailer.enviados.length;
    await request(ctx.app).post('/api/v1/auth/recuperar').send({ correo: 'inactiva@ciep.example' });
    expect(ctx.mailer.enviados.length).toBe(antes);
  });

  it('rechaza un token vencido o inventado', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'vence@ciep.example' });
    await request(ctx.app).post('/api/v1/auth/recuperar').send({ correo: 'vence@ciep.example' });
    const token = ctx.mailer.ultimoToken('vence@ciep.example');
    await sql`UPDATE codigo_recuperacion SET expira_en = now() - interval '1 minute'`.execute(
      ctx.db,
    );
    const vencido = await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token, password: 'Clave-Nueva-Ficticia-1' });
    expect(vencido.status).toBe(400);
    const falso = await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token: 'x'.repeat(43), password: 'Clave-Nueva-Ficticia-1' });
    expect(falso.status).toBe(400);
  });

  it('un token nuevo invalida el anterior', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'doble@ciep.example' });
    await request(ctx.app).post('/api/v1/auth/recuperar').send({ correo: 'doble@ciep.example' });
    const primero = ctx.mailer.ultimoToken('doble@ciep.example');
    await request(ctx.app).post('/api/v1/auth/recuperar').send({ correo: 'doble@ciep.example' });
    const res = await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token: primero, password: 'Clave-Nueva-Ficticia-1' });
    expect(res.status).toBe(400);
  });

  it('exige una contraseña de al menos 12 caracteres', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'corta@ciep.example' });
    await request(ctx.app).post('/api/v1/auth/recuperar').send({ correo: 'corta@ciep.example' });
    const token = ctx.mailer.ultimoToken('corta@ciep.example');
    const res = await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token, password: 'corta' });
    expect(res.status).toBe(400);
    expect(res.body.error.campos.password).toBeTruthy();
  });

  it('al restablecer se cierran las sesiones abiertas y se levanta el bloqueo', async () => {
    await crearUsuarioDePrueba(ctx.db, { correo: 'cierra@ciep.example' });
    const cliente = await entrar(ctx.app, 'cierra@ciep.example');
    for (let i = 0; i < ctx.config.login.maxIntentos; i++)
      await login('cierra@ciep.example', 'Clave-Equivocada-1');
    await request(ctx.app).post('/api/v1/auth/recuperar').send({ correo: 'cierra@ciep.example' });
    const token = ctx.mailer.ultimoToken('cierra@ciep.example');
    await request(ctx.app)
      .post('/api/v1/auth/restablecer')
      .send({ token, password: 'Clave-Nueva-Ficticia-1' });
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(401);
    expect((await login('cierra@ciep.example', 'Clave-Nueva-Ficticia-1')).status).toBe(200);
  });
});
