import type { Logger } from 'pino';
import type { Config } from '../../config/env';
import type { Db } from '../db';
import type { Mailer } from '../mail/mailer';

/** Dependencias que recibe cada módulo (inyectadas en createApp, reemplazables en las pruebas). */
export interface Deps {
  db: Db;
  config: Config;
  mailer: Mailer;
  logger: Logger;
}
