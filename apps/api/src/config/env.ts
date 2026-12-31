import { z } from 'zod';

/** Las variables vacías (p. ej. `SMTP_USER=`) se tratan como no definidas. */
const vacioComoUndefined = (valor: unknown) => (valor === '' ? undefined : valor);

const esquemaEntorno = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  APP_URL: z.url().default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).default(30),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).default(12),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_USER: z.preprocess(vacioComoUndefined, z.string().optional()),
  SMTP_PASSWORD: z.preprocess(vacioComoUndefined, z.string().optional()),
  MAIL_FROM: z.string().default('CIEP <no-responder@ciep.example>'),
  /** A10: clave AES-256-GCM de los secretos TOTP, 32 bytes en base64. Sin valor por defecto: es un secreto. */
  TOTP_ENCRYPTION_KEY: z
    .string({ error: 'TOTP_ENCRYPTION_KEY es obligatoria' })
    .refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      'TOTP_ENCRYPTION_KEY debe ser de 32 bytes en base64',
    ),
  TOTP_ISSUER: z.string().min(1).max(40).default('CIEP'),
  /** Etapa 6 (D-048): clave AES-256-GCM del contenido clínico, 32 bytes en base64. Sin valor por defecto. */
  CLINICAL_ENCRYPTION_KEY: z
    .string({ error: 'CLINICAL_ENCRYPTION_KEY es obligatoria' })
    .refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      'CLINICAL_ENCRYPTION_KEY debe ser de 32 bytes en base64',
    ),
});

export interface Config {
  entorno: 'development' | 'test' | 'production';
  puerto: number;
  databaseUrl: string;
  appUrl: string;
  trustProxy: number;
  sesion: { inactividadMin: number; absolutaHoras: number };
  login: { maxIntentos: number; bloqueoMin: number };
  smtp: { host: string; port: number; user?: string; password?: string; from: string };
  totp: { claveCifrado: Buffer; emisor: string };
  /** Clave del contenido clínico (historial, plan y adjuntos). Distinta de la de TOTP. */
  clinico: { claveCifrado: Buffer };
  /** Limitador de intentos por IP. Se desactiva solo en los tests de integración. */
  limitarIntentos: boolean;
}

export function cargarConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = esquemaEntorno.parse(env);
  if (e.CLINICAL_ENCRYPTION_KEY === e.TOTP_ENCRYPTION_KEY)
    throw new Error('CLINICAL_ENCRYPTION_KEY tiene que ser distinta de TOTP_ENCRYPTION_KEY');
  return {
    entorno: e.NODE_ENV,
    puerto: e.API_PORT,
    databaseUrl: e.DATABASE_URL,
    appUrl: e.APP_URL,
    trustProxy: e.TRUST_PROXY,
    sesion: { inactividadMin: e.SESSION_IDLE_MINUTES, absolutaHoras: e.SESSION_ABSOLUTE_HOURS },
    login: { maxIntentos: e.LOGIN_MAX_ATTEMPTS, bloqueoMin: e.LOGIN_LOCK_MINUTES },
    smtp: {
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      user: e.SMTP_USER,
      password: e.SMTP_PASSWORD,
      from: e.MAIL_FROM,
    },
    totp: { claveCifrado: Buffer.from(e.TOTP_ENCRYPTION_KEY, 'base64'), emisor: e.TOTP_ISSUER },
    clinico: { claveCifrado: Buffer.from(e.CLINICAL_ENCRYPTION_KEY, 'base64') },
    limitarIntentos: e.NODE_ENV !== 'test',
  };
}
