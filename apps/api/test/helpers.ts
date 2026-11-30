import request from 'supertest';
import type { Express } from 'express';
import { sql } from 'kysely';
import { crearApp } from '../src/app';
import { cargarConfig, type Config } from '../src/config/env';
import { crearDb, type Db } from '../src/core/db';
import { crearLogger } from '../src/core/http/logger';
import type { Mailer, MensajeCorreo } from '../src/core/mail/mailer';
import { hashearPassword } from '../src/core/auth/passwords';
import { URL_BASE_DE_PRUEBA } from './global-setup';

export const PASSWORD_DE_PRUEBA = 'Clave-Ficticia-2026';

export class MailerDePrueba implements Mailer {
  enviados: MensajeCorreo[] = [];
  fallar = false;
  async enviar(mensaje: MensajeCorreo) {
    if (this.fallar) throw new Error('SMTP caído');
    this.enviados.push(mensaje);
  }
  /** Extrae el token del último enlace enviado a ese correo. */
  ultimoToken(para: string): string {
    const mensaje = [...this.enviados].reverse().find((m) => m.para === para);
    const token = mensaje?.texto.match(/token=([A-Za-z0-9_%-]+)/)?.[1];
    if (!token) throw new Error(`No hay enlace enviado a ${para}`);
    return decodeURIComponent(token);
  }
}

export interface Contexto {
  app: Express;
  db: Db;
  config: Config;
  mailer: MailerDePrueba;
}

export function crearContexto(entorno: Record<string, string> = {}): Contexto {
  const config = cargarConfig({
    NODE_ENV: 'test',
    DATABASE_URL: URL_BASE_DE_PRUEBA,
    APP_URL: 'http://localhost:5173',
    ...entorno,
  });
  const db = crearDb(config.databaseUrl);
  const mailer = new MailerDePrueba();
  const app = crearApp({ db, config, mailer, logger: crearLogger(config) });
  return { app, db, config, mailer };
}

/** Deja la base sin usuarios (los catálogos de portales, roles y permisos se conservan). */
export async function limpiarUsuarios(db: Db) {
  await sql`TRUNCATE usuario CASCADE`.execute(db);
}

export async function crearUsuarioDePrueba(
  db: Db,
  datos: {
    correo: string;
    nombre?: string;
    apellido?: string;
    password?: string | null;
    estado?: 'PENDIENTE' | 'ACTIVO' | 'INACTIVO';
    accesos?: { portal: string; rol: string }[];
  },
) {
  const password = datos.password === undefined ? PASSWORD_DE_PRUEBA : datos.password;
  const fila = await db
    .insertInto('usuario')
    .values({
      correo: datos.correo,
      nombre: datos.nombre ?? 'Ficticio',
      apellido: datos.apellido ?? 'Prueba',
      password_hash: password ? await hashearPassword(password) : null,
      estado: datos.estado ?? (password ? 'ACTIVO' : 'PENDIENTE'),
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  for (const acceso of datos.accesos ?? []) {
    const portal = await db
      .selectFrom('portal')
      .select('id')
      .where('codigo', '=', acceso.portal)
      .executeTakeFirstOrThrow();
    const rol = await db
      .selectFrom('rol')
      .select('id')
      .where('codigo', '=', acceso.rol)
      .executeTakeFirstOrThrow();
    await db
      .insertInto('acceso_usuario')
      .values({ usuario_id: fila.id, portal_id: portal.id, rol_id: rol.id })
      .execute();
  }
  return { id: fila.id, correo: datos.correo, password };
}

/** Cliente con cookie de sesión y token CSRF, como lo haría el navegador. */
export class Cliente {
  constructor(
    private readonly agente: ReturnType<typeof request.agent>,
    readonly csrf: string,
    readonly usuarioId: string,
  ) {}
  get = (url: string) => this.agente.get(url);
  post = (url: string, cuerpo?: object) =>
    this.agente.post(url).set('X-CSRF-Token', this.csrf).send(cuerpo);
  put = (url: string, cuerpo?: object) =>
    this.agente.put(url).set('X-CSRF-Token', this.csrf).send(cuerpo);
  patch = (url: string, cuerpo?: object) =>
    this.agente.patch(url).set('X-CSRF-Token', this.csrf).send(cuerpo);
  delete = (url: string) => this.agente.delete(url).set('X-CSRF-Token', this.csrf);
  /** Petición sin el token CSRF, para probar que se rechaza. */
  postSinCsrf = (url: string, cuerpo?: object) => this.agente.post(url).send(cuerpo);
}

export async function entrar(
  app: Express,
  correo: string,
  password = PASSWORD_DE_PRUEBA,
): Promise<Cliente> {
  const agente = request.agent(app);
  const respuesta = await agente.post('/api/v1/auth/login').send({ correo, password });
  if (respuesta.status !== 200) throw new Error(`No se pudo iniciar sesión: ${respuesta.status}`);
  return new Cliente(agente, respuesta.body.csrfToken, respuesta.body.usuario.id);
}
