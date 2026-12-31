import { describe, expect, it } from 'vitest';
import {
  diaDeLaSemana,
  diasEntre,
  enCordoba,
  formatearFecha,
  formatearFechaHora,
  instanteCordoba,
  sumarDias,
} from './fechas';
import { horaDeMinutos, minutosDeHora } from './profesionales';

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

describe('hora de Córdoba para la agenda (Etapa 5)', () => {
  it('convierte una fecha y hora local a UTC y de vuelta', () => {
    const t = instanteCordoba('2026-12-14', '09:30');
    expect(t.toISOString()).toBe('2026-12-14T12:30:00.000Z');
    expect(enCordoba(t)).toEqual({
      fecha: '2026-12-14',
      hora: '09:30',
      minutos: 570,
      diaSemana: 1,
    });
  });

  it('cambia de día cerca de la medianoche', () => {
    expect(enCordoba('2026-12-15T02:00:00Z').fecha).toBe('2026-12-14');
    expect(instanteCordoba('2026-12-14', '23:00').toISOString()).toBe('2026-12-15T02:00:00.000Z');
  });

  it('suma días, cuenta días y calcula el día de la semana', () => {
    expect(sumarDias('2026-12-28', 7)).toBe('2027-01-04');
    expect(diasEntre('2026-12-14', '2027-01-04')).toBe(21);
    expect(diaDeLaSemana('2026-12-20')).toBe(7);
    expect(horaDeMinutos(minutosDeHora('08:05'))).toBe('08:05');
  });
});
