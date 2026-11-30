import { describe, expect, it } from 'vitest';
import { formatearFecha, formatearFechaHora } from './fechas';

describe('fechas (AD-09, RNF-11)', () => {
  it('convierte UTC a hora de Córdoba (UTC-3)', () => {
    expect(formatearFechaHora('2026-11-30T17:05:00Z')).toBe('30/11/2026, 14:05');
  });

  it('respeta el cambio de día al convertir', () => {
    expect(formatearFecha('2026-12-01T01:30:00Z')).toBe('30/11/2026');
  });

  it('devuelve un guion si no hay valor o es inválido', () => {
    expect(formatearFechaHora(null)).toBe('—');
    expect(formatearFechaHora('no-es-fecha')).toBe('—');
  });
});
