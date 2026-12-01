import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Cifrado AES-256-GCM de secretos que se guardan en la base (secretos TOTP, A10).
 * Formato: base64(iv[12] | etiqueta[16] | cifrado). La clave vive fuera de la base (TOTP_ENCRYPTION_KEY).
 */
export function cifrar(texto: string, clave: Buffer): string {
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', clave, iv);
  const cifrado = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
  return Buffer.concat([iv, cifrador.getAuthTag(), cifrado]).toString('base64');
}

export function descifrar(valor: string, clave: Buffer): string {
  const bytes = Buffer.from(valor, 'base64');
  const decifrador = createDecipheriv('aes-256-gcm', clave, bytes.subarray(0, 12));
  decifrador.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decifrador.update(bytes.subarray(28)), decifrador.final()]).toString(
    'utf8',
  );
}
