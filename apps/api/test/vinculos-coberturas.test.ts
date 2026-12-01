import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearContexto, entrarComo, limpiarUsuarios, type Cliente, type Contexto } from './helpers';

let ctx: Contexto;
let admin: Cliente;
let recep: Cliente;
let pacienteId: string;

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  const p = await recep.post('/api/v1/pacientes', {
    nombre: 'Lucas',
    apellido: 'Ficticio',
    documentoTipo: 'DNI',
    documentoNumero: '50123456',
    fechaNacimiento: '2018-03-03',
  });
  pacienteId = p.body.datos.id;
});

const base = () => `/api/v1/pacientes/${pacienteId}`;
const madre = (extra: Record<string, unknown> = {}) => ({
  tipoVinculo: 'MADRE',
  esResponsableLegal: true,
  esResponsablePago: true,
  accedePortal: true,
  recibeAvisos: true,
  desde: '2026-01-01',
  persona: {
    nombre: 'María',
    apellido: 'Ficticia',
    documentoTipo: 'DNI',
    documentoNumero: '25.111.222',
    telefono: '351 555 0303',
    email: 'maria.f@ciep.example',
  },
  ...extra,
});

describe('A2 · RF-21 · vínculos persona–paciente', () => {
  it('vincula una persona nueva como responsable legal y de pago, con marcas y vigencia', async () => {
    const res = await recep.post(`${base()}/vinculos`, madre());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      tipoVinculo: 'MADRE',
      esResponsableLegal: true,
      esResponsablePago: true,
      accedePortal: true,
      recibeAvisos: true,
      desde: '2026-01-01',
      hasta: null,
      vigente: true,
      persona: { nombre: 'María', documentoNumero: '25111222', telefono: '351 555 0303' },
    });
    const ficha = (await recep.get(base())).body;
    expect(ficha.tieneResponsableLegalVigente).toBe(true);
    expect(ficha.vinculos).toHaveLength(1);
  });

  it('las marcas son independientes: un tutor puede ser responsable legal sin serlo de pago', async () => {
    const res = await recep.post(
      `${base()}/vinculos`,
      madre({
        tipoVinculo: 'TUTOR',
        esResponsablePago: false,
        accedePortal: false,
        recibeAvisos: false,
      }),
    );
    expect(res.body).toMatchObject({
      esResponsableLegal: true,
      esResponsablePago: false,
      accedePortal: false,
      recibeAvisos: false,
    });
  });

  it('por defecto las marcas son falsas y la vigencia arranca hoy', async () => {
    const res = await recep.post(`${base()}/vinculos`, {
      tipoVinculo: 'HERMANO',
      persona: { nombre: 'Hugo', apellido: 'Ficticio' },
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      esResponsableLegal: false,
      esResponsablePago: false,
      vigente: true,
    });
    expect(res.body.desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((await recep.get(base())).body.tieneResponsableLegalVigente).toBe(false);
  });

  it('reutiliza a una persona existente (la misma persona puede ser responsable de varios hermanos)', async () => {
    const hermano = await recep.post('/api/v1/pacientes', {
      nombre: 'Tomás',
      apellido: 'Ficticio',
      documentoTipo: 'DNI',
      documentoNumero: '51999888',
    });
    const primero = await recep.post(`${base()}/vinculos`, madre());
    const personaId = primero.body.persona.id;
    const segundo = await recep.post(`/api/v1/pacientes/${hermano.body.datos.id}/vinculos`, {
      personaId,
      tipoVinculo: 'MADRE',
      esResponsableLegal: true,
    });
    expect(segundo.status).toBe(201);
    expect(segundo.body.persona.id).toBe(personaId);
    expect(
      await ctx.db
        .selectFrom('persona')
        .select('id')
        .where('documento_numero', '=', '25111222')
        .execute(),
    ).toHaveLength(1);
  });

  it('avisa si la persona nueva ya existe por documento y deja confirmar', async () => {
    const primero = await recep.post(`${base()}/vinculos`, madre());
    const otro = await recep.post('/api/v1/pacientes', {
      nombre: 'Tomás',
      apellido: 'Ficticio',
      documentoTipo: 'DNI',
      documentoNumero: '51999888',
    });
    const url = `/api/v1/pacientes/${otro.body.datos.id}/vinculos`;
    const dup = await recep.post(url, madre());
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PERSONA_EXISTENTE');
    expect(dup.body.error.extra.candidatos[0]).toMatchObject({
      id: primero.body.persona.id,
      apellido: 'Ficticia',
    });
    expect(Object.keys(dup.body.error.extra.candidatos[0])).not.toContain('telefono');
    expect((await recep.post(url, madre({ confirmarDuplicado: true }))).status).toBe(201);
  });

  it('exige elegir una persona existente o cargar una nueva, pero no ambas', async () => {
    expect((await recep.post(`${base()}/vinculos`, { tipoVinculo: 'MADRE' })).status).toBe(400);
    expect(
      (
        await recep.post(
          `${base()}/vinculos`,
          madre({ personaId: '55555555-5555-4555-8555-555555555555' }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await recep.post(`${base()}/vinculos`, {
          tipoVinculo: 'MADRE',
          personaId: '55555555-5555-4555-8555-555555555555',
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await recep.post(`${base()}/vinculos`, {
          tipoVinculo: 'BISABUELO',
          persona: { nombre: 'A', apellido: 'B' },
        })
      ).status,
    ).toBe(400);
  });

  it('el paciente no puede vincularse consigo mismo, y la base también lo impide', async () => {
    const res = await recep.post(`${base()}/vinculos`, {
      tipoVinculo: 'OTRO',
      personaId: pacienteId,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VINCULO_CONSIGO_MISMO');
    const error = await ctx.db
      .insertInto('vinculo_paciente')
      .values({
        paciente_id: pacienteId,
        persona_id: pacienteId,
        tipo_vinculo: 'OTRO',
        desde: '2026-01-01',
      })
      .execute()
      .catch((e: unknown) => e);
    expect((error as { code?: string }).code).toBe('23514');
  });

  it('la misma persona no puede tener dos vínculos que se superpongan con el mismo paciente', async () => {
    const primero = await recep.post(`${base()}/vinculos`, madre());
    const dup = await recep.post(`${base()}/vinculos`, {
      personaId: primero.body.persona.id,
      tipoVinculo: 'TUTOR',
      desde: '2026-06-01',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('VINCULO_SUPERPUESTO');
  });

  it('edita marcas y el contacto de la persona vinculada, y audita solo nombres de campos', async () => {
    const v = await recep.post(`${base()}/vinculos`, madre());
    const res = await recep.patch(`${base()}/vinculos/${v.body.id}`, {
      esResponsablePago: false,
      recibeAvisos: false,
      persona: { telefono: '351 777 8888' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      esResponsablePago: false,
      recibeAvisos: false,
      esResponsableLegal: true,
    });
    expect(res.body.persona.telefono).toBe('351 777 8888');
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'VINCULO_EDITADO')
      .where('paciente_id', '=', pacienteId)
      .executeTakeFirstOrThrow();
    expect(evento.detalle).toEqual({
      campos: ['esResponsablePago', 'recibeAvisos'],
      camposPersona: ['telefono'],
    });
    expect(JSON.stringify(evento.detalle)).not.toContain('777');
    expect((await recep.patch(`${base()}/vinculos/${v.body.id}`, {})).status).toBe(400);
  });

  it('finalizar el vínculo no lo borra: deja de estar vigente y deja de contar como responsable', async () => {
    const v = await recep.post(`${base()}/vinculos`, madre());
    const res = await recep.post(`${base()}/vinculos/${v.body.id}/finalizar`, {
      hasta: '2026-02-01',
    });
    expect(res.body).toMatchObject({ hasta: '2026-02-01', vigente: false });
    const ficha = (await recep.get(base())).body;
    expect(ficha.vinculos).toHaveLength(1);
    expect(ficha.tieneResponsableLegalVigente).toBe(false);
    expect((await recep.post(`${base()}/vinculos/${v.body.id}/finalizar`, {})).status).toBe(409);
    expect(
      (await recep.post(`${base()}/vinculos/66666666-6666-4666-8666-666666666666/finalizar`, {}))
        .status,
    ).toBe(404);
    // Un fin anterior al inicio no es válido.
    const v2 = await recep.post(`${base()}/vinculos`, {
      tipoVinculo: 'PADRE',
      persona: { nombre: 'Pedro', apellido: 'Ficticio' },
      desde: '2026-03-01',
    });
    expect(
      (await recep.post(`${base()}/vinculos/${v2.body.id}/finalizar`, { hasta: '2026-01-01' }))
        .status,
    ).toBe(400);
  });

  it('un vínculo finalizado permite volver a vincular a la misma persona después', async () => {
    const v = await recep.post(`${base()}/vinculos`, madre());
    await recep.post(`${base()}/vinculos/${v.body.id}/finalizar`, { hasta: '2026-02-01' });
    const otra = await recep.post(`${base()}/vinculos`, {
      personaId: v.body.persona.id,
      tipoVinculo: 'TUTOR',
      desde: '2026-03-01',
    });
    expect(otra.status).toBe(201);
    expect((await recep.get(base())).body.vinculos).toHaveLength(2);
  });

  it('busca personas para vincular con el mínimo dato y no con menos de 3 letras', async () => {
    await recep.post(`${base()}/vinculos`, madre());
    const res = await recep.get('/api/v1/pacientes/personas/buscar?q=maría');
    expect(res.body.map((p: { apellido: string }) => p.apellido)).toContain('Ficticia');
    expect(Object.keys(res.body[0]).sort()).toEqual([
      'apellido',
      'documentoNumero',
      'documentoTipo',
      'id',
      'nombre',
    ]);
    expect((await recep.get('/api/v1/pacientes/personas/buscar?q=ma')).status).toBe(400);
    expect((await recep.get('/api/v1/pacientes/personas/buscar?q=25.111')).body).toHaveLength(1);
    const dir = await entrarComo(ctx, 'DIRECCION');
    expect((await dir.get('/api/v1/pacientes/personas/buscar?q=maría')).status).toBe(403);
  });

  it('Dirección ve los vínculos pero no los modifica', async () => {
    const dir = await entrarComo(ctx, 'DIRECCION');
    expect((await dir.get(base())).body.vinculos).toEqual([]);
    expect((await dir.post(`${base()}/vinculos`, madre())).status).toBe(403);
  });
});

describe('A5 · financiadores', () => {
  it('trae "Particular" como parte del sistema y no se puede renombrar ni desactivar', async () => {
    const lista = (await recep.get('/api/v1/financiadores')).body;
    const particular = lista.find((f: { nombre: string }) => f.nombre === 'Particular');
    expect(particular).toMatchObject({ tipo: 'PARTICULAR', esSistema: true, activo: true });
    expect(
      (await admin.patch(`/api/v1/financiadores/${particular.id}`, { nombre: 'Otro' })).status,
    ).toBe(400);
    expect((await admin.post(`/api/v1/financiadores/${particular.id}/desactivar`)).status).toBe(
      400,
    );
    expect(
      (await admin.patch(`/api/v1/financiadores/${particular.id}`, { cuit: '30-12345678-9' }))
        .status,
    ).toBe(200);
  });

  it('crea, edita, desactiva y reactiva financiadores; valida nombre único y CUIT', async () => {
    const a = await admin.post('/api/v1/financiadores', {
      nombre: 'Obra Social Ficticia',
      tipo: 'OBRA_SOCIAL',
      cuit: '30-71234567-8',
    });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ cuit: '30712345678', activo: true, esSistema: false });
    expect(
      (
        await admin.post('/api/v1/financiadores', {
          nombre: 'obra social FICTICIA',
          tipo: 'PREPAGA',
        })
      ).status,
    ).toBe(409);
    expect(
      (await admin.post('/api/v1/financiadores', { nombre: 'Otra', tipo: 'PREPAGA', cuit: '123' }))
        .status,
    ).toBe(400);
    expect(
      (await admin.post('/api/v1/financiadores', { nombre: 'Otra', tipo: 'INVENTADO' })).status,
    ).toBe(400);
    expect(
      (await admin.patch(`/api/v1/financiadores/${a.body.id}`, { tipo: 'PREPAGA' })).body.tipo,
    ).toBe('PREPAGA');
    expect((await admin.post(`/api/v1/financiadores/${a.body.id}/desactivar`)).body.activo).toBe(
      false,
    );
    expect(
      (await recep.get('/api/v1/financiadores')).body.some(
        (f: { id: string }) => f.id === a.body.id,
      ),
    ).toBe(false);
    expect(
      (await recep.get('/api/v1/financiadores?todos=1')).body.some(
        (f: { id: string }) => f.id === a.body.id,
      ),
    ).toBe(true);
    expect((await admin.post(`/api/v1/financiadores/${a.body.id}/reactivar`)).body.activo).toBe(
      true,
    );
  });

  it('Recepción ve el catálogo pero no lo modifica; Coordinación crea y edita pero no desactiva', async () => {
    expect(
      (await recep.post('/api/v1/financiadores', { nombre: 'X Salud', tipo: 'PREPAGA' })).status,
    ).toBe(403);
    const coord = await entrarComo(ctx, 'COORDINACION');
    const f = await coord.post('/api/v1/financiadores', { nombre: 'X Salud', tipo: 'PREPAGA' });
    expect(f.status).toBe(201);
    expect(
      (await coord.patch(`/api/v1/financiadores/${f.body.id}`, { cuit: '30712345678' })).status,
    ).toBe(200);
    expect((await coord.post(`/api/v1/financiadores/${f.body.id}/desactivar`)).status).toBe(403);
  });
});

describe('A5 · RF-20 · coberturas con vigencia', () => {
  async function financiador(nombre = 'Obra Social Ficticia', tipo = 'OBRA_SOCIAL') {
    return (await admin.post('/api/v1/financiadores', { nombre, tipo })).body.id as string;
  }

  it('registra la cobertura con plan, afiliado y vigencia, y la marca vigente', async () => {
    const os = await financiador();
    const res = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      plan: 'Plan 210',
      numeroAfiliado: '0123456/01',
      vigenteDesde: '2026-01-01',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      financiador: { id: os, nombre: 'Obra Social Ficticia', tipo: 'OBRA_SOCIAL' },
      plan: 'Plan 210',
      numeroAfiliado: '0123456/01',
      vigenteDesde: '2026-01-01',
      vigenteHasta: null,
      vigente: true,
    });
    expect((await recep.get(base())).body.coberturas).toHaveLength(1);
  });

  it('una cobertura ya vencida no figura como vigente y una futura tampoco', async () => {
    const os = await financiador();
    const vencida = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2020-01-01',
      vigenteHasta: '2020-12-31',
    });
    const futura = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2999-01-01',
    });
    expect(vencida.body.vigente).toBe(false);
    expect(futura.body.vigente).toBe(false);
  });

  it('no admite dos coberturas del mismo financiador que se superpongan', async () => {
    const os = await financiador();
    await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2026-01-01',
      vigenteHasta: '2026-06-30',
    });
    const solapa = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2026-06-01',
    });
    expect(solapa.status).toBe(409);
    expect(solapa.body.error.code).toBe('COBERTURA_SUPERPUESTA');
    // Contigua o posterior: sí.
    expect(
      (await recep.post(`${base()}/coberturas`, { financiadorId: os, vigenteDesde: '2026-07-01' }))
        .status,
    ).toBe(201);
  });

  it('puede tener coberturas simultáneas de financiadores distintos (obra social y particular)', async () => {
    const os = await financiador();
    const particular = (await recep.get('/api/v1/financiadores')).body.find(
      (f: { nombre: string }) => f.nombre === 'Particular',
    ).id;
    expect(
      (await recep.post(`${base()}/coberturas`, { financiadorId: os, vigenteDesde: '2026-01-01' }))
        .status,
    ).toBe(201);
    expect(
      (
        await recep.post(`${base()}/coberturas`, {
          financiadorId: particular,
          vigenteDesde: '2026-01-01',
        })
      ).status,
    ).toBe(201);
  });

  it('la base también impide la superposición', async () => {
    const os = await financiador();
    await ctx.db
      .insertInto('cobertura_paciente')
      .values({
        paciente_id: pacienteId,
        financiador_id: os,
        vigente_desde: '2026-01-01',
        vigente_hasta: '2026-12-31',
      })
      .execute();
    const error = await ctx.db
      .insertInto('cobertura_paciente')
      .values({ paciente_id: pacienteId, financiador_id: os, vigente_desde: '2026-12-31' })
      .execute()
      .catch((e: unknown) => e);
    expect((error as { code?: string }).code).toBe('23P01');
  });

  it('valida financiador (existente y activo) y orden de las fechas', async () => {
    const os = await financiador();
    expect(
      (
        await recep.post(`${base()}/coberturas`, {
          financiadorId: '77777777-7777-4777-8777-777777777777',
          vigenteDesde: '2026-01-01',
        })
      ).status,
    ).toBe(400);
    await admin.post(`/api/v1/financiadores/${os}/desactivar`);
    const inactivo = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2026-01-01',
    });
    expect(inactivo.status).toBe(400);
    expect(inactivo.body.error.code).toBe('FINANCIADOR_INACTIVO');
    await admin.post(`/api/v1/financiadores/${os}/reactivar`);
    expect(
      (
        await recep.post(`${base()}/coberturas`, {
          financiadorId: os,
          vigenteDesde: '2026-05-01',
          vigenteHasta: '2026-04-01',
        })
      ).status,
    ).toBe(400);
    expect((await recep.post(`${base()}/coberturas`, { financiadorId: os })).status).toBe(400);
  });

  it('edita la cobertura y revalida la superposición', async () => {
    const os = await financiador();
    const a = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2026-01-01',
      vigenteHasta: '2026-03-31',
    });
    await recep.post(`${base()}/coberturas`, { financiadorId: os, vigenteDesde: '2026-04-01' });
    const ok = await recep.patch(`${base()}/coberturas/${a.body.id}`, {
      plan: 'Plan 310',
      numeroAfiliado: '999',
    });
    expect(ok.body).toMatchObject({ plan: 'Plan 310', numeroAfiliado: '999' });
    const choca = await recep.patch(`${base()}/coberturas/${a.body.id}`, {
      vigenteHasta: '2026-05-01',
    });
    expect(choca.status).toBe(409);
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'COBERTURA_EDITADA')
      .where('paciente_id', '=', pacienteId)
      .executeTakeFirstOrThrow();
    expect(evento.detalle).toEqual({ campos: ['plan', 'numeroAfiliado'] });
    expect(JSON.stringify(evento.detalle)).not.toContain('999');
  });

  it('finalizar la cobertura no la borra y habilita una nueva del mismo financiador', async () => {
    const os = await financiador();
    const a = await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      vigenteDesde: '2026-01-01',
    });
    const fin = await recep.post(`${base()}/coberturas/${a.body.id}/finalizar`, {
      hasta: '2026-02-28',
    });
    expect(fin.body).toMatchObject({ vigenteHasta: '2026-02-28', vigente: false });
    expect(
      (
        await recep.post(`${base()}/coberturas`, {
          financiadorId: os,
          vigenteDesde: '2026-03-01',
          numeroAfiliado: 'nuevo',
        })
      ).status,
    ).toBe(201);
    expect((await recep.get(base())).body.coberturas).toHaveLength(2);
    expect(
      (await recep.post(`${base()}/coberturas/${a.body.id}/finalizar`, { hasta: '2025-01-01' }))
        .status,
    ).toBe(400);
    expect(await ctx.db.selectFrom('cobertura_paciente').select('id').execute()).toHaveLength(2);
  });

  it('el número de afiliado no aparece en listados ni en la auditoría', async () => {
    const os = await financiador();
    await recep.post(`${base()}/coberturas`, {
      financiadorId: os,
      numeroAfiliado: 'AFIL-SECRETO-1',
      vigenteDesde: '2026-01-01',
    });
    expect(JSON.stringify((await recep.get('/api/v1/pacientes')).body)).not.toContain(
      'AFIL-SECRETO',
    );
    const eventos = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('paciente_id', '=', pacienteId)
      .execute();
    expect(JSON.stringify(eventos)).not.toContain('AFIL-SECRETO');
  });
});
