import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearContexto, entrarComo, limpiarUsuarios, type Cliente, type Contexto } from './helpers';

/**
 * D-045 · Profesional Líder (reemplaza a Coordinación) y Recepción. El alcance "propio" del líder
 * incluye los pacientes asignados a los integrantes de los equipos que lidera (RN-15, RF-14).
 */
let ctx: Contexto;
let admin: Cliente;
let lider: Cliente;
let integrante: Cliente;
let liderId: string;
let integranteId: string;
let pacienteDelEquipo: string;
let pacienteAjeno: string;

async function profesional(nombre: string, usuarioId: string) {
  const r = await admin.post('/api/v1/profesionales', {
    nombre,
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId,
    especialidadIds: [],
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}
async function pacienteAsignadoA(profesionalId: string | null, nombre: string) {
  const p = await admin.post('/api/v1/pacientes', {
    nombre,
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
  });
  const a = await admin.post('/api/v1/admisiones', {
    pacienteId: p.body.datos.id,
    motivo: 'Consulta ficticia',
  });
  if (profesionalId)
    expect(
      (await admin.post(`/api/v1/admisiones/${a.body.id}/asignaciones`, { profesionalId })).status,
    ).toBe(201);
  return p.body.datos.id as string;
}

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  lider = await entrarComo(ctx, 'PROFESIONAL_LIDER');
  integrante = await entrarComo(ctx, 'PROFESIONAL');
  liderId = await profesional('Líder', lider.usuarioId);
  integranteId = await profesional('Integrante', integrante.usuarioId);
  const equipo = await admin.post('/api/v1/admisiones/equipos', {
    nombre: 'Equipo ficticio',
    profesionalIds: [liderId, integranteId],
    liderId,
  });
  expect(equipo.status).toBe(201);
  pacienteDelEquipo = await pacienteAsignadoA(integranteId, 'DelEquipo');
  pacienteAjeno = await pacienteAsignadoA(null, 'Ajeno');
});

describe('D-045 · Profesional Líder y Recepción', () => {
  it('los roles se llaman "Profesional Líder" y "Recepción"; Coordinación ya no existe', async () => {
    const roles = await ctx.db.selectFrom('rol').select(['codigo', 'nombre']).execute();
    expect(roles).toEqual(
      expect.arrayContaining([
        { codigo: 'PROFESIONAL_LIDER', nombre: 'Profesional Líder' },
        { codigo: 'ADMINISTRATIVO', nombre: 'Recepción' },
      ]),
    );
    expect(roles.map((r) => r.codigo)).not.toContain('COORDINACION');
  });

  it('RN-15: el líder ve y gestiona los pacientes de su equipo, no los ajenos', async () => {
    expect((await lider.get(`/api/v1/pacientes/${pacienteDelEquipo}`)).status).toBe(200);
    expect((await lider.get(`/api/v1/pacientes/${pacienteAjeno}`)).status).toBe(404);
    const lista = await lider.get('/api/v1/pacientes');
    expect(lista.body.total).toBe(1);
    // El integrante (Profesional común) no gana alcance de equipo.
    const otro = await pacienteAsignadoA(liderId, 'DelLider');
    expect((await integrante.get(`/api/v1/pacientes/${otro}`)).status).toBe(404);
    expect((await lider.get(`/api/v1/pacientes/${otro}`)).status).toBe(200);
  });

  it('el líder lee y edita lo clínico del equipo; cada lectura queda auditada', async () => {
    const ruta = `/api/v1/pacientes/${pacienteDelEquipo}/adjuntos`;
    const nota = await integrante.post(ruta, {
      categoria: 'CLINICO',
      titulo: 'Nota de sesión',
      texto: 'Observación ficticia',
    });
    expect(nota.status).toBe(201);
    const lista = await lider.get(ruta);
    expect(lista.status).toBe(200);
    expect(lista.body.map((a: { id: string }) => a.id)).toContain(nota.body.id);
    expect(
      (await lider.post(ruta, { categoria: 'CLINICO', titulo: 'Nota del líder', texto: 'x x' }))
        .status,
    ).toBe(201);
    const lecturas = await ctx.db
      .selectFrom('evento_auditoria')
      .select('id')
      .where('accion', '=', 'LECTURA_CLINICA')
      .where('usuario_id', '=', lider.usuarioId)
      .execute();
    expect(lecturas.length).toBeGreaterThan(0);
    expect((await lider.get(`/api/v1/pacientes/${pacienteAjeno}/adjuntos`)).status).toBe(404);
  });

  it('el líder edita la ficha completa de su equipo, pero no el vínculo con usuarios; la propia, solo el contacto', async () => {
    const ficha = await lider.get(`/api/v1/profesionales/${integranteId}`);
    expect(ficha.body).toMatchObject({ completo: true, edicion: 'TOTAL' });
    expect(
      (await lider.patch(`/api/v1/profesionales/${integranteId}`, { matricula: 'MP 123' })).status,
    ).toBe(200);
    expect(
      (
        await lider.put(`/api/v1/profesionales/${integranteId}/disponibilidad`, {
          franjas: [{ diaSemana: 1, desde: '09:00', hasta: '12:00' }],
        })
      ).status,
    ).toBe(200);
    expect(
      (await lider.patch(`/api/v1/profesionales/${integranteId}`, { usuarioId: null })).status,
    ).toBe(403);
    expect((await lider.get(`/api/v1/profesionales/${liderId}`)).body.edicion).toBe('CONTACTO');
    expect(
      (await lider.put(`/api/v1/profesionales/${liderId}/disponibilidad`, { franjas: [] })).status,
    ).toBe(403);
  });

  it('15b: el Profesional ve completa solo su ficha; de los demás, datos básicos', async () => {
    const propia = await integrante.get(`/api/v1/profesionales/${integranteId}`);
    expect(propia.body).toMatchObject({ completo: true, edicion: 'CONTACTO' });
    const ajena = await integrante.get(`/api/v1/profesionales/${liderId}`);
    expect(ajena.body).toMatchObject({ completo: false, edicion: null });
    expect(ajena.body.datos).toBeUndefined();
    expect(
      (await integrante.patch(`/api/v1/profesionales/${liderId}`, { telefono: '351000' })).status,
    ).toBe(403);
  });

  it('el líder tiene que ser integrante del equipo', async () => {
    const r = await admin.post('/api/v1/admisiones/equipos', {
      nombre: 'Equipo inválido',
      profesionalIds: [integranteId],
      liderId,
    });
    expect(r.status).toBe(400);
  });
});
