import { pino, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import type { Config } from '../../config/env';

/**
 * Logs estructurados sin datos clínicos ni personales (A11, RNF-04):
 * solo método, ruta sin query, código de estado y duración. Nunca cuerpos, cookies ni cabeceras.
 */
export function crearLogger(config: Pick<Config, 'entorno'>): Logger {
  return pino({
    level: config.entorno === 'test' ? 'silent' : 'info',
    redact: ['req.headers', 'res.headers'],
  });
}

export function logDePeticiones(logger: Logger) {
  return pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url?.endsWith('/health') ?? false },
    serializers: {
      req: (req) => ({ method: req.method, url: String(req.url ?? '').split('?')[0] }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  });
}
