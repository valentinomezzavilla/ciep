import { describe, expect, it } from 'vitest';
import {
  crearAsignacionSchema,
  franjaDentroDe,
  franjasSeSuperponen,
  minutosDeFranjas,
  sugerenciasQuerySchema,
} from './dai-asignaciones';

const f = (diaSemana: number, desde: string, hasta: string) => ({ diaSemana, desde, hasta });

describe('D2 · franjas de asignaciones', () => {
  it('RN-D01: una franja está dentro de la disponibilidad solo si cae entera en una franja del mismo día', () => {
    const dispo = [f(1, '08:00', '12:00'), f(3, '14:00', '18:00')];
    expect(franjaDentroDe(f(1, '09:00', '11:00'), dispo)).toBe(true);
    expect(franjaDentroDe(f(1, '08:00', '12:00'), dispo)).toBe(true);
    expect(franjaDentroDe(f(1, '11:00', '13:00'), dispo)).toBe(false);
    expect(franjaDentroDe(f(2, '09:00', '11:00'), dispo)).toBe(false);
    expect(franjaDentroDe(f(3, '13:00', '15:00'), [])).toBe(false);
  });

  it('dos franjas chocan si son del mismo día y se pisan; las contiguas no', () => {
    expect(franjasSeSuperponen(f(1, '09:00', '11:00'), f(1, '10:00', '12:00'))).toBe(true);
    expect(franjasSeSuperponen(f(1, '09:00', '11:00'), f(1, '11:00', '12:00'))).toBe(false);
    expect(franjasSeSuperponen(f(1, '09:00', '11:00'), f(2, '09:00', '11:00'))).toBe(false);
  });

  it('suma los minutos semanales del cronograma', () => {
    expect(minutosDeFranjas([f(1, '09:00', '11:00'), f(4, '14:30', '15:00')])).toBe(150);
  });

  it('RN-D03: el cronograma no admite franjas superpuestas y la justificación tiene un mínimo', () => {
    const base = {
      solicitudId: '00000000-0000-4000-8000-000000000001',
      profesionalId: '00000000-0000-4000-8000-000000000002',
      desde: '2027-03-01',
    };
    expect(
      crearAsignacionSchema.safeParse({
        ...base,
        franjas: [f(1, '09:00', '11:00'), f(1, '10:00', '12:00')],
      }).success,
    ).toBe(false);
    expect(crearAsignacionSchema.safeParse({ ...base, franjas: [] }).success).toBe(false);
    expect(
      crearAsignacionSchema.safeParse({
        ...base,
        franjas: [f(1, '09:00', '11:00')],
        justificacion: 'corta',
      }).success,
    ).toBe(false);
    expect(
      crearAsignacionSchema.safeParse({
        ...base,
        franjas: [f(1, '09:00', '11:00')],
        justificacion: '',
      }).success,
    ).toBe(true);
  });

  it('las franjas de las sugerencias llegan como JSON en la consulta', () => {
    const ok = sugerenciasQuerySchema.safeParse({
      franjas: JSON.stringify([f(2, '09:00', '10:00')]),
    });
    expect(ok.success && ok.data.franjas).toEqual([f(2, '09:00', '10:00')]);
    expect(sugerenciasQuerySchema.safeParse({ franjas: 'no-json' }).success).toBe(false);
    expect(sugerenciasQuerySchema.safeParse({}).success).toBe(true);
  });
});
