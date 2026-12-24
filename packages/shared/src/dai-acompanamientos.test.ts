import { describe, expect, it } from 'vitest';
import {
  agendaDaiQuerySchema,
  corregirAcompanamientoSchema,
  registrarResultadoSchema,
} from './dai-acompanamientos';

/** Fase 2 · D3: reglas de los esquemas de acompañamientos (RN-D08, RF-D32). */
describe('RN-D08 · resultado de la jornada', () => {
  it('un resultado distinto de "realizado" exige motivo', () => {
    expect(registrarResultadoSchema.safeParse({ resultado: 'REALIZADO' }).success).toBe(true);
    expect(registrarResultadoSchema.safeParse({ resultado: 'PACIENTE_AUSENTE' }).success).toBe(
      false,
    );
    expect(
      registrarResultadoSchema.safeParse({
        resultado: 'SUSPENDIDO_INSTITUCION',
        motivoResultado: 'Acto escolar',
      }).success,
    ).toBe(true);
  });

  it('el DAI no registra su propia ausencia; la corrección sí, con motivo', () => {
    expect(registrarResultadoSchema.safeParse({ resultado: 'DAI_AUSENTE_CON_AVISO' }).success).toBe(
      false,
    );
    expect(
      corregirAcompanamientoSchema.safeParse({
        resultado: 'DAI_AUSENTE_CON_AVISO',
        motivoResultado: 'Avisó por enfermedad',
        motivo: 'Carga del Líder',
      }).success,
    ).toBe(true);
    expect(
      corregirAcompanamientoSchema.safeParse({ resultado: 'REALIZADO', motivo: '' }).success,
    ).toBe(false);
  });
});

describe('RF-D32 · período de la agenda', () => {
  it('acepta hasta 62 días y rechaza un período invertido', () => {
    expect(
      agendaDaiQuerySchema.safeParse({ desde: '2027-03-01', hasta: '2027-04-30' }).success,
    ).toBe(true);
    expect(
      agendaDaiQuerySchema.safeParse({ desde: '2027-03-01', hasta: '2027-05-15' }).success,
    ).toBe(false);
    expect(
      agendaDaiQuerySchema.safeParse({ desde: '2027-03-02', hasta: '2027-03-01' }).success,
    ).toBe(false);
  });
});
