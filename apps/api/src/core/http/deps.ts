import type { Logger } from 'pino';
import type { Config } from '../../config/env';
import type { Db } from '../db';
import type { Geocodificador } from '../geo/geocodificador';
import type { Mailer } from '../mail/mailer';

/** Dependencias que recibe cada módulo (inyectadas en createApp, reemplazables en las pruebas). */
export interface Deps {
  db: Db;
  config: Config;
  mailer: Mailer;
  logger: Logger;
  geocodificador: Geocodificador;
  /** Hora actual en milisegundos. Solo la usa la verificación del segundo factor; los tests la controlan. */
  reloj: () => number;
}
