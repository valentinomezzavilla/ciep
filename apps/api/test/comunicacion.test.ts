import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
 * Etapa 8 · Comunicación interna: RF-64 (mensajes por equipo y directos), RF-65 (avisos) y RF-66
 * (notificaciones en la app), D-050. Todo es ficticio.
 */
let ctx: Contexto;
let admin: Cliente;
let lider: Cliente;
let prof: Cliente;
let ajeno: Cliente;
let recep: Cliente;
let equipoId: string;

const API = '/api/v1';
const SECRETO = 'Texto ficticio que no debe quedar legible en la base';

async function ficha(nombre: string, usuarioId: string) {
  const r = await admin.post(`${API}/profesionales`, {
    nombre,
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId,
  });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

const notificaciones = (usuarioId: string, tipo: string) =>
  ctx.db
    .selectFrom('notificacion')
    .select(['titulo', 'leida_en', 'enlace'])
    .where('usuario_id', '=', usuarioId)
    .where('tipo', '=', tipo)
    .execute();

async function conversacionDelEquipo(c: Cliente) {
  const r = await c.post(`${API}/mensajes/conversaciones`, { equipoId });
  expect(r.status).toBe(200);
  return r.body.id as string;
}

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  lider = await entrarComo(ctx, 'PROFESIONAL_LIDER');
  prof = await entrarComo(ctx, 'PROFESIONAL');
  recep = await entrarComo(ctx, 'ADMINISTRATIVO');
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'ajeno@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
  });
  ajeno = await entrar(ctx.app, 'ajeno@ciep.example');
  const liderId = await ficha('Líder', lider.usuarioId);
  const profId = await ficha('Profesional', prof.usuarioId);
  await ficha('Ajeno', ajeno.usuarioId);
  const e = await admin.post(`${API}/equipos`, {
    nombre: 'Equipo Este',
    liderId,
    integrantes: [{ profesionalId: liderId }, { profesionalId: profId }],
  });
  expect(e.status).toBe(201);
  equipoId = e.body.id;
});

describe('RF-64 · mensajes del equipo', () => {
  it('los integrantes conversan; el texto se guarda cifrado y no va a la auditoría ni al aviso', async () => {
    const id = await conversacionDelEquipo(prof);
    expect(await conversacionDelEquipo(lider)).toBe(id);
    const m = await prof.post(`${API}/mensajes/conversaciones/${id}/mensajes`, { texto: SECRETO });
    expect(m.status).toBe(201);
    expect(m.body).toMatchObject({ texto: SECRETO, propio: true, autor: 'Ficticio Prueba' });

    const fila = await ctx.db
      .selectFrom('mensaje')
      .select('texto')
      .where('id', '=', m.body.id)
      .executeTakeFirstOrThrow();
    expect(fila.texto.toString('latin1')).not.toContain('ficticio');
    const ev = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'MENSAJE_ENVIADO')
      .where('recurso_id', '=', m.body.id)
      .executeTakeFirstOrThrow();
    expect(ev.detalle).toEqual({ conversacionId: id, tipo: 'EQUIPO' });

    // RF-66: un solo aviso por conversación mientras no se lea.
    await prof.post(`${API}/mensajes/conversaciones/${id}/mensajes`, { texto: 'Otro mensaje' });
    const avisos = await notificaciones(lider.usuarioId, 'MENSAJE');
    expect(avisos).toEqual([
      {
        titulo: 'Mensaje nuevo en el equipo Equipo Este',
        leida_en: null,
        enlace: `/centro/mensajes/${id}`,
      },
    ]);
    expect(await notificaciones(prof.usuarioId, 'MENSAJE')).toEqual([]);
    const lista = await lider.get(`${API}/mensajes/conversaciones`);
    expect(lista.body).toEqual([
      expect.objectContaining({ id, tipo: 'EQUIPO', titulo: 'Equipo Este', noLeidos: 2 }),
    ]);
    expect((await lider.get(`${API}/mensajes/no-leidos`)).body).toEqual({ total: 2 });

    const leida = await lider.get(`${API}/mensajes/conversaciones/${id}`);
    expect(leida.status).toBe(200);
    expect(leida.body.mensajes.map((x: { texto: string }) => x.texto)).toEqual([
      SECRETO,
      'Otro mensaje',
    ]);
    expect((await lider.get(`${API}/mensajes/no-leidos`)).body).toEqual({ total: 0 });
    expect((await notificaciones(lider.usuarioId, 'MENSAJE'))[0]!.leida_en).not.toBeNull();
  });

  it('quien no integra el equipo no abre, no lee ni escribe en su conversación', async () => {
    const id = await conversacionDelEquipo(prof);
    expect((await ajeno.post(`${API}/mensajes/conversaciones`, { equipoId })).status).toBe(404);
    expect((await ajeno.get(`${API}/mensajes/conversaciones/${id}`)).status).toBe(404);
    expect(
      (await ajeno.post(`${API}/mensajes/conversaciones/${id}/mensajes`, { texto: 'Hola' })).status,
    ).toBe(404);
    // Ni el Administrador, si no integra el equipo.
    expect((await admin.get(`${API}/mensajes/conversaciones/${id}`)).status).toBe(404);
  });

  it('archivar el equipo cierra su conversación', async () => {
    const id = await conversacionDelEquipo(prof);
    await admin.post(`${API}/equipos/${equipoId}/archivar`, {});
    expect((await prof.get(`${API}/mensajes/conversaciones/${id}`)).status).toBe(404);
    expect((await prof.get(`${API}/mensajes/conversaciones`)).body).toEqual([]);
  });
});

describe('RF-64 · mensajes directos', () => {
  it('una conversación por par de usuarios, en los dos sentidos', async () => {
    const a = await prof.post(`${API}/mensajes/conversaciones`, { usuarioId: ajeno.usuarioId });
    const b = await ajeno.post(`${API}/mensajes/conversaciones`, { usuarioId: prof.usuarioId });
    expect(a.body.id).toBe(b.body.id);
    // Sin mensajes no aparece en la lista.
    expect((await ajeno.get(`${API}/mensajes/conversaciones`)).body).toEqual([]);
    await prof.post(`${API}/mensajes/conversaciones/${a.body.id}/mensajes`, { texto: 'Hola' });
    expect((await ajeno.get(`${API}/mensajes/conversaciones`)).body).toEqual([
      expect.objectContaining({ tipo: 'DIRECTA', titulo: 'Ficticio Prueba', noLeidos: 1 }),
    ]);
    expect(await notificaciones(ajeno.usuarioId, 'MENSAJE')).toEqual([
      expect.objectContaining({ titulo: 'Mensaje nuevo de Ficticio Prueba' }),
    ]);
    // Un tercero no la ve.
    expect((await recep.get(`${API}/mensajes/conversaciones/${a.body.id}`)).status).toBe(404);
  });

  it('no se escribe a uno mismo ni a quien no está activo en CENTRO', async () => {
    expect(
      (await prof.post(`${API}/mensajes/conversaciones`, { usuarioId: prof.usuarioId })).status,
    ).toBe(422);
    await ctx.db
      .updateTable('usuario')
      .set({ estado: 'INACTIVO' })
      .where('id', '=', ajeno.usuarioId)
      .execute();
    expect(
      (await prof.post(`${API}/mensajes/conversaciones`, { usuarioId: ajeno.usuarioId })).status,
    ).toBe(404);
    const contactos = await prof.get(`${API}/mensajes/contactos`);
    expect(contactos.body.map((c: { usuarioId: string }) => c.usuarioId)).not.toContain(
      ajeno.usuarioId,
    );
    expect(contactos.body.map((c: { usuarioId: string }) => c.usuarioId)).not.toContain(
      prof.usuarioId,
    );
  });
});

describe('RF-65 · avisos generales', () => {
  it('un aviso al centro llega a todos los demás; uno al equipo, solo a sus integrantes', async () => {
    const general = await recep.post(`${API}/avisos`, {
      titulo: 'Corte de luz',
      cuerpo: 'El viernes no hay luz de 8 a 10 (ficticio).',
    });
    expect(general.status).toBe(201);
    for (const c of [admin, lider, prof, ajeno])
      expect(await notificaciones(c.usuarioId, 'AVISO')).toEqual([
        expect.objectContaining({ titulo: 'Aviso: Corte de luz', enlace: '/centro/avisos' }),
      ]);
    expect(await notificaciones(recep.usuarioId, 'AVISO')).toEqual([]);

    expect(
      (await ajeno.post(`${API}/avisos`, { titulo: 'Del equipo', cuerpo: 'x', equipoId })).status,
    ).toBe(403);
    const deEquipo = await prof.post(`${API}/avisos`, {
      titulo: 'Reunión de equipo',
      cuerpo: 'Martes 9 h (ficticio).',
      equipoId,
    });
    expect(deEquipo.status).toBe(201);
    expect(await notificaciones(lider.usuarioId, 'AVISO')).toHaveLength(2);
    expect(await notificaciones(ajeno.usuarioId, 'AVISO')).toHaveLength(1);

    const titulos = async (c: Cliente) =>
      ((await c.get(`${API}/avisos`)).body as { titulo: string }[]).map((a) => a.titulo);
    expect(await titulos(ajeno)).toEqual(['Corte de luz']);
    expect(await titulos(lider)).toEqual(['Reunión de equipo', 'Corte de luz']);
    // Quien modera (Administrador) ve también los avisos de los equipos.
    expect(await titulos(admin)).toEqual(['Reunión de equipo', 'Corte de luz']);
  });

  it('el autor archiva su aviso; otro solo si modera', async () => {
    const a = await prof.post(`${API}/avisos`, { titulo: 'Aviso ficticio', cuerpo: 'Texto' });
    expect((await ajeno.post(`${API}/avisos/${a.body.id}/archivar`, {})).status).toBe(403);
    expect((await prof.post(`${API}/avisos/${a.body.id}/archivar`, {})).status).toBe(204);
    expect((await prof.post(`${API}/avisos/${a.body.id}/archivar`, {})).status).toBe(404);
    expect((await prof.get(`${API}/avisos`)).body).toEqual([]);
    expect((await prof.get(`${API}/avisos?archivados=1`)).body).toEqual([
      expect.objectContaining({ titulo: 'Aviso ficticio', puedeArchivar: false }),
    ]);
    const b = await ajeno.post(`${API}/avisos`, { titulo: 'Otro aviso', cuerpo: 'Texto' });
    expect((await admin.post(`${API}/avisos/${b.body.id}/archivar`, {})).status).toBe(204);
    const ev = await ctx.db
      .selectFrom('evento_auditoria')
      .select('accion')
      .where('accion', 'in', ['AVISO_PUBLICADO', 'AVISO_ARCHIVADO'])
      .where('recurso_id', 'in', [a.body.id, b.body.id])
      .execute();
    expect(ev).toHaveLength(4);
  });
});
