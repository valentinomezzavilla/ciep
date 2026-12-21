import { describe, expect, it } from 'vitest';
import { estadoDai, listarDaiQuerySchema } from './dai';

describe('RN-D05 · estado calculado del DAI', () => {
  const activo = { activo: true, minutosDisponibles: 600 };
  it('inactivo manda sobre cualquier carga', () => {
    expect(estadoDai({ ...activo, activo: false, minutosAsignados: 0 })).toBe('INACTIVO');
  });
  it('sin asignaciones está disponible, aunque no haya cargado franjas', () => {
    expect(estadoDai({ ...activo, minutosAsignados: 0 })).toBe('DISPONIBLE');
    expect(estadoDai({ activo: true, minutosDisponibles: 0, minutosAsignados: 0 })).toBe(
      'DISPONIBLE',
    );
  });
  it('con franjas libres está parcialmente asignado; sin ellas, asignado', () => {
    expect(estadoDai({ ...activo, minutosAsignados: 300 })).toBe('PARCIAL');
    expect(estadoDai({ ...activo, minutosAsignados: 600 })).toBe('ASIGNADO');
    // Asignado por encima de su disponibilidad (confirmado con justificación, RN-D03).
    expect(estadoDai({ ...activo, minutosAsignados: 700 })).toBe('ASIGNADO');
  });
});

describe('RF-D05 · filtros del directorio', () => {
  it('pide el día para buscar por horario y valida los rangos', () => {
    expect(listarDaiQuerySchema.safeParse({ desde: '09:00' }).success).toBe(false);
    expect(
      listarDaiQuerySchema.safeParse({ diaSemana: '1', desde: '10:00', hasta: '09:00' }).success,
    ).toBe(false);
    expect(listarDaiQuerySchema.safeParse({ edadMin: '50', edadMax: '30' }).success).toBe(false);
    expect(listarDaiQuerySchema.parse({ diaSemana: '2', desde: '09:00' })).toMatchObject({
      diaSemana: 2,
      pagina: 1,
    });
  });
});
