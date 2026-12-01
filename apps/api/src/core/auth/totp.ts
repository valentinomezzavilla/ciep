import { generateSecret, generateURI, verifySync } from 'otplib';

export const PERIODO_TOTP = 30;

export const nuevoSecretoTotp = () => generateSecret();

export const uriTotp = (secreto: string, correo: string, emisor: string) =>
  generateURI({ issuer: emisor, label: correo, secret: secreto });

/**
 * Verifica un código de 6 dígitos con tolerancia de un paso (30 s) por desfase de reloj.
 * `despuesDelPaso` rechaza códigos ya usados (anti repetición). Devuelve el paso aceptado.
 */
export function verificarCodigoTotp(
  secreto: string,
  codigo: string,
  ahoraMs: number,
  despuesDelPaso?: number | null,
): { valido: true; paso: number } | { valido: false } {
  const resultado = verifySync({
    secret: secreto,
    token: codigo,
    epoch: Math.floor(ahoraMs / 1000),
    period: PERIODO_TOTP,
    epochTolerance: PERIODO_TOTP,
    ...(despuesDelPaso != null ? { afterTimeStep: despuesDelPaso } : {}),
  });
  if (resultado.valid && 'timeStep' in resultado) return { valido: true, paso: resultado.timeStep };
  return { valido: false };
}
