import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import { sql } from 'kysely';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditar } from '../src/core/audit/auditoria';
import { auditarLecturaClinica } from '../src/core/audit/lectura-clinica';
import { crearDb, type Db } from '../src/core/db';
import type { Deps } from '../src/core/http/deps';
import { autenticar } from '../src/core/http/middleware';
import { manejarErrores } from '../src/core/http/errores';
import { crearLogger } from '../src/core/http/logger';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  limpiarUsuarios,
  PASSWORD_DE_PRUEBA,
  relojDePrueba,
  type Cliente,
  type Contexto,
} from './helpers';

let ctx: Contexto;
beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  ctx.mailer.enviados = [];
});

const codigoDeError = (err: unknown) => (err as { code?: string }).code;

async function eventosDe(usuarioId: string, accion?: string) {
  let q = ctx.db.selectFrom('evento_auditoria').selectAll().where('usuario_id', '=', usuarioId);
  if (accion) q = q.where('accion', '=', accion);
  return q.orderBy('id').execute();
}

describe('AD-05 · RNF-05 · la auditoría es de solo agregado', () => {
  async function unEvento() {
    const usuarioId = randomUUID();
    await auditar(ctx.dbApp, { accion: 'LOGIN_OK', actor: { usuarioId, ip: '10.0.0.1' } });
    return usuarioId;
  }

  it('la aplicación puede agregar eventos', async () => {
    const usuarioId = await unEvento();
    const [evento] = await eventosDe(usuarioId);
    expect(evento).toMatchObject({ accion: 'LOGIN_OK', categoria: 'ACCESO', resultado: 'OK' });
    expect(evento?.ip).toBe('10.0.0.1');
    expect(evento?.ocurrio_en).toBeInstanceOf(Date);
  });

  it('el usuario de la aplicación no puede modificar, borrar ni vaciar la auditoría', async () => {
    const usuarioId = await unEvento();
    const intentos = [
      sql`UPDATE evento_auditoria SET resultado = 'FALLIDO' WHERE usuario_id = ${usuarioId}`,
      sql`DELETE FROM evento_auditoria WHERE usuario_id = ${usuarioId}`,
      sql`TRUNCATE evento_auditoria`,
    ];
    for (const intento of intentos) {
      const error = await intento.execute(ctx.dbApp).catch((e: unknown) => e);
      expect(codigoDeError(error)).toBe('42501'); // permission denied
    }
    expect(await eventosDe(usuarioId)).toHaveLength(1);
  });

  it('ni siquiera el dueño de la base puede: el trigger lo frena', async () => {
    const usuarioId = await unEvento();
    const intentos = [
      sql`UPDATE evento_auditoria SET resultado = 'FALLIDO' WHERE usuario_id = ${usuarioId}`,
      sql`DELETE FROM evento_auditoria WHERE usuario_id = ${usuarioId}`,
      sql`TRUNCATE evento_auditoria`,
    ];
    for (const intento of intentos) {
      const error = await intento.execute(ctx.db).catch((e: unknown) => e);
      expect((error as Error).message).toMatch(/solo agregado/);
    }
    expect(await eventosDe(usuarioId)).toHaveLength(1);
  });

  it('el usuario de la aplicación no cambia el esquema ni toca el control de migraciones (D-019)', async () => {
    const crear = await sql`CREATE TABLE intruso (id int)`
      .execute(ctx.dbApp)
      .catch((e: unknown) => e);
    expect(codigoDeError(crear)).toBe('42501');
    const leer = await sql`SELECT * FROM pgmigrations`.execute(ctx.dbApp).catch((e: unknown) => e);
    expect(codigoDeError(leer)).toBe('42501');
    const borrarTabla = await sql`DROP TABLE evento_auditoria`
      .execute(ctx.dbApp)
      .catch((e: unknown) => e);
    expect(borrarTabla).toBeInstanceOf(Error);
  });

  it('rechaza acciones o categorías inventadas y detalles que no son un objeto', async () => {
    const mal =
      await sql`INSERT INTO evento_auditoria (accion, categoria) VALUES ('minuscula', 'ACCESO')`
        .execute(ctx.dbApp)
        .catch((e: unknown) => e);
    expect(codigoDeError(mal)).toBe('23514');
    const categoria =
      await sql`INSERT INTO evento_auditoria (accion, categoria) VALUES ('ALGO', 'OTRA')`
        .execute(ctx.dbApp)
        .catch((e: unknown) => e);
    expect(codigoDeError(categoria)).toBe('23514');
    const detalle =
      await sql`INSERT INTO evento_auditoria (accion, categoria, detalle) VALUES ('ALGO', 'ACCESO', '[1]')`
        .execute(ctx.dbApp)
        .catch((e: unknown) => e);
    expect(codigoDeError(detalle)).toBe('23514');
  });
});

describe('RNF-05 · eventos que se auditan', () => {
  it('registra ingresos correctos y fallidos con IP, sin guardar el correo tipeado', async () => {
    const u = await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'prof@ciep.example', password: 'incorrecta-123456' });
    await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'prof@ciep.example', password: PASSWORD_DE_PRUEBA });
    await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ correo: 'nadie@ciep.example', password: 'incorrecta-123456' });

    const eventos = await eventosDe(u.id);
    expect(eventos.map((e) => `${e.accion}:${e.resultado}`)).toEqual([
      'LOGIN_FALLIDO:FALLIDO',
      'LOGIN_OK:OK',
    ]);
    expect(eventos[0]?.detalle).toMatchObject({ motivo: 'PASSWORD_INCORRECTA' });
    expect(eventos.every((e) => e.ip !== null)).toBe(true);

    const anonimos = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'LOGIN_FALLIDO')
      .where('usuario_id', 'is', null)
      .orderBy('id', 'desc')
      .limit(1)
      .executeTakeFirstOrThrow();
    expect(anonimos.detalle).toEqual({ motivo: 'CUENTA_INEXISTENTE' });
    expect(JSON.stringify(anonimos.detalle)).not.toContain('nadie@');
  });

  it('registra el cierre de sesión', async () => {
    const u = await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const cliente = await entrar(ctx.app, 'prof@ciep.example');
    await cliente.post('/api/v1/auth/logout');
    expect(await eventosDe(u.id, 'LOGOUT')).toHaveLength(1);
  });

  it('registra altas, cambios de acceso y bajas de usuarios sin guardar datos personales', async () => {
    const admin = await crearUsuarioDePrueba(ctx.db, {
      correo: 'admin@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
    });
    const cliente = await entrar(ctx.app, 'admin@ciep.example');
    const roles = await cliente.get('/api/v1/roles');
    const prof = roles.body.find((r: { codigo: string }) => r.codigo === 'PROFESIONAL');
    const alta = await cliente.post('/api/v1/usuarios', {
      correo: 'nuevo-secreto@ciep.example',
      nombre: 'Nombre',
      apellido: 'Reservado',
      accesos: [{ portal: 'CENTRO', rolId: prof.id }],
    });
    const id = alta.body.usuario.id;
    await cliente.patch(`/api/v1/usuarios/${id}`, { nombre: 'Otro' });
    await cliente.put(`/api/v1/usuarios/${id}/accesos`, { accesos: [] });
    await cliente.post(`/api/v1/usuarios/${id}/desactivar`);
    await cliente.post(`/api/v1/usuarios/${id}/activar`);

    const eventos = (await eventosDe(admin.id)).filter((e) => e.recurso_id === id);
    expect(eventos.map((e) => e.accion)).toEqual([
      'USUARIO_CREADO',
      'USUARIO_EDITADO',
      'USUARIO_ACCESOS_CAMBIADOS',
      'USUARIO_DESACTIVADO',
      'USUARIO_ACTIVADO',
    ]);
    expect(eventos[1]?.detalle).toEqual({ campos: ['nombre'] });
    expect(eventos.every((e) => e.portal === 'CENTRO' && e.ip !== null)).toBe(true);
    const todo = JSON.stringify(eventos.map((e) => e.detalle));
    for (const privado of ['nuevo-secreto', 'Reservado', 'Nombre'])
      expect(todo).not.toContain(privado);
  });

  it('un cambio que falla no deja evento (misma transacción)', async () => {
    const admin = await crearUsuarioDePrueba(ctx.db, {
      correo: 'admin@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
    });
    const cliente = await entrar(ctx.app, 'admin@ciep.example');
    const antes = (await eventosDe(admin.id, 'USUARIO_EDITADO')).length;
    const res = await cliente.patch(`/api/v1/usuarios/${randomUUID()}`, { nombre: 'X' });
    expect(res.status).toBe(404);
    expect(await eventosDe(admin.id, 'USUARIO_EDITADO')).toHaveLength(antes);
  });

  it('registra los intentos fuera de permiso', async () => {
    const prof = await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const cliente = await entrar(ctx.app, 'prof@ciep.example');
    expect((await cliente.get('/api/v1/usuarios')).status).toBe(403);
    const [evento] = await eventosDe(prof.id, 'PERMISO_DENEGADO');
    expect(evento).toMatchObject({
      resultado: 'DENEGADO',
      recurso: 'usuarios',
      categoria: 'SEGURIDAD',
    });
    expect(evento?.detalle).toEqual({ accion: 'ver' });
  });
});

describe('RN-17 · lectura clínica auditada antes de responder', () => {
  /** App de prueba: una ruta "clínica" con el middleware real, delante de la API completa. */
  function appConRutaClinica(dbDeAuditoria: Db) {
    const deps: Deps = {
      db: ctx.dbApp,
      config: ctx.config,
      mailer: ctx.mailer,
      geocodificador: ctx.geocodificador,
      logger: crearLogger(ctx.config),
      reloj: relojDePrueba.ahora,
    };
    const app = express();
    app.use(cookieParser());
    app.get(
      '/clinico/:pacienteId',
      autenticar(deps),
      auditarLecturaClinica(
        { ...deps, db: dbDeAuditoria },
        {
          portal: 'CENTRO',
          recurso: 'historial_clinico',
          pacienteId: (req) => String(req.params.pacienteId),
        },
      ),
      (_req, res) => {
        res.json({ contenido: 'evolutiva ficticia' });
      },
    );
    app.use(ctx.app);
    app.use(manejarErrores(deps.logger));
    return app;
  }

  it('deja el registro con usuario, paciente e IP y recién después entrega el contenido', async () => {
    const dir = await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    const cliente = await entrar(appConRutaClinica(ctx.dbApp), 'dir@ciep.example');
    const pacienteId = randomUUID();
    const res = await cliente.get(`/clinico/${pacienteId}`);
    expect(res.status).toBe(200);
    expect(res.body.contenido).toBe('evolutiva ficticia');
    const [evento] = await eventosDe(dir.id, 'LECTURA_CLINICA');
    expect(evento).toMatchObject({
      categoria: 'LECTURA_CLINICA',
      paciente_id: pacienteId,
      recurso: 'historial_clinico',
      portal: 'CENTRO',
    });
    expect(evento?.ip).not.toBeNull();
  });

  it('si no se puede registrar la lectura, no se entrega el contenido', async () => {
    const dir = await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    const dbRota = crearDb('postgres://nadie:nada@127.0.0.1:1/inexistente');
    try {
      const cliente = await entrar(appConRutaClinica(dbRota), 'dir@ciep.example');
      const res = await cliente.get(`/clinico/${randomUUID()}`);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('evolutiva');
      expect(await eventosDe(dir.id, 'LECTURA_CLINICA')).toHaveLength(0);
    } finally {
      await dbRota.destroy();
    }
  });
});

describe('RF-08 · CU-20 · consultar la auditoría', () => {
  let admin: Cliente;
  beforeEach(async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'admin@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
    });
    admin = await entrar(ctx.app, 'admin@ciep.example');
  });

  /** Inserta eventos de un usuario ficticio propio, con fechas elegidas (la tabla admite INSERT). */
  async function sembrar(
    usuarioId: string,
    eventos: {
      accion: string;
      categoria: string;
      en: string;
      paciente?: string;
      resultado?: string;
    }[],
  ) {
    for (const e of eventos) {
      await sql`INSERT INTO evento_auditoria (usuario_id, accion, categoria, resultado, paciente_id, ocurrio_en, ip)
        VALUES (${usuarioId}, ${e.accion}, ${e.categoria}, ${e.resultado ?? 'OK'}, ${e.paciente ?? null}, ${e.en}::timestamptz, '192.0.2.7')`.execute(
        ctx.db,
      );
    }
  }

  it('lista con usuario, acción, IP y fecha; los más recientes primero', async () => {
    const quien = randomUUID();
    await sembrar(quien, [
      { accion: 'LOGIN_OK', categoria: 'ACCESO', en: '2026-03-01T15:00:00Z' },
      { accion: 'LOGOUT', categoria: 'ACCESO', en: '2026-03-01T16:00:00Z' },
    ]);
    const res = await admin.get(`/api/v1/auditoria?usuarioId=${quien}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.items.map((e: { accion: string }) => e.accion)).toEqual(['LOGOUT', 'LOGIN_OK']);
    expect(res.body.items[0]).toMatchObject({
      ip: '192.0.2.7',
      categoria: 'ACCESO',
      resultado: 'OK',
    });
    expect(res.body.items[0].ocurrioEn).toBe('2026-03-01T16:00:00.000Z');
  });

  it('muestra el nombre de la persona cuando el usuario existe', async () => {
    const res = await admin.get(`/api/v1/auditoria?usuarioId=${admin.usuarioId}&accion=LOGIN_OK`);
    expect(res.body.items[0].usuario).toMatchObject({
      id: admin.usuarioId,
      correo: 'admin@ciep.example',
    });
  });

  it('filtra por usuario, paciente, acción, categoría y resultado', async () => {
    const quien = randomUUID();
    const paciente = randomUUID();
    await sembrar(quien, [
      {
        accion: 'LECTURA_CLINICA',
        categoria: 'LECTURA_CLINICA',
        en: '2026-03-02T12:00:00Z',
        paciente,
      },
      {
        accion: 'LECTURA_CLINICA',
        categoria: 'LECTURA_CLINICA',
        en: '2026-03-02T13:00:00Z',
        paciente: randomUUID(),
      },
      {
        accion: 'LOGIN_FALLIDO',
        categoria: 'ACCESO',
        en: '2026-03-02T14:00:00Z',
        resultado: 'FALLIDO',
      },
    ]);
    const base = `/api/v1/auditoria?usuarioId=${quien}`;
    expect((await admin.get(base)).body.total).toBe(3);
    expect((await admin.get(`${base}&pacienteId=${paciente}`)).body.total).toBe(1);
    expect((await admin.get(`${base}&accion=LECTURA_CLINICA`)).body.total).toBe(2);
    expect((await admin.get(`${base}&categoria=ACCESO`)).body.total).toBe(1);
    expect((await admin.get(`${base}&resultado=FALLIDO`)).body.total).toBe(1);
    expect((await admin.get(`${base}&accion=LOGIN_FALLIDO&resultado=OK`)).body.total).toBe(0);
  });

  it('filtra por fecha con días en hora de Córdoba', async () => {
    const quien = randomUUID();
    // 02:30 UTC del día 10 = 23:30 del día 9 en Córdoba (UTC-3).
    await sembrar(quien, [{ accion: 'LOGIN_OK', categoria: 'ACCESO', en: '2026-03-10T02:30:00Z' }]);
    const base = `/api/v1/auditoria?usuarioId=${quien}`;
    expect((await admin.get(`${base}&desde=2026-03-09&hasta=2026-03-09`)).body.total).toBe(1);
    expect((await admin.get(`${base}&desde=2026-03-10`)).body.total).toBe(0);
    expect((await admin.get(`${base}&hasta=2026-03-08`)).body.total).toBe(0);
    expect((await admin.get(`${base}&desde=2026-03-01&hasta=2026-03-31`)).body.total).toBe(1);
  });

  it('pagina los resultados', async () => {
    const quien = randomUUID();
    await sembrar(
      quien,
      Array.from({ length: 5 }, (_, i) => ({
        accion: 'LOGIN_OK',
        categoria: 'ACCESO',
        en: `2026-03-0${i + 1}T12:00:00Z`,
      })),
    );
    const res = await admin.get(`/api/v1/auditoria?usuarioId=${quien}&porPagina=2&pagina=3`);
    expect(res.body).toMatchObject({ total: 5, pagina: 3, porPagina: 2 });
    expect(res.body.items).toHaveLength(1);
  });

  it('rechaza filtros inválidos', async () => {
    for (const q of [
      'usuarioId=abc',
      'accion=INVENTADA',
      'desde=ayer',
      'desde=2026-03-10&hasta=2026-03-01',
      'porPagina=1000',
    ]) {
      expect((await admin.get(`/api/v1/auditoria?${q}`)).status, q).toBe(400);
    }
  });

  it('Administrador y Dirección pueden consultar; el resto no (y el intento queda registrado)', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    expect(
      (await (await entrar(ctx.app, 'dir@ciep.example')).get('/api/v1/auditoria')).status,
    ).toBe(200);
    for (const rol of ['PROFESIONAL_LIDER', 'ADMINISTRATIVO', 'PROFESIONAL']) {
      const correo = `${rol.toLowerCase()}@ciep.example`;
      const u = await crearUsuarioDePrueba(ctx.db, {
        correo,
        accesos: [{ portal: 'CENTRO', rol }],
      });
      const res = await (await entrar(ctx.app, correo)).get('/api/v1/auditoria');
      expect(res.status, rol).toBe(403);
      expect(await eventosDe(u.id, 'PERMISO_DENEGADO')).toHaveLength(1);
    }
    expect((await request(ctx.app).get('/api/v1/auditoria')).status).toBe(401);
  });

  it('consultar la auditoría también queda auditado, con los filtros usados pero no los valores', async () => {
    await admin.get(`/api/v1/auditoria?accion=LOGIN_OK&desde=2026-03-01`);
    const eventos = await eventosDe(admin.usuarioId, 'AUDITORIA_CONSULTADA');
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.detalle).toEqual({ filtros: ['accion', 'desde'] });
  });

  it('expone las acciones conocidas para el filtro de la pantalla', async () => {
    const res = await admin.get('/api/v1/auditoria/acciones');
    expect(res.status).toBe(200);
    expect(res.body).toContainEqual({
      codigo: 'ACCESO_EMERGENCIA',
      categoria: 'EMERGENCIA',
      etiqueta: expect.any(String),
    });
  });

  it('no existe forma de modificar la auditoría por la API', async () => {
    const id = (await admin.get('/api/v1/auditoria?porPagina=1')).body.items[0].id;
    expect((await admin.delete(`/api/v1/auditoria/${id}`)).status).toBe(404);
    expect((await admin.put(`/api/v1/auditoria/${id}`, {})).status).toBe(404);
    expect((await admin.post('/api/v1/auditoria', {})).status).toBe(404);
  });
});
