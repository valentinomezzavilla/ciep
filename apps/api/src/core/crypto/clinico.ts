import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifrado del contenido clínico en la aplicación (Etapa 6, D-040, D-048): texto de evolutivas,
 * informes y plan terapéutico, y texto y archivos de los adjuntos. AES-256-GCM con la clave
 * CLINICAL_ENCRYPTION_KEY, que vive fuera de la base y de los respaldos.
 *
 * Formato: versión de clave (1 byte) | iv (12) | etiqueta (16) | cifrado. El `contexto` (por ejemplo
 * `entrada:<id>:<versión>`) va como dato asociado: un contenido copiado a otra fila no se descifra.
 */
export const VERSION_CLAVE = 1;
export const SOBRECARGA_CIFRADO = 1 + 12 + 16;

export interface CifradorClinico {
  cifrar(datos: Buffer, contexto: string): Buffer;
  descifrar(datos: Buffer, contexto: string): Buffer;
  cifrarTexto(texto: string, contexto: string): Buffer;
  descifrarTexto(datos: Buffer, contexto: string): string;
  cifrarJson(valor: unknown, contexto: string): Buffer;
  descifrarJson<T>(datos: Buffer, contexto: string): T;
}

export function crearCifradorClinico(clave: Buffer): CifradorClinico {
  if (clave.length !== 32) throw new Error('La clave clínica debe ser de 32 bytes');
  const cifrar = (datos: Buffer, contexto: string) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', clave, iv);
    c.setAAD(Buffer.from(contexto, 'utf8'));
    const cuerpo = Buffer.concat([c.update(datos), c.final()]);
    return Buffer.concat([Buffer.from([VERSION_CLAVE]), iv, c.getAuthTag(), cuerpo]);
  };
  const descifrar = (datos: Buffer, contexto: string) => {
    if (datos.length < SOBRECARGA_CIFRADO || datos[0] !== VERSION_CLAVE)
      throw new Error('Contenido clínico con formato o versión de clave desconocidos');
    const d = createDecipheriv('aes-256-gcm', clave, datos.subarray(1, 13));
    d.setAAD(Buffer.from(contexto, 'utf8'));
    d.setAuthTag(datos.subarray(13, SOBRECARGA_CIFRADO));
    return Buffer.concat([d.update(datos.subarray(SOBRECARGA_CIFRADO)), d.final()]);
  };
  return {
    cifrar,
    descifrar,
    cifrarTexto: (texto, contexto) => cifrar(Buffer.from(texto, 'utf8'), contexto),
    descifrarTexto: (datos, contexto) => descifrar(datos, contexto).toString('utf8'),
    cifrarJson: (valor, contexto) => cifrar(Buffer.from(JSON.stringify(valor), 'utf8'), contexto),
    descifrarJson: <T>(datos: Buffer, contexto: string) =>
      JSON.parse(descifrar(datos, contexto).toString('utf8')) as T,
  };
}
