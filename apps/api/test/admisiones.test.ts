import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearContexto, entrarComo, limpiarUsuarios, type Cliente, type Contexto } from './helpers';
let ctx: Contexto;
let admin: Cliente;
let profesional: Cliente;
let pacienteId: string;
let admisionId: string;
let profesionalId: string;
const base = '/api/v1/admisiones';
beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  profesional = await entrarComo(ctx, 'PROFESIONAL');
  const p = await admin.post('/api/v1/pacientes', {
    nombre: 'Paciente',
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
  });
  expect(p.status).toBe(201);
  pacienteId = p.body.datos.id;
  const pr = await admin.post('/api/v1/profesionales', {
    nombre: 'Profesional',
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId: profesional.usuarioId,
    especialidadIds: [],
  });
  expect(pr.status).toBe(201);
  profesionalId = pr.body.id;
  const a = await admin.post(base, { pacienteId, motivo: 'Consulta de prueba' });
  expect(a.status).toBe(201);
  admisionId = a.body.id;
});
const estado = (s: string, extra = {}) =>
  admin.post(`${base}/${admisionId}/estado`, { estado: s, motivo: 'Cambio de prueba', ...extra });
// D-043: el consentimiento se registra como adjunto del paciente de categoría CONSENTIMIENTO.
const consentimiento = (
  extra: {
    firmanteId?: string;
    hasta?: string;
    archivo?: { nombre: string; contenido: string };
  } = {},
) =>
  admin.post(`/api/v1/pacientes/${pacienteId}/adjuntos`, {
    categoria: 'CONSENTIMIENTO',
    titulo: 'Consentimiento de tratamiento',
    archivo: extra.archivo ?? {
      nombre: 'consentimiento.pdf',
      contenido: Buffer.from('%PDF-1.4\nDocumento ficticio').toString('base64'),
    },
    consentimiento: {
      tipo: 'Tratamiento',
      firmanteId: extra.firmanteId ?? pacienteId,
      desde: '2020-01-01',
      hasta: extra.hasta,
    },
  });
describe('Etapa 4 · RF-23 a RF-27, RF-14 y RN-10 a RN-12, RN-15, RN-22', () => {
  it('RF-27: asigna un equipo completo de forma atómica y activa el caseload', async () => {
    const equipo = await admin.post(`${base}/equipos`, {
      nombre: 'Equipo ficticio',
      profesionalIds: [profesionalId],
    });
    expect(equipo.status).toBe(201);
    expect(
      (await admin.post(`${base}/${admisionId}/asignar-equipo`, { equipoId: equipo.body.id }))
        .status,
    ).toBe(204);
    const lista = await profesional.get(`${base}/caseload/${profesionalId}`);
    expect(lista.status).toBe(200);
    expect(lista.body[0]).toMatchObject({ pacienteId, equipoId: equipo.body.id });
    expect(
      (await admin.post(`${base}/${admisionId}/asignar-equipo`, { equipoId: equipo.body.id }))
        .status,
    ).toBe(409);
    expect((await admin.get(`${base}/${admisionId}`)).body.asignaciones).toHaveLength(1);
  });
  it('RN-22: prioridad y fecha ordenan una espera con varios pacientes, sin perder la antigüedad al repriorizar', async () => {
    await estado('LISTA_ESPERA', { prioridad: 3 });
    const p = await admin.post('/api/v1/pacientes', {
      nombre: 'Otra',
      apellido: 'Ficticia',
      fechaNacimiento: '1990-01-01',
    });
    const segunda = await admin.post(base, {
      pacienteId: p.body.datos.id,
      motivo: 'Consulta ficticia',
    });
    await admin.post(`${base}/${segunda.body.id}/estado`, {
      estado: 'LISTA_ESPERA',
      prioridad: 3,
      motivo: 'Espera ficticia',
    });
    const inicial = await admin.get(`${base}?espera=1`);
    expect(inicial.body.map((a: { id: string }) => a.id)).toEqual([admisionId, segunda.body.id]);
    const desde = inicial.body[1].esperaDesde;
    expect(
      (await admin.patch(`${base}/${segunda.body.id}/prioridad`, { prioridad: 1 })).status,
    ).toBe(204);
    const nueva = await admin.get(`${base}?espera=1`);
    expect(nueva.body[0]).toMatchObject({ id: segunda.body.id, esperaDesde: desde });
  });
  it('RN-11: un menor con responsable legal y consentimiento firmado puede ingresar', async () => {
    await admin.patch(`/api/v1/pacientes/${pacienteId}`, { fechaNacimiento: '2020-01-01' });
    const v = await admin.post(`/api/v1/pacientes/${pacienteId}/vinculos`, {
      persona: { nombre: 'Madre', apellido: 'Ficticia', fechaNacimiento: '1980-01-01' },
      tipoVinculo: 'MADRE',
      esResponsableLegal: true,
      desde: '2020-01-01',
    });
    expect(v.status).toBe(201);
    const firmantes = await admin.get(`/api/v1/pacientes/${pacienteId}/firmantes`);
    expect(firmantes.body).toHaveLength(2);
    expect(
      (
        await consentimiento({
          firmanteId: firmantes.body.find((f: { id: string }) => f.id !== pacienteId).id,
        })
      ).status,
    ).toBe(201);
    await admin.post(`${base}/${admisionId}/asignaciones`, { profesionalId });
    await admin.post(`${base}/${admisionId}/plan-inicial`, {
      contenido: 'Plan ficticio del menor',
    });
    await estado('EVALUACION');
    expect((await estado('INGRESO')).status).toBe(204);
  });
  it('rechaza adjuntos falsos y no expone los de otro paciente', async () => {
    expect(
      (
        await consentimiento({
          archivo: {
            nombre: 'falso.pdf',
            contenido: Buffer.from('No es PDF').toString('base64'),
          },
        })
      ).status,
    ).toBe(400);
    const c = await consentimiento();
    expect(c.status).toBe(201);
    const p = await admin.post('/api/v1/pacientes', { nombre: 'Otra', apellido: 'Ficticia' });
    expect(
      (await admin.get(`/api/v1/pacientes/${p.body.datos.id}/adjuntos/${c.body.id}/archivo`))
        .status,
    ).toBe(404);
  });
  it('los cambios concurrentes no duplican consultas abiertas ni estados', async () => {
    const resultados = await Promise.all([estado('EVALUACION'), estado('EVALUACION')]);
    expect(resultados.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await admin.get(`${base}/${admisionId}`)).body.cambios).toHaveLength(2);
  });
  it('la derivación cierra la consulta y permite una readmisión con historial independiente', async () => {
    expect((await estado('DERIVACION')).status).toBe(204);
    const nueva = await admin.post(base, { pacienteId, motivo: 'Nueva consulta ficticia' });
    expect(nueva.status).toBe(201);
    expect(nueva.body.id).not.toBe(admisionId);
    expect((await admin.get(`${base}/${admisionId}`)).body.cambios).toHaveLength(2);
  });
  it('RN-12: un consentimiento vencido no habilita el ingreso', async () => {
    expect((await consentimiento({ hasta: '2020-12-31' })).status).toBe(201);
    await estado('EVALUACION');
    const r = await estado('INGRESO');
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('consentimiento vigente');
  });
  it('RN-10: conserva fecha, responsable y motivo; rechaza saltos y duplicados', async () => {
    expect((await admin.post(base, { pacienteId, motivo: 'Duplicada' })).status).toBe(409);
    expect((await estado('INGRESO')).status).toBe(409);
    expect((await estado('EVALUACION')).status).toBe(204);
    const a = await admin.get(`${base}/${admisionId}`);
    expect(a.body.cambios).toHaveLength(2);
    expect(a.body.cambios[1]).toMatchObject({
      responsableId: admin.usuarioId,
      motivo: 'Cambio de prueba',
    });
    expect(a.body.cambios[1].fecha).toBeTruthy();
    expect(
      (await admin.post(`${base}/${admisionId}/estado`, { estado: 'BAJA', motivo: '' })).status,
    ).toBe(400);
  });
  it('RN-12: exige consentimiento, asignación y plan antes de ingresar; al alta se corta el caseload', async () => {
    await estado('EVALUACION');
    expect((await estado('INGRESO')).status).toBe(409);
    expect((await consentimiento()).status).toBe(201);
    expect((await estado('INGRESO')).status).toBe(409);
    expect((await admin.post(`${base}/${admisionId}/asignaciones`, { profesionalId })).status).toBe(
      201,
    );
    expect((await estado('INGRESO')).status).toBe(409);
    expect(
      (
        await admin.post(`${base}/${admisionId}/plan-inicial`, {
          contenido: 'Plan inicial ficticio',
        })
      ).status,
    ).toBe(204);
    expect((await estado('INGRESO')).status).toBe(204);
    expect((await estado('ALTA')).status).toBe(204);
    expect((await profesional.get(`/api/v1/pacientes/${pacienteId}`)).status).toBe(404);
    expect((await estado('EVALUACION')).status).toBe(409);
  });
  it('RN-11: no ingresa un menor sin responsable legal ni firma propia', async () => {
    await admin.patch(`/api/v1/pacientes/${pacienteId}`, { fechaNacimiento: '2020-01-01' });
    expect((await consentimiento()).status).toBe(409);
    await estado('EVALUACION');
    const r = await estado('INGRESO');
    expect(r.status).toBe(409);
    expect(r.body.error.message).toContain('responsable legal');
  });
  it('RN-15: asignar habilita solo a ese profesional y finalizar revoca acceso', async () => {
    expect((await profesional.get(`${base}/${admisionId}`)).status).toBe(404);
    const as = await admin.post(`${base}/${admisionId}/asignaciones`, { profesionalId });
    expect(as.status).toBe(201);
    expect((await profesional.get(`${base}/${admisionId}`)).status).toBe(200);
    expect((await profesional.get(`/api/v1/pacientes/${pacienteId}`)).status).toBe(200);
    expect(
      (
        await profesional.post(`${base}/${admisionId}/estado`, {
          estado: 'BAJA',
          motivo: 'No autorizado',
        })
      ).status,
    ).toBe(403);
    expect(
      (await admin.post(`${base}/${admisionId}/asignaciones/${as.body.id}/finalizar`)).status,
    ).toBe(204);
    expect((await profesional.get(`${base}/${admisionId}`)).status).toBe(404);
  });
  it('RN-22: ordena por prioridad y fecha; baja exige motivo y sale de la espera', async () => {
    expect((await estado('LISTA_ESPERA', { prioridad: 2 })).status).toBe(204);
    const lista = await admin.get(`${base}?espera=1`);
    expect(lista.body[0]).toMatchObject({ id: admisionId, prioridad: 2 });
    expect(lista.body[0].esperaDesde).toBeTruthy();
    expect((await estado('BAJA')).status).toBe(204);
    expect((await admin.get(`${base}?espera=1`)).body).toEqual([]);
  });
  it('conserva el adjunto y la revocación impide usar el consentimiento', async () => {
    const c = await consentimiento();
    expect(c.status).toBe(201);
    expect(
      (await admin.get(`/api/v1/pacientes/${pacienteId}/adjuntos/${c.body.id}/archivo`)).status,
    ).toBe(200);
    expect(
      (
        await admin.post(
          `/api/v1/pacientes/${pacienteId}/consentimientos/${c.body.consentimientoId}/revocar`,
          {
            motivo: 'Revocación de prueba',
          },
        )
      ).status,
    ).toBe(204);
    await estado('EVALUACION');
    expect((await estado('INGRESO')).status).toBe(409);
  });
  it('Recepción no accede al plan clínico y auditoría no filtra contenido ni motivo', async () => {
    const recep = await entrarComo(ctx, 'ADMINISTRATIVO');
    expect((await recep.get(`${base}/${admisionId}/plan-inicial`)).status).toBe(403);
    await admin.post(`${base}/${admisionId}/plan-inicial`, {
      contenido: 'Contenido secreto ficticio',
    });
    const a = await recep.get(`${base}/${admisionId}`);
    expect(JSON.stringify(a.body)).not.toContain('Contenido secreto');
    const eventos = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('paciente_id', '=', pacienteId)
      .execute();
    expect(JSON.stringify(eventos)).not.toContain('Contenido secreto');
    expect(JSON.stringify(eventos)).not.toContain('Consulta de prueba');
  });
});
