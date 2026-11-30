import { argon2id, hash, verify, type HashOptions } from 'argon2';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** RNF-01: hash con argon2id. En los tests se usan parámetros livianos para no demorar la suite. */
const opciones: HashOptions =
  process.env.NODE_ENV === 'test'
    ? { type: argon2id, memoryCost: 4096, timeCost: 2, parallelism: 1 }
    : { type: argon2id };

export const hashearPassword = (password: string) => hash(password, opciones);

export async function verificarPassword(digest: string, password: string): Promise<boolean> {
  try {
    return await verify(digest, password);
  } catch {
    return false;
  }
}

let hashFicticio: Promise<string> | undefined;

/**
 * Verifica contra un hash descartable para que un correo inexistente tarde lo mismo que uno real
 * (evita enumerar cuentas por tiempo de respuesta).
 */
export async function verificarFicticio(password: string): Promise<void> {
  hashFicticio ??= hashearPassword(randomBytes(16).toString('hex'));
  await verificarPassword(await hashFicticio, password);
}

export const sha256 = (valor: string) => createHash('sha256').update(valor).digest('hex');

export const tokenAleatorio = (bytes = 32) => randomBytes(bytes).toString('base64url');

export function igualesEnTiempoConstante(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}
