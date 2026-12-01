import type { ErrorApi } from '@ciep/shared';

export class ErrorDeApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
    readonly campos?: Record<string, string>,
    readonly extra?: Record<string, unknown>,
  ) {
    super(mensaje);
  }
}

let tokenCsrf: string | null = null;
export const fijarCsrf = (valor: string | null) => {
  tokenCsrf = valor;
};

type Oyente = () => void;
const oyentesSesionVencida = new Set<Oyente>();
export const alVencerLaSesion = (oyente: Oyente) => {
  oyentesSesionVencida.add(oyente);
  return () => void oyentesSesionVencida.delete(oyente);
};

/** Cliente de la API: misma origin, cookie de sesión y token CSRF en lo que modifica datos. */
export async function api<T = void>(
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ruta: string,
  cuerpo?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
  if (metodo !== 'GET' && tokenCsrf) headers['X-CSRF-Token'] = tokenCsrf;

  let respuesta: Response;
  try {
    respuesta = await fetch(`/api/v1${ruta}`, {
      method: metodo,
      credentials: 'same-origin',
      headers,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorDeApi(
      0,
      'SIN_CONEXION',
      'No hay conexión con el servidor. Probá de nuevo en unos instantes.',
    );
  }

  if (respuesta.status === 204) return undefined as T;
  const datos = (await respuesta.json().catch(() => null)) as (T & Partial<ErrorApi>) | null;
  if (!respuesta.ok) {
    const error = datos?.error;
    if (respuesta.status === 401 && error?.code === 'SESION_EXPIRADA') {
      oyentesSesionVencida.forEach((oyente) => oyente());
    }
    throw new ErrorDeApi(
      respuesta.status,
      error?.code ?? 'ERROR',
      error?.message ?? 'Ocurrió un error inesperado',
      error?.campos,
      error?.extra,
    );
  }
  return datos as T;
}
