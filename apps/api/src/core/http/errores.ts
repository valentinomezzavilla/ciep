import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import type { ZodError, ZodType } from 'zod';

export class ErrorApp extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
    readonly campos?: Record<string, string>,
    /** Datos adicionales para el cliente (p. ej. los posibles duplicados de un paciente). */
    readonly extra?: Record<string, unknown>,
  ) {
    super(mensaje);
  }
}

export const noAutenticado = (
  codigo = 'NO_AUTENTICADO',
  mensaje = 'Iniciá sesión para continuar',
) => new ErrorApp(401, codigo, mensaje);
export const prohibido = (codigo = 'PROHIBIDO', mensaje = 'No tenés permiso para esta acción') =>
  new ErrorApp(403, codigo, mensaje);
export const noEncontrado = (mensaje = 'No se encontró el recurso') =>
  new ErrorApp(404, 'NO_ENCONTRADO', mensaje);

function camposDeZod(error: ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const issue of error.issues) {
    const clave = issue.path.join('.') || '_';
    campos[clave] ??= issue.message;
  }
  return campos;
}

/** Valida con zod y lanza un error 400 con un mensaje por campo. */
export function validar<T>(esquema: ZodType<T>, datos: unknown): T {
  const resultado = esquema.safeParse(datos);
  if (!resultado.success) {
    throw new ErrorApp(
      400,
      'VALIDACION',
      'Revisá los datos ingresados',
      camposDeZod(resultado.error),
    );
  }
  return resultado.data;
}

export const rutaNoEncontrada: RequestHandler = (_req, _res, next) => {
  next(noEncontrado('Ruta inexistente'));
};

/** Manejo central de errores. Nunca devuelve ni registra el cuerpo de la petición (RNF-04). */
export function manejarErrores(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    if (err instanceof ErrorApp) {
      res.status(err.estado).json({
        error: { code: err.codigo, message: err.message, campos: err.campos, extra: err.extra },
      });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({
        error: {
          code: 'CUERPO_DEMASIADO_GRANDE',
          message: 'Lo enviado supera el tamaño permitido',
        },
      });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res
        .status(400)
        .json({ error: { code: 'JSON_INVALIDO', message: 'El cuerpo no es un JSON válido' } });
      return;
    }
    logger.error(
      { err: { name: err?.name, message: err?.message }, ruta: req.path },
      'error no controlado',
    );
    res.status(500).json({
      error: { code: 'ERROR_INTERNO', message: 'Ocurrió un error inesperado. Probá de nuevo.' },
    });
  };
}
