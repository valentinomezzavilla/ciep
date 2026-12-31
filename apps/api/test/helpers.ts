import request from 'supertest';
import type { Express } from 'express';
import { sql } from 'kysely';
import { crearApp } from '../src/app';
import { cargarConfig, type Config } from '../src/config/env';
import { crearDb, type Db } from '../src/core/db';
import { crearLogger } from '../src/core/http/logger';
import type { Geocodificador, PuntoEncontrado } from '../src/core/geo/geocodificador';
import type { Mailer, MensajeCorreo } from '../src/core/mail/mailer';
import { hashearPassword } from '../src/core/auth/passwords';
import { generateSecret, generateSync } from 'otplib';
import { cifrar } from '../src/core/crypto/secretos';
import { URL_APP_DE_PRUEBA, URL_BASE_DE_PRUEBA } from './global-setup';

export const PASSWORD_DE_PRUEBA = 'Clave-Ficticia-2026';

/** Clave AES (32 bytes en base64) y secreto TOTP ficticios, compartidos por todos los usuarios de prueba. */
export const CLAVE_TOTP_DE_PRUEBA = Buffer.from('clave-totp-solo-para-pruebas-32b').toString(
  'base64',
);
export const SECRETO_TOTP_DE_PRUEBA = generateSecret();
/** Clave ficticia del contenido clínico (Etapa 6). */
export const CLAVE_CLINICA_DE_PRUEBA = Buffer.from('test-clave-clinica-ciep-32bytes!').toString(
  'base64',
);

/**
 * Reloj de los tests para el segundo factor: cada código se usa una sola vez, así que antes de
 * generar uno nuevo se avanza más de un paso (30 s). Solo afecta al TOTP; la base usa su propio now().
 */
export const relojDePrueba = {
  desfaseMs: 0,
  ahora: () => Date.now() + relojDePrueba.desfaseMs,
  avanzarUnPaso: () => {
    relojDePrueba.desfaseMs += 61_000;
  },
};

/** Código TOTP vigente para el reloj de prueba (con el secreto compartido o uno propio). */
export function codigoTotpDePrueba(
  secreto = SECRETO_TOTP_DE_PRUEBA,
  ahoraMs = relojDePrueba.ahora(),
) {
  return generateSync({ secret: secreto, epoch: Math.floor(ahoraMs / 1000) });
}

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

/** Reemplaza a OpenStreetMap: los tests nunca salen a internet. */
export class GeocodificadorDePrueba implements Geocodificador {
  consultas: string[] = [];
  puntos: Record<string, PuntoEncontrado> = {};
  fallar = false;
  async buscar(direccion: string) {
    if (this.fallar) throw new Error('servicio caído');
    this.consultas.push(direccion);
    return this.puntos[direccion] ?? null;
  }
}

export interface Contexto {
  app: Express;
  /** Conexión del dueño de la base, para preparar y comprobar datos. La API usa otra, de menos permisos. */
  db: Db;
  /** Conexión con el usuario de la aplicación (la misma que usa la API). */
  dbApp: Db;
  config: Config;
  mailer: MailerDePrueba;
  geocodificador: GeocodificadorDePrueba;
  /** Cierra las dos conexiones. */
  cerrar: () => Promise<void>;
}

export function crearContexto(entorno: Record<string, string> = {}): Contexto {
  const config = cargarConfig({
    NODE_ENV: 'test',
    DATABASE_URL: URL_APP_DE_PRUEBA,
    APP_URL: 'http://localhost:5173',
    TOTP_ENCRYPTION_KEY: CLAVE_TOTP_DE_PRUEBA,
    CLINICAL_ENCRYPTION_KEY: CLAVE_CLINICA_DE_PRUEBA,
    ...entorno,
  });
  const dbApp = crearDb(config.databaseUrl);
  const db = crearDb(URL_BASE_DE_PRUEBA);
  const mailer = new MailerDePrueba();
  const geocodificador = new GeocodificadorDePrueba();
  const app = crearApp({
    db: dbApp,
    config,
    mailer,
    geocodificador,
    logger: crearLogger(config),
    reloj: relojDePrueba.ahora,
  });
  return {
    app,
    db,
    dbApp,
    config,
    mailer,
    geocodificador,
    cerrar: async () => {
      await Promise.all([db.destroy(), dbApp.destroy()]);
    },
  };
}

/**
 * Deja la base sin usuarios ni roles propios (los catálogos de portales, roles del sistema y permisos se
 * conservan). La auditoría no se toca: es de solo agregado, los tests filtran por sus propios usuarios.
 */
export async function limpiarUsuarios(db: Db) {
  await sql`TRUNCATE usuario CASCADE`.execute(db);
  // Etapa 3: personas y todo lo que cuelga de ellas; los catálogos propios de los tests se borran, "Particular" queda.
  await sql`TRUNCATE persona CASCADE`.execute(db);
  // Fase 2 (D1): zonas e instituciones de los tests (las instituciones también caen con los usuarios).
  await sql`TRUNCATE zona, institucion CASCADE`.execute(db);
  // Etapa 5: los turnos y series caen con las personas y usuarios; lugares y tipos propios se borran.
  await sql`TRUNCATE turno, serie_turnos CASCADE`.execute(db);
  await sql`DELETE FROM consultorio`.execute(db);
  await sql`DELETE FROM lugar`.execute(db);
  await sql`DELETE FROM tipo_turno WHERE NOT es_sistema`.execute(db);
  await sql`DELETE FROM especialidad`.execute(db);
  await sql`DELETE FROM financiador WHERE NOT es_sistema`.execute(db);
  await sql`DELETE FROM rol_permiso WHERE rol_id IN (SELECT id FROM rol WHERE NOT es_sistema)`.execute(
    db,
  );
  await sql`DELETE FROM rol WHERE NOT es_sistema`.execute(db);
}

/** Foto de los roles del sistema y sus permisos, para restaurarlos si un test los edita. */
export async function fotoDeRolesDeSistema(db: Db) {
  const roles = await db.selectFrom('rol').selectAll().where('es_sistema', '=', true).execute();
  const permisos = await db
    .selectFrom('rol_permiso')
    .selectAll()
    .where(
      'rol_id',
      'in',
      roles.map((r) => r.id),
    )
    .execute();
  return { roles, permisos };
}

export async function restaurarRolesDeSistema(
  db: Db,
  foto: Awaited<ReturnType<typeof fotoDeRolesDeSistema>>,
) {
  const ids = foto.roles.map((r) => r.id);
  await db.deleteFrom('rol_permiso').where('rol_id', 'in', ids).execute();
  for (const r of foto.roles) {
    await db
      .updateTable('rol')
      .set({
        nombre: r.nombre,
        descripcion: r.descripcion,
        requiere_2fa: r.requiere_2fa,
        activo: r.activo,
      })
      .where('id', '=', r.id)
      .execute();
  }
  if (foto.permisos.length > 0) await db.insertInto('rol_permiso').values(foto.permisos).execute();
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
    /** Activa el segundo factor con el secreto compartido de pruebas. Por defecto, solo si algún rol lo exige. */
    segundoFactor?: boolean;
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
  let exige2fa = false;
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
    const exigencia = await db
      .selectFrom('rol')
      .select('requiere_2fa')
      .where('id', '=', rol.id)
      .executeTakeFirstOrThrow();
    exige2fa ||= exigencia.requiere_2fa;
    await db
      .insertInto('acceso_usuario')
      .values({ usuario_id: fila.id, portal_id: portal.id, rol_id: rol.id })
      .execute();
  }
  if (datos.segundoFactor ?? exige2fa) {
    await db
      .insertInto('usuario_totp')
      .values({
        usuario_id: fila.id,
        secreto_cifrado: cifrar(
          SECRETO_TOTP_DE_PRUEBA,
          Buffer.from(CLAVE_TOTP_DE_PRUEBA, 'base64'),
        ),
        confirmado_en: sql<Date>`now()`,
      })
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

/** Inicia sesión y, si hace falta, completa el segundo factor con el secreto de pruebas. */
export async function entrar(
  app: Express,
  correo: string,
  password = PASSWORD_DE_PRUEBA,
): Promise<Cliente> {
  const agente = request.agent(app);
  const respuesta = await agente.post('/api/v1/auth/login').send({ correo, password });
  if (respuesta.status !== 200) throw new Error(`No se pudo iniciar sesión: ${respuesta.status}`);
  const cliente = new Cliente(agente, respuesta.body.csrfToken, respuesta.body.usuario.id);
  if (respuesta.body.segundoFactor === 'VERIFICAR') {
    relojDePrueba.avanzarUnPaso();
    const verificacion = await cliente.post('/api/v1/auth/2fa/verificar', {
      codigo: codigoTotpDePrueba(),
    });
    if (verificacion.status !== 200) {
      throw new Error(`No se pudo completar el segundo factor: ${verificacion.status}`);
    }
  } else if (respuesta.body.segundoFactor === 'ENROLAR') {
    throw new Error(
      'El usuario necesita activar el segundo factor: usá crearUsuarioDePrueba con segundoFactor',
    );
  }
  return cliente;
}

/** Inicia sesión sin completar el segundo factor (para probar la sesión "a medias"). */
export async function entrarSinSegundoFactor(
  app: Express,
  correo: string,
  password = PASSWORD_DE_PRUEBA,
) {
  const agente = request.agent(app);
  const respuesta = await agente.post('/api/v1/auth/login').send({ correo, password });
  return {
    respuesta,
    cliente: new Cliente(agente, respuesta.body.csrfToken, respuesta.body.usuario?.id),
  };
}

/** Crea un usuario con ese rol en CENTRO e inicia sesión (completa el segundo factor si el rol lo exige). */
export async function entrarComo(ctx: Contexto, rol: string): Promise<Cliente> {
  const correo = `${rol.toLowerCase()}@ciep.example`;
  await crearUsuarioDePrueba(ctx.db, { correo, accesos: [{ portal: 'CENTRO', rol }] });
  return entrar(ctx.app, correo);
}
