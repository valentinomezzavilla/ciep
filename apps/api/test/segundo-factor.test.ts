import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  codigoTotpDePrueba,
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  entrarSinSegundoFactor,
  fotoDeRolesDeSistema,
  limpiarUsuarios,
  PASSWORD_DE_PRUEBA,
  relojDePrueba,
  restaurarRolesDeSistema,
  SECRETO_TOTP_DE_PRUEBA,
  type Contexto,
} from './helpers';

let ctx: Contexto;
beforeAll(() => {
  ctx = crearContexto();
});
// D-053 y D-059: Administrador y Dirección ya no lo exigen por defecto, pero se les puede volver a
// exigir desde Roles. Estos tests prueban el mecanismo de A10 con los dos roles exigiéndolo.
let foto: Awaited<ReturnType<typeof fotoDeRolesDeSistema>>;
beforeAll(async () => {
  foto = await fotoDeRolesDeSistema(ctx.db);
  await exigirSegundoFactor(true);
});
afterAll(async () => {
  await restaurarRolesDeSistema(ctx.db, foto);
  await ctx.cerrar();
});
const exigirSegundoFactor = (exige: boolean) =>
  ctx.db
    .updateTable('rol')
    .set({ requiere_2fa: exige })
    .where('codigo', 'in', ['ADMINISTRADOR', 'DIRECCION'])
    .execute();
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  ctx.mailer.enviados = [];
});

const admin = (extra: Record<string, unknown> = {}) =>
  crearUsuarioDePrueba(ctx.db, {
    correo: 'admin@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
    ...extra,
  });

describe('A10 · segundo factor cuando el rol lo exige', () => {
  it('el login con contraseña deja una sesión a medias: sin portales y sin acceso a la API', async () => {
    await admin();
    const { respuesta, cliente } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.segundoFactor).toBe('VERIFICAR');
    expect(respuesta.body.portales).toEqual([]);

    // La sesión a medias no entra a ningún recurso, ni a los datos de ningún portal.
    for (const ruta of [
      '/api/v1/usuarios',
      '/api/v1/roles',
      '/api/v1/auditoria',
      '/api/v1/sesiones',
    ]) {
      const res = await cliente.get(ruta);
      expect(res.status, ruta).toBe(403);
      expect(res.body.error.code).toBe('SEGUNDO_FACTOR_REQUERIDO');
    }
    expect((await cliente.get('/api/v1/portales/CENTRO/acceso')).status).toBe(403);
  });

  it('con un código válido la sesión queda completa y ve sus portales', async () => {
    await admin();
    const { cliente } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    relojDePrueba.avanzarUnPaso();
    const res = await cliente.post('/api/v1/auth/2fa/verificar', { codigo: codigoTotpDePrueba() });
    expect(res.status).toBe(200);
    expect(res.body.segundoFactor).toBeNull();
    expect(res.body.portales[0].codigo).toBe('CENTRO');
    expect((await cliente.get('/api/v1/usuarios')).status).toBe(200);
  });

  it('un código incorrecto se rechaza y no completa la sesión', async () => {
    await admin();
    const { cliente } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    const res = await cliente.post('/api/v1/auth/2fa/verificar', { codigo: '000000' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CODIGO_2FA_INVALIDO');
    expect((await cliente.get('/api/v1/usuarios')).status).toBe(403);
  });

  it('un código ya usado no sirve otra vez (anti repetición)', async () => {
    await admin();
    relojDePrueba.avanzarUnPaso();
    const codigo = codigoTotpDePrueba();
    const a = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    expect((await a.cliente.post('/api/v1/auth/2fa/verificar', { codigo })).status).toBe(200);
    const b = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    const repetido = await b.cliente.post('/api/v1/auth/2fa/verificar', { codigo });
    expect(repetido.status).toBe(401);
  });

  it('5 códigos erróneos bloquean la cuenta y cortan las sesiones (RF-02)', async () => {
    await admin();
    const { cliente } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    for (let i = 0; i < 5; i++) {
      await cliente.post('/api/v1/auth/2fa/verificar', { codigo: '111111' });
    }
    // Ni siquiera con el código correcto: la cuenta está bloqueada y la sesión cortada.
    relojDePrueba.avanzarUnPaso();
    const res = await cliente.post('/api/v1/auth/2fa/verificar', { codigo: codigoTotpDePrueba() });
    expect(res.status).toBe(401);
    expect((await cliente.get('/api/v1/auth/me')).status).toBe(401);
    const login = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'admin@ciep.example', password: PASSWORD_DE_PRUEBA });
    expect(login.status).toBe(401);
  });

  it('un código de respaldo sirve una sola vez', async () => {
    await admin();
    const { cliente: primero } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    // Se generan códigos de respaldo reales completando un enrolamiento propio.
    await ctx.db.deleteFrom('usuario_totp').execute();
    const sesion = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    expect(sesion.respuesta.body.segundoFactor).toBe('ENROLAR');
    const enrol = await sesion.cliente.post('/api/v1/auth/2fa/enrolar');
    relojDePrueba.avanzarUnPaso();
    const { generateSync } = await import('otplib');
    const confirmar = await sesion.cliente.post('/api/v1/auth/2fa/confirmar', {
      codigo: generateSync({
        secret: enrol.body.secreto,
        epoch: Math.floor(relojDePrueba.ahora() / 1000),
      }),
    });
    expect(confirmar.status).toBe(200);
    const [codigoRespaldo] = confirmar.body.codigosRespaldo as string[];
    expect(confirmar.body.codigosRespaldo).toHaveLength(10);
    expect(primero).toBeDefined();

    const a = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    expect(
      (await a.cliente.post('/api/v1/auth/2fa/verificar', { codigo: codigoRespaldo })).status,
    ).toBe(200);
    const b = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    expect(
      (await b.cliente.post('/api/v1/auth/2fa/verificar', { codigo: codigoRespaldo })).status,
    ).toBe(401);
  });
});

describe('A10 · activación del segundo factor (enrolamiento)', () => {
  it('quien no lo tiene activado debe enrolarse antes de usar el sistema', async () => {
    await admin({ segundoFactor: false });
    const { respuesta, cliente } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
    expect(respuesta.body.segundoFactor).toBe('ENROLAR');
    expect((await cliente.get('/api/v1/usuarios')).status).toBe(403);

    const enrol = await cliente.post('/api/v1/auth/2fa/enrolar');
    expect(enrol.status).toBe(200);
    expect(enrol.body.uri).toMatch(/^otpauth:\/\/totp\//);
    expect(enrol.body.secreto).toMatch(/^[A-Z2-7]+$/);

    // El secreto se guarda cifrado, nunca en claro.
    const guardado = await ctx.db.selectFrom('usuario_totp').selectAll().executeTakeFirstOrThrow();
    expect(guardado.secreto_cifrado).not.toContain(enrol.body.secreto);
    expect(guardado.confirmado_en).toBeNull();

    // Todavía sin confirmar: no cuenta como activado.
    const mal = await cliente.post('/api/v1/auth/2fa/confirmar', { codigo: '123456' });
    expect(mal.status).toBe(401);

    const { generateSync } = await import('otplib');
    const bien = await cliente.post('/api/v1/auth/2fa/confirmar', {
      codigo: generateSync({
        secret: enrol.body.secreto,
        epoch: Math.floor(relojDePrueba.ahora() / 1000),
      }),
    });
    expect(bien.status).toBe(200);
    expect(bien.body.codigosRespaldo).toHaveLength(10);
    expect((await cliente.get('/api/v1/usuarios')).status).toBe(200);

    // En la base los códigos de respaldo están con hash.
    const filas = await ctx.db.selectFrom('codigo_respaldo_2fa').select('codigo_hash').execute();
    expect(filas).toHaveLength(10);
    for (const c of bien.body.codigosRespaldo as string[]) {
      expect(filas.some((f) => f.codigo_hash === c || f.codigo_hash.includes(c))).toBe(false);
    }
  });

  it('no se puede enrolar de nuevo si ya está activado', async () => {
    await admin();
    const cliente = await entrar(ctx.app, 'admin@ciep.example');
    const res = await cliente.post('/api/v1/auth/2fa/enrolar');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SEGUNDO_FACTOR_YA_ACTIVO');
  });

  it('sin sesión no se puede enrolar ni verificar', async () => {
    expect((await request(ctx.app).post('/api/v1/auth/2fa/enrolar')).status).toBe(401);
    expect(
      (await request(ctx.app).post('/api/v1/auth/2fa/verificar').send({ codigo: '123456' })).status,
    ).toBe(401);
  });
});

describe('A10 · quién lo necesita', () => {
  it('el Administrador ingresa solo con la contraseña si no lo activó (D-053)', async () => {
    await exigirSegundoFactor(false);
    try {
      await admin({ segundoFactor: false });
      const { respuesta, cliente } = await entrarSinSegundoFactor(ctx.app, 'admin@ciep.example');
      expect(respuesta.body.segundoFactor).toBeNull();
      expect((await cliente.get('/api/v1/usuarios')).status).toBe(200);
    } finally {
      await exigirSegundoFactor(true);
    }
  });

  it('Dirección ingresa solo con la contraseña si no lo activó (D-059)', async () => {
    // Con el valor que dejan las migraciones, no uno puesto por el test.
    await restaurarRolesDeSistema(ctx.db, foto);
    try {
      await crearUsuarioDePrueba(ctx.db, {
        correo: 'dir@ciep.example',
        accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
      });
      const { respuesta, cliente } = await entrarSinSegundoFactor(ctx.app, 'dir@ciep.example');
      expect(respuesta.body.segundoFactor).toBeNull();
      expect((await cliente.get('/api/v1/usuarios')).status).toBe(200);
    } finally {
      await exigirSegundoFactor(true);
    }
  });

  it('Dirección lo usa si se le vuelve a exigir desde Roles', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    const { respuesta } = await entrarSinSegundoFactor(ctx.app, 'dir@ciep.example');
    expect(respuesta.body.segundoFactor).toBe('VERIFICAR');
  });

  it('el resto de los roles ingresa directo mientras no lo active', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const { respuesta } = await entrarSinSegundoFactor(ctx.app, 'prof@ciep.example');
    expect(respuesta.body.segundoFactor).toBeNull();
    expect(respuesta.body.portales).toHaveLength(1);
  });

  it('si lo activa por su cuenta, se le pide en cada ingreso', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
      segundoFactor: true,
    });
    const { respuesta } = await entrarSinSegundoFactor(ctx.app, 'prof@ciep.example');
    expect(respuesta.body.segundoFactor).toBe('VERIFICAR');
  });
});

describe('A10 · reinicio por un administrador', () => {
  it('borra el segundo factor, corta las sesiones y obliga a enrolarse de nuevo', async () => {
    await admin();
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    const dir = await entrar(ctx.app, 'dir@ciep.example');
    const adm = await entrar(ctx.app, 'admin@ciep.example');
    const id = (await dir.get('/api/v1/auth/me')).body.usuario.id;

    const res = await adm.post(`/api/v1/usuarios/${id}/reiniciar-2fa`);
    expect(res.status).toBe(200);
    expect(res.body.segundoFactorActivo).toBe(false);
    expect((await dir.get('/api/v1/auth/me')).status).toBe(401);

    const { respuesta } = await entrarSinSegundoFactor(ctx.app, 'dir@ciep.example');
    expect(respuesta.body.segundoFactor).toBe('ENROLAR');
  });

  it('exige permiso para editar usuarios y no se puede aplicar a uno mismo', async () => {
    await admin();
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'recep@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRATIVO' }],
    });
    const recep = await entrar(ctx.app, 'recep@ciep.example');
    const adm = await entrar(ctx.app, 'admin@ciep.example');
    expect((await recep.post(`/api/v1/usuarios/${adm.usuarioId}/reiniciar-2fa`)).status).toBe(403);
    expect((await adm.post(`/api/v1/usuarios/${adm.usuarioId}/reiniciar-2fa`)).status).toBe(400);
  });

  it('dar un rol que exige el segundo factor corta las sesiones abiertas de quien no lo tiene activado', async () => {
    await admin();
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const prof = await entrar(ctx.app, 'prof@ciep.example');
    const adm = await entrar(ctx.app, 'admin@ciep.example');
    const roles = await adm.get('/api/v1/roles');
    const direccion = roles.body.find((r: { codigo: string }) => r.codigo === 'DIRECCION');
    const res = await adm.put(`/api/v1/usuarios/${prof.usuarioId}/accesos`, {
      accesos: [{ portal: 'CENTRO', rolId: direccion.id }],
    });
    expect(res.status).toBe(200);
    expect((await prof.get('/api/v1/auth/me')).status).toBe(401);
    const { respuesta } = await entrarSinSegundoFactor(ctx.app, 'prof@ciep.example');
    expect(respuesta.body.segundoFactor).toBe('ENROLAR');
  });
});

describe('A10 · cifrado del secreto', () => {
  it('el secreto de pruebas está cifrado en la base', async () => {
    await admin();
    const fila = await ctx.db
      .selectFrom('usuario_totp')
      .select('secreto_cifrado')
      .executeTakeFirstOrThrow();
    expect(fila.secreto_cifrado).not.toContain(SECRETO_TOTP_DE_PRUEBA);
  });
});
