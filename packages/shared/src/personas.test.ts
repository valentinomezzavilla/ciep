import { describe, expect, it } from 'vitest';
import { crearPacienteSchema } from './pacientes';
import { crearFinanciadorSchema } from './financiadores';
import { franjaSchema, reemplazarDisponibilidadSchema } from './profesionales';
import { normalizarDocumento, personaCrearSchema } from './personas';

describe('RF-28 · normalización del documento', () => {
  it('quita puntos, guiones y espacios y pasa a mayúsculas', () => {
    expect(normalizarDocumento('30.123.456')).toBe('30123456');
    expect(normalizarDocumento(' ab-12 345 ')).toBe('AB12345');
  });
});

describe('esquema de persona', () => {
  const base = { nombre: 'Ana', apellido: 'Ficticia' };

  it('trata los campos vacíos de un formulario como no informados', () => {
    const r = personaCrearSchema.parse({
      ...base,
      documentoTipo: '',
      documentoNumero: '',
      email: '',
      telefono: '  ',
    });
    expect(r.documentoTipo).toBeNull();
    expect(r.documentoNumero).toBeNull();
    expect(r.email).toBeNull();
    expect(r.telefono).toBeNull();
  });

  it('exige tipo y número de documento juntos', () => {
    expect(personaCrearSchema.safeParse({ ...base, documentoTipo: 'DNI' }).success).toBe(false);
    expect(personaCrearSchema.safeParse({ ...base, documentoNumero: '30123456' }).success).toBe(
      false,
    );
    expect(
      personaCrearSchema.safeParse({ ...base, documentoTipo: 'DNI', documentoNumero: '30.123.456' })
        .success,
    ).toBe(true);
  });

  it('rechaza fechas de nacimiento futuras o anteriores a 1900', () => {
    expect(personaCrearSchema.safeParse({ ...base, fechaNacimiento: '2999-01-01' }).success).toBe(
      false,
    );
    expect(personaCrearSchema.safeParse({ ...base, fechaNacimiento: '1899-12-31' }).success).toBe(
      false,
    );
    expect(personaCrearSchema.safeParse({ ...base, fechaNacimiento: '2010-05-05' }).success).toBe(
      true,
    );
  });

  it('el alta de paciente trae confirmarDuplicado en falso por defecto', () => {
    expect(crearPacienteSchema.parse(base).confirmarDuplicado).toBe(false);
  });
});

describe('RF-11 · franjas de disponibilidad', () => {
  it('valida el formato HH:MM y el orden', () => {
    expect(franjaSchema.safeParse({ diaSemana: 1, desde: '09:00', hasta: '12:30' }).success).toBe(
      true,
    );
    expect(franjaSchema.safeParse({ diaSemana: 1, desde: '9:00', hasta: '12:30' }).success).toBe(
      false,
    );
    expect(franjaSchema.safeParse({ diaSemana: 1, desde: '12:00', hasta: '12:00' }).success).toBe(
      false,
    );
    expect(franjaSchema.safeParse({ diaSemana: 0, desde: '09:00', hasta: '10:00' }).success).toBe(
      false,
    );
  });

  it('rechaza superposiciones del mismo día pero admite franjas contiguas o de otros días', () => {
    const f = (diaSemana: number, desde: string, hasta: string) => ({ diaSemana, desde, hasta });
    expect(
      reemplazarDisponibilidadSchema.safeParse({
        franjas: [f(1, '09:00', '12:00'), f(1, '11:00', '13:00')],
      }).success,
    ).toBe(false);
    expect(
      reemplazarDisponibilidadSchema.safeParse({
        franjas: [f(1, '09:00', '12:00'), f(1, '12:00', '13:00'), f(2, '09:00', '12:00')],
      }).success,
    ).toBe(true);
  });
});

describe('financiador', () => {
  it('normaliza el CUIT y exige 11 dígitos', () => {
    expect(
      crearFinanciadorSchema.parse({
        nombre: 'OS Ficticia',
        tipo: 'OBRA_SOCIAL',
        cuit: '30-71234567-8',
      }).cuit,
    ).toBe('30712345678');
    expect(
      crearFinanciadorSchema.safeParse({ nombre: 'OS Ficticia', tipo: 'OBRA_SOCIAL', cuit: '123' })
        .success,
    ).toBe(false);
  });
});
