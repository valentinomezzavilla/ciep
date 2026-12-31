import { hoyCordoba, instanteCordoba, sumarDias } from '@ciep/shared';
import { sql } from 'kysely';
import type { Response } from 'superagent';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cifrarLegado } from '../../../db/scripts/cifrar-legado';
import { crearCifradorClinico } from '../src/core/crypto/clinico';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  entrarComo,
  limpiarUsuarios,
  type Cliente,
  type Contexto,
} from './helpers';

/**
 * Etapa 6 · Historial clínico: RF-30 a RF-37, RF-07, RN-07, RN-08 (con D-046 #8), RN-15 a RN-18 y el
 * cifrado del contenido (D-048). Todo es ficticio.
 */
let ctx: Contexto;
let admin: Cliente;
let recep: Cliente;
let dir: Cliente;
let prof: Cliente;
let otro: Cliente;
let profId: string;
let otroId: string;
let especialidadId: string;
let individual: string;
let paciente: string;

const SECRETO = 'Texto clínico ficticio que no debe quedar en claro';
const base = () => `/api/v1/pacientes/${paciente}/historial`;
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64');
const binario = (res: Response, cb: (err: Error | null, body: Buffer) => void) => {
  const partes: Buffer[] = [];
  res.on('data', (p: Buffer) => partes.push(p));
  res.on('end', () => cb(null, Buffer.concat(partes)));
};

async function nuevoProfesional(nombre: string, usuarioId: string, especialidades: string[] = []) {
  const r = await admin.post('/api/v1/profesionales', {
    nombre,
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId,
    especialidadIds: especialidades,
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

let horaLibre = 8;
/** Sesión pasada cargada directo en la base (la agenda ya se probó en la Etapa 5). */
async function sesion(
  opciones: {
    diasAtras?: number;
    estado?: string;
    asistencia?: string | null;
    profesional?: string;
    atendio?: string | null;
    pacienteId?: string;
  } = {},
) {
  const fecha = sumarDias(hoyCordoba(), -(opciones.diasAtras ?? 2));
  const hora = `${String(horaLibre++).padStart(2, '0')}:00`;
  const inicio = instanteCordoba(fecha, hora);
  const fin = new Date(inicio.getTime() + 45 * 60_000);
  const { id } = await ctx.db
    .insertInto('turno')
    .values({
      tipo_turno_id: individual,
      profesional_id: opciones.profesional ?? profId,
      profesional_atendio_id: opciones.atendio ?? null,
      especialidad_id: especialidadId,
      modalidad: 'VIRTUAL',
      inicio,
      fin,
      estado: opciones.estado ?? 'FINALIZADO',
      creado_por: admin.usuarioId,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await ctx.db
    .insertInto('turno_participante')
    .values({
      turno_id: id,
      paciente_id: opciones.pacienteId ?? paciente,
      agregado_por: admin.usuarioId,
      rango: sql<string>`tstzrange(${inicio}, ${fin})`,
      vigente: true,
      asistencia: opciones.asistencia === undefined ? 'PRESENTE' : opciones.asistencia,
    })
    .execute();
  return { id, fecha };
}

async function evolutiva(turnoId: string, texto = SECRETO, cliente = prof) {
  return cliente.post(`${base()}/entradas`, { tipo: 'EVOLUTIVA', turnoId, texto });
}

async function eventos(accion: string, usuarioId: string) {
  return ctx.db
    .selectFrom('evento_auditoria')
    .select(['detalle', 'paciente_id', 'recurso_id', 'resultado'])
    .where('accion', '=', accion)
    .where('usuario_id', '=', usuarioId)
    .orderBy('ocurrio_en')
    .execute();
}

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

beforeEach(async () => {
  horaLibre = 8;
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  dir = await entrarComo(ctx, 'DIRECCION');
  prof = await entrarComo(ctx, 'PROFESIONAL');
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'otro@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
  });
  otro = await entrar(ctx.app, 'otro@ciep.example');
  individual = (
    await ctx.db
      .selectFrom('tipo_turno')
      .select('id')
      .where('codigo', '=', 'SESION_INDIVIDUAL')
      .executeTakeFirstOrThrow()
  ).id;
  especialidadId = (
    await ctx.db
      .insertInto('especialidad')
      .values({ nombre: 'Psicología ficticia' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id;
  profId = await nuevoProfesional('Historia', prof.usuarioId, [especialidadId]);
  otroId = await nuevoProfesional('Otra', otro.usuarioId);
  const p = await admin.post('/api/v1/pacientes', {
    nombre: 'Clínico',
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
    documentoTipo: 'DNI',
    documentoNumero: '30111222',
  });
  expect(p.status).toBe(201);
  paciente = p.body.datos.id;
  await ctx.db
    .insertInto('asignacion_paciente')
    .values({ paciente_id: paciente, profesional_id: profId, responsable_id: admin.usuarioId })
    .execute();
});

describe('RN-07 · evolutiva de una sesión finalizada', () => {
  it('la escribe quien atendió, con el paciente presente; una sola por sesión y cifrada en la base', async () => {
    const s = await sesion();
    const antes = await prof.get(base());
    expect(antes.status).toBe(200);
    expect(antes.body.sesionesSinEvolutiva.map((x: { turnoId: string }) => x.turnoId)).toEqual([
      s.id,
    ]);
    expect(antes.body.puede).toEqual({ crear: true, exportar: true });

    const r = await evolutiva(s.id);
    expect(r.status).toBe(201);
    expect((await evolutiva(s.id)).body.error.code).toBe('EVOLUTIVA_EXISTENTE');

    const h = await prof.get(base());
    expect(h.body.sesionesSinEvolutiva).toEqual([]);
    expect(h.body.items).toHaveLength(1);
    const e = h.body.items[0].entrada;
    expect(e).toMatchObject({
      id: r.body.id,
      tipo: 'EVOLUTIVA',
      fecha: s.fecha,
      texto: SECRETO,
      version: 1,
      esAutor: true,
      especialidad: { id: especialidadId },
      turno: { id: s.id },
    });

    // D-048: en la base solo hay bytes cifrados.
    const v = await ctx.db
      .selectFrom('version_entrada')
      .select('contenido')
      .where('entrada_id', '=', r.body.id)
      .executeTakeFirstOrThrow();
    expect(v.contenido.includes(Buffer.from('clínico ficticio'))).toBe(false);
    expect(v.contenido[0]).toBe(1);

    const creada = await eventos('ENTRADA_CLINICA_CREADA', prof.usuarioId);
    expect(creada[0]).toMatchObject({ paciente_id: paciente, recurso_id: r.body.id });
    expect(JSON.stringify(creada[0]!.detalle)).not.toContain('ficticio');
  });

  it('rechaza sesiones sin finalizar, pacientes ausentes y a quien no atendió', async () => {
    const programada = await sesion({ estado: 'PROGRAMADO', asistencia: null });
    expect((await evolutiva(programada.id)).body.error.code).toBe('SESION_NO_FINALIZADA');
    const ausente = await sesion({ asistencia: 'AUSENTE_SIN_AVISO' });
    expect((await evolutiva(ausente.id)).body.error.code).toBe('PACIENTE_NO_PRESENTE');

    // A6: atendió un reemplazo; la evolutiva es de quien efectivamente atendió.
    await ctx.db
      .insertInto('asignacion_paciente')
      .values({ paciente_id: paciente, profesional_id: otroId, responsable_id: admin.usuarioId })
      .execute();
    const reemplazo = await sesion({ atendio: otroId });
    const r = await evolutiva(reemplazo.id);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('SOLO_QUIEN_ATENDIO');
    expect((await evolutiva(reemplazo.id, SECRETO, otro)).status).toBe(201);
  });

  it('sin ficha profesional vinculada no se escribe en el historial', async () => {
    const s = await sesion();
    const r = await evolutiva(s.id, SECRETO, admin);
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('SIN_FICHA_PROFESIONAL');
  });
});

describe('RF-31 · informes', () => {
  it('fecha no futura y una especialidad del autor', async () => {
    const informe = (extra: object) =>
      prof.post(`${base()}/entradas`, {
        tipo: 'INFORME',
        titulo: 'Informe ficticio',
        texto: SECRETO,
        fecha: hoyCordoba(),
        ...extra,
      });
    expect((await informe({ fecha: sumarDias(hoyCordoba(), 1) })).status).toBe(400);
    const ajena = await ctx.db
      .insertInto('especialidad')
      .values({ nombre: 'Ajena ficticia' })
      .returning('id')
      .executeTakeFirstOrThrow();
    expect((await informe({ especialidadId: ajena.id })).status).toBe(400);
    const r = await informe({ especialidadId });
    expect(r.status).toBe(201);
    const h = await prof.get(base());
    expect(h.body.items[0].entrada).toMatchObject({ tipo: 'INFORME', titulo: 'Informe ficticio' });
  });
});

describe('RN-08 con D-046 #8 · RF-34 · versiones', () => {
  it('el autor edita cuando quiera y cada edición es una versión nueva; nadie más edita', async () => {
    const s = await sesion();
    const { id } = (await evolutiva(s.id)).body;
    // Sin límite de 48 h (D-046 #8).
    await ctx.db
      .updateTable('entrada_clinica')
      .set({ creada_en: sql<Date>`now() - interval '5 days'` })
      .where('id', '=', id)
      .execute();
    const editar = await prof.put(`${base()}/entradas/${id}`, {
      texto: 'Segunda versión ficticia',
      motivo: 'Corrección',
      versionBase: 1,
    });
    expect(editar.status).toBe(200);
    expect(editar.body.version).toBe(2);
    const viejo = await prof.put(`${base()}/entradas/${id}`, { texto: 'Otra', versionBase: 1 });
    expect(viejo.body.error.code).toBe('VERSION_DESACTUALIZADA');

    const versiones = await prof.get(`${base()}/entradas/${id}/versiones`);
    expect(
      versiones.body.map((v: { numero: number; texto: string }) => [v.numero, v.texto]),
    ).toEqual([
      [2, 'Segunda versión ficticia'],
      [1, SECRETO],
    ]);
    expect(versiones.body[0].motivo).toBe('Corrección');

    const ajeno = await admin.put(`${base()}/entradas/${id}`, { texto: 'Intento ajeno' });
    expect(ajeno.status).toBe(403);
    expect(ajeno.body.error.code).toBe('SOLO_EL_AUTOR');
  });

  it('las versiones son de solo agregado, también para el dueño de la base', async () => {
    const s = await sesion();
    const { id } = (await evolutiva(s.id)).body;
    const app = await sql`UPDATE version_entrada SET motivo = 'cambio' WHERE entrada_id = ${id}`
      .execute(ctx.dbApp)
      .catch((e: unknown) => e);
    expect((app as { code?: string }).code).toBe('42501');
    const duenio = await sql`DELETE FROM version_entrada WHERE entrada_id = ${id}`
      .execute(ctx.db)
      .catch((e: unknown) => e);
    expect((duenio as Error).message).toMatch(/solo agregado/);
  });
});

describe('RN-18 · archivar con motivo, sin borrar', () => {
  it('se archiva con motivo, se oculta por defecto y la API no puede borrar', async () => {
    const s = await sesion();
    const { id } = (await evolutiva(s.id)).body;
    expect((await prof.post(`${base()}/entradas/${id}/archivar`, {})).status).toBe(400);
    expect(
      (await prof.post(`${base()}/entradas/${id}/archivar`, { motivo: 'Cargada por error' }))
        .status,
    ).toBe(204);
    expect((await prof.get(base())).body.items).toEqual([]);
    const con = await prof.get(`${base()}?incluirArchivadas=1`);
    expect(con.body.items[0].entrada.archivada.motivo).toBe('Cargada por error');
    expect((await prof.put(`${base()}/entradas/${id}`, { texto: 'Tarde' })).body.error.code).toBe(
      'ENTRADA_ARCHIVADA',
    );
    // La sesión vuelve a quedar sin evolutiva y se puede cargar de nuevo.
    expect((await evolutiva(s.id)).status).toBe(201);
    const borrar = await sql`DELETE FROM entrada_clinica WHERE id = ${id}`
      .execute(ctx.dbApp)
      .catch((e: unknown) => e);
    expect((borrar as { code?: string }).code).toBe('42501');
  });
});

describe('RF-36 · RN-15 a RN-17 · permisos por rol y por vínculo', () => {
  it('fuera del caseload: 404 sin revelar si el paciente existe', async () => {
    expect((await otro.get(base())).status).toBe(404);
    const s = await sesion({ profesional: otroId });
    expect((await evolutiva(s.id, SECRETO, otro)).status).toBe(404);
  });

  it('Recepción no ve lo clínico y queda auditado', async () => {
    expect((await recep.get(base())).status).toBe(403);
    const denegado = await eventos('PERMISO_DENEGADO', recep.usuarioId);
    expect(denegado.at(-1)).toMatchObject({ resultado: 'DENEGADO', paciente_id: paciente });
  });

  it('Dirección lee, y cada lectura queda auditada; para firmar necesita ficha profesional (D-061)', async () => {
    const s = await sesion();
    await evolutiva(s.id);
    const r = await dir.get(base());
    expect(r.status).toBe(200);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.puede.crear).toBe(false);
    const lecturas = await eventos('LECTURA_CLINICA', dir.usuarioId);
    expect(lecturas.at(-1)).toMatchObject({ paciente_id: paciente });
    const sinFicha = await dir.post(`${base()}/entradas`, {
      tipo: 'EVOLUTIVA',
      turnoId: s.id,
      texto: 'x x x',
    });
    expect(sinFicha.body.error.code).toBe('SIN_FICHA_PROFESIONAL');
  });
});

describe('RF-07 · CU-13 · acceso de emergencia', () => {
  it('busca, pide con motivo y lee sin escribir ni exportar; vence solo', async () => {
    const s = await sesion();
    await evolutiva(s.id);

    const buscar = await otro.get('/api/v1/historial/emergencia/pacientes?q=clínico');
    expect(buscar.status).toBe(200);
    expect(buscar.body).toEqual([
      { id: paciente, nombre: 'Clínico', apellido: 'Ficticio', documentoFinal: '222' },
    ]);
    // El caseload propio no aparece en la búsqueda.
    expect((await prof.get('/api/v1/historial/emergencia/pacientes?q=clínico')).body).toEqual([]);
    const busqueda = await eventos('EMERGENCIA_BUSQUEDA', otro.usuarioId);
    expect(busqueda[0]!.detalle).toEqual({ resultados: 1 });

    expect((await otro.post(`${base()}/emergencia`, { motivo: 'urgente' })).status).toBe(400);
    expect(
      (await prof.post(`${base()}/emergencia`, { motivo: 'Crisis del paciente ficticio' })).body
        .error.code,
    ).toBe('YA_TIENE_ACCESO');
    const pedido = await otro.post(`${base()}/emergencia`, {
      motivo: 'Crisis del paciente ficticio',
    });
    expect(pedido.status).toBe(201);
    expect((await eventos('ACCESO_EMERGENCIA', otro.usuarioId))[0]!.paciente_id).toBe(paciente);

    const h = await otro.get(base());
    expect(h.status).toBe(200);
    expect(h.body).toMatchObject({ modo: 'emergencia', puede: { crear: false, exportar: false } });
    expect(h.body.emergenciaVence).toBe(pedido.body.venceEn);
    expect(h.body.items[0].entrada.texto).toBe(SECRETO);
    const lectura = await eventos('LECTURA_CLINICA', otro.usuarioId);
    expect(lectura.at(-1)!.detalle).toMatchObject({ emergencia: true });

    const propia = await sesion({ profesional: otroId });
    expect((await evolutiva(propia.id, SECRETO, otro)).status).toBe(404);
    expect((await otro.get(`${base()}/pdf`)).body.error.code).toBe('EXPORTACION_NO_PERMITIDA');
    expect((await otro.put(`${base()}/plan`, { resumen: 'Intento' })).status).toBe(404);

    const vigentes = await otro.get('/api/v1/historial/emergencia/vigentes');
    expect(vigentes.body).toEqual([
      {
        pacienteId: paciente,
        nombre: 'Clínico',
        apellido: 'Ficticio',
        venceEn: pedido.body.venceEn,
      },
    ]);
  });

  it('un acceso vencido ya no da lectura', async () => {
    await ctx.db
      .insertInto('acceso_emergencia')
      .values({
        usuario_id: otro.usuarioId,
        paciente_id: paciente,
        motivo: 'Acceso ficticio ya vencido',
        concedido_en: sql<Date>`now() - interval '3 hours'`,
        expira_en: sql<Date>`now() - interval '1 hour'`,
      })
      .execute();
    expect((await otro.get(base())).status).toBe(404);
  });
});

describe('RF-35 · cronología con filtros · RF-37 · PDF', () => {
  it('filtra por tipo, fechas y profesional', async () => {
    const vieja = await sesion({ diasAtras: 30 });
    const nueva = await sesion({ diasAtras: 1 });
    await evolutiva(vieja.id, 'Vieja ficticia');
    await evolutiva(nueva.id, 'Nueva ficticia');
    await prof.post(`${base()}/entradas`, {
      tipo: 'INFORME',
      titulo: 'Informe ficticio',
      texto: 'Informe ficticio',
      fecha: sumarDias(hoyCordoba(), -10),
    });
    const textos = async (q: string) =>
      (await prof.get(`${base()}?${q}`)).body.items.map(
        (i: { entrada: { texto: string } }) => i.entrada.texto,
      );
    expect(await textos('')).toEqual(['Nueva ficticia', 'Informe ficticio', 'Vieja ficticia']);
    expect(await textos('tipo=INFORME')).toEqual(['Informe ficticio']);
    expect(await textos(`desde=${sumarDias(hoyCordoba(), -15)}`)).toEqual([
      'Nueva ficticia',
      'Informe ficticio',
    ]);
    expect(await textos(`profesionalId=${otroId}`)).toEqual([]);
    expect(await textos(`especialidadId=${especialidadId}`)).toEqual([
      'Nueva ficticia',
      'Vieja ficticia',
    ]);
  });

  it('exporta a PDF y la exportación queda auditada', async () => {
    const s = await sesion();
    await evolutiva(s.id);
    const r = await prof.get(`${base()}/pdf`).buffer(true).parse(binario);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    const exportado = await eventos('EXPORTACION', prof.usuarioId);
    expect(exportado[0]).toMatchObject({ paciente_id: paciente });
    expect(exportado[0]!.detalle).toMatchObject({ formato: 'pdf', registros: 1 });
  });
});

describe('RF-33 · plan terapéutico versionado', () => {
  it('se crea, se edita por versiones y se lee cualquier versión', async () => {
    expect((await prof.get(`${base()}/plan`)).body).toEqual({ plan: null, puedeGuardar: true });
    const v1 = await prof.put(`${base()}/plan`, {
      resumen: 'Plan ficticio inicial',
      objetivos: [{ descripcion: 'Objetivo ficticio' }],
      fechaRevision: sumarDias(hoyCordoba(), -1),
    });
    expect(v1.status).toBe(200);
    expect(v1.body.version).toBe(1);
    const v2 = await prof.put(`${base()}/plan`, {
      resumen: 'Plan ficticio revisado',
      objetivos: [{ descripcion: 'Objetivo ficticio', estado: 'EN_CURSO' }],
      motivo: 'Revisión',
      versionBase: 1,
    });
    expect(v2.body.version).toBe(2);
    expect(
      (await prof.put(`${base()}/plan`, { resumen: 'Tarde', versionBase: 1 })).body.error.code,
    ).toBe('VERSION_DESACTUALIZADA');

    const plan = (await prof.get(`${base()}/plan`)).body.plan;
    expect(plan).toMatchObject({
      version: 2,
      resumen: 'Plan ficticio revisado',
      objetivos: [{ descripcion: 'Objetivo ficticio', estado: 'EN_CURSO' }],
      fechaRevision: null,
      revisionVencida: false,
    });
    expect(plan.versiones.map((v: { numero: number }) => v.numero)).toEqual([2, 1]);
    const primera = await prof.get(`${base()}/plan/versiones/1`);
    expect(primera.body).toMatchObject({
      resumen: 'Plan ficticio inicial',
      fechaRevision: sumarDias(hoyCordoba(), -1),
    });

    const d = await dir.get(`${base()}/plan`);
    expect(d.body.puedeGuardar).toBe(true);

    const h = await prof.get(`${base()}?tipo=PLAN`);
    expect(h.body.items.map((i: { plan: { numero: number } }) => i.plan.numero)).toEqual([2, 1]);

    const filas = await ctx.db.selectFrom('version_plan').select('contenido').execute();
    for (const f of filas) expect(f.contenido.includes(Buffer.from('ficticio'))).toBe(false);
  });

  it('el plan inicial de la admisión es una versión del plan y habilita el ingreso', async () => {
    const adm = await ctx.db
      .insertInto('admision')
      .values({ paciente_id: paciente, estado: 'EVALUACION' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const r = await admin.post(`/api/v1/admisiones/${adm.id}/plan-inicial`, {
      contenido: 'Plan inicial ficticio',
    });
    expect(r.status).toBe(204);
    expect((await admin.get(`/api/v1/admisiones/${adm.id}/plan-inicial`)).body.contenido).toBe(
      'Plan inicial ficticio',
    );
    const plan = (await prof.get(`${base()}/plan`)).body.plan;
    expect(plan.resumen).toBe('Plan inicial ficticio');
    expect(plan.versiones[0].admisionId).toBe(adm.id);
    const legado =
      await sql`INSERT INTO plan_inicial_admision (admision_id, contenido, registrado_por) VALUES (${adm.id}, 'x', ${admin.usuarioId})`
        .execute(ctx.dbApp)
        .catch((e: unknown) => e);
    expect((legado as { code?: string }).code).toBe('42501');
  });
});

describe('RF-32 · D-048 · adjuntos clínicos cifrados', () => {
  it('el autor suma archivos a su entrada; se guardan cifrados y se descargan en claro', async () => {
    const s = await sesion();
    const { id } = (await evolutiva(s.id)).body;
    const pdf = Buffer.from('%PDF-1.4\nEstudio ficticio');
    const adjunto = {
      categoria: 'CLINICO',
      titulo: 'Estudio ficticio',
      texto: 'Nota ficticia del estudio',
      entradaId: id,
      archivo: { nombre: 'estudio.pdf', contenido: b64(pdf) },
    };
    await ctx.db
      .insertInto('asignacion_paciente')
      .values({ paciente_id: paciente, profesional_id: otroId, responsable_id: admin.usuarioId })
      .execute();
    expect(
      (await otro.post(`/api/v1/pacientes/${paciente}/adjuntos`, adjunto)).body.error.code,
    ).toBe('SOLO_EL_AUTOR');
    const r = await prof.post(`/api/v1/pacientes/${paciente}/adjuntos`, adjunto);
    expect(r.status).toBe(201);
    const fila = await ctx.db
      .selectFrom('adjunto')
      .select(['texto', 'contenido', 'cifrado', 'tamano'])
      .where('id', '=', r.body.id)
      .executeTakeFirstOrThrow();
    expect(fila.cifrado).toBe(true);
    expect(fila.tamano).toBe(pdf.length);
    expect(fila.texto).not.toContain('ficticia');
    expect(fila.contenido!.includes(Buffer.from('Estudio ficticio'))).toBe(false);

    const h = await prof.get(base());
    expect(h.body.items[0].entrada.adjuntos[0]).toMatchObject({
      titulo: 'Estudio ficticio',
      texto: 'Nota ficticia del estudio',
    });
    const d = await prof
      .get(`/api/v1/pacientes/${paciente}/adjuntos/${r.body.id}/archivo`)
      .buffer(true)
      .parse(binario);
    expect(Buffer.compare(d.body as Buffer, pdf)).toBe(0);
  });

  it('el comando de legado cifra adjuntos y convierte planes iniciales en claro (idempotente)', async () => {
    const adm = await ctx.db
      .insertInto('admision')
      .values({ paciente_id: paciente, estado: 'EVALUACION' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await ctx.db
      .insertInto('plan_inicial_admision')
      .values({
        admision_id: adm.id,
        contenido: 'Plan legado ficticio',
        registrado_por: admin.usuarioId,
      })
      .execute();
    const archivo = Buffer.from('%PDF-1.4\nLegado ficticio');
    const adj = await ctx.db
      .insertInto('adjunto')
      .values({
        paciente_id: paciente,
        categoria: 'CLINICO',
        titulo: 'Adjunto legado',
        texto: 'Texto legado ficticio',
        nombre_archivo: 'legado.pdf',
        mime: 'application/pdf',
        tamano: archivo.length,
        contenido: archivo,
        registrado_por: admin.usuarioId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

    const cifrador = crearCifradorClinico(ctx.config.clinico.claveCifrado);
    expect(await cifrarLegado(ctx.db, cifrador)).toEqual({ adjuntos: 1, planes: 1 });
    expect(await cifrarLegado(ctx.db, cifrador)).toEqual({ adjuntos: 0, planes: 0 });

    const legado = await ctx.db
      .selectFrom('plan_inicial_admision')
      .select(['contenido', 'migrado_en'])
      .where('admision_id', '=', adm.id)
      .executeTakeFirstOrThrow();
    expect(legado.contenido).toBeNull();
    expect(legado.migrado_en).not.toBeNull();
    expect((await prof.get(`${base()}/plan`)).body.plan.resumen).toBe('Plan legado ficticio');

    const lista = await prof.get(`/api/v1/pacientes/${paciente}/adjuntos`);
    expect(lista.body[0]).toMatchObject({ id: adj.id, texto: 'Texto legado ficticio' });
    const d = await prof
      .get(`/api/v1/pacientes/${paciente}/adjuntos/${adj.id}/archivo`)
      .buffer(true)
      .parse(binario);
    expect(Buffer.compare(d.body as Buffer, archivo)).toBe(0);
  });
});
