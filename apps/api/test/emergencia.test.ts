import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  concederAccesoEmergencia,
  tieneAccesoEmergenciaVigente,
} from '../src/modules/acceso/emergencia.service';
import { crearContexto, type Contexto } from './helpers';

let ctx: Contexto;
beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
afterEach(async () => {
  await sql`UPDATE configuracion SET valor = '120'::jsonb WHERE clave = 'acceso_emergencia_minutos'`.execute(
    ctx.db,
  );
});

const motivo = 'Paciente en crisis, se necesita el último informe de la derivación';

describe('RF-07 · CU-13 · RN-15 · acceso de emergencia', () => {
  it('sin motivo (o con uno de relleno) no se concede el acceso', async () => {
    const usuarioId = randomUUID();
    const pacienteId = randomUUID();
    for (const malo of ['', '   ', 'urgente']) {
      await expect(
        concederAccesoEmergencia(ctx.dbApp, { pacienteId, motivo: malo, actor: { usuarioId } }),
      ).rejects.toMatchObject({ codigo: 'MOTIVO_OBLIGATORIO' });
    }
    expect(await tieneAccesoEmergenciaVigente(ctx.dbApp, usuarioId, pacienteId)).toBe(false);
    const filas = await ctx.db
      .selectFrom('acceso_emergencia')
      .select('id')
      .where('usuario_id', '=', usuarioId)
      .execute();
    expect(filas).toEqual([]);
  });

  it('la base también exige el motivo', async () => {
    const error =
      await sql`INSERT INTO acceso_emergencia (usuario_id, paciente_id, motivo, expira_en)
      VALUES (${randomUUID()}, ${randomUUID()}, 'corto', now() + interval '1 hour')`
        .execute(ctx.dbApp)
        .catch((e: unknown) => e);
    expect((error as { code?: string }).code).toBe('23514');
  });

  it('concede lectura temporal por el tiempo configurado y la audita con usuario, paciente e IP', async () => {
    const usuarioId = randomUUID();
    const pacienteId = randomUUID();
    const acceso = await concederAccesoEmergencia(ctx.dbApp, {
      pacienteId,
      motivo,
      actor: { usuarioId, ip: '192.0.2.50', portal: 'CENTRO' },
    });
    const minutos = (acceso.venceEn.getTime() - Date.now()) / 60_000;
    expect(minutos).toBeGreaterThan(118);
    expect(minutos).toBeLessThanOrEqual(120.1);
    expect(await tieneAccesoEmergenciaVigente(ctx.dbApp, usuarioId, pacienteId)).toBe(true);

    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .selectAll()
      .where('usuario_id', '=', usuarioId)
      .executeTakeFirstOrThrow();
    expect(evento).toMatchObject({
      accion: 'ACCESO_EMERGENCIA',
      categoria: 'EMERGENCIA',
      paciente_id: pacienteId,
      recurso_id: acceso.id,
      ip: '192.0.2.50',
      portal: 'CENTRO',
    });
    // El motivo puede contener datos sensibles: queda en acceso_emergencia, no en la auditoría.
    expect(JSON.stringify(evento.detalle)).not.toContain('crisis');
    const fila = await ctx.db
      .selectFrom('acceso_emergencia')
      .selectAll()
      .where('id', '=', acceso.id)
      .executeTakeFirstOrThrow();
    expect(fila.motivo).toBe(motivo);
    expect(fila.ip).toBe('192.0.2.50');
  });

  it('el acceso es solo para ese usuario y ese paciente', async () => {
    const usuarioId = randomUUID();
    const pacienteId = randomUUID();
    await concederAccesoEmergencia(ctx.dbApp, { pacienteId, motivo, actor: { usuarioId } });
    expect(await tieneAccesoEmergenciaVigente(ctx.dbApp, randomUUID(), pacienteId)).toBe(false);
    expect(await tieneAccesoEmergenciaVigente(ctx.dbApp, usuarioId, randomUUID())).toBe(false);
  });

  it('la duración sale de la configuración y el acceso vence solo', async () => {
    await sql`UPDATE configuracion SET valor = '30'::jsonb WHERE clave = 'acceso_emergencia_minutos'`.execute(
      ctx.db,
    );
    const usuarioId = randomUUID();
    const pacienteId = randomUUID();
    const acceso = await concederAccesoEmergencia(ctx.dbApp, {
      pacienteId,
      motivo,
      actor: { usuarioId },
    });
    const minutos = (acceso.venceEn.getTime() - Date.now()) / 60_000;
    expect(minutos).toBeGreaterThan(28);
    expect(minutos).toBeLessThanOrEqual(30.1);

    // Un acceso ya vencido no cuenta.
    const viejo = randomUUID();
    await sql`INSERT INTO acceso_emergencia (usuario_id, paciente_id, motivo, concedido_en, expira_en)
      VALUES (${usuarioId}, ${viejo}, ${motivo}, now() - interval '3 hours', now() - interval '1 hour')`.execute(
      ctx.db,
    );
    expect(await tieneAccesoEmergenciaVigente(ctx.dbApp, usuarioId, viejo)).toBe(false);
  });

  it('una configuración inválida no abre un acceso eterno: vuelve a las 2 horas', async () => {
    await sql`UPDATE configuracion SET valor = '999999'::jsonb WHERE clave = 'acceso_emergencia_minutos'`.execute(
      ctx.db,
    );
    const acceso = await concederAccesoEmergencia(ctx.dbApp, {
      pacienteId: randomUUID(),
      motivo,
      actor: { usuarioId: randomUUID() },
    });
    expect((acceso.venceEn.getTime() - Date.now()) / 60_000).toBeLessThanOrEqual(120.1);
  });

  it('el registro del acceso no se puede modificar ni borrar', async () => {
    const usuarioId = randomUUID();
    await concederAccesoEmergencia(ctx.dbApp, {
      pacienteId: randomUUID(),
      motivo,
      actor: { usuarioId },
    });
    for (const bd of [ctx.dbApp, ctx.db]) {
      const cambiar =
        await sql`UPDATE acceso_emergencia SET expira_en = now() + interval '30 days' WHERE usuario_id = ${usuarioId}`
          .execute(bd)
          .catch((e: unknown) => e);
      expect(cambiar).toBeInstanceOf(Error);
      const borrar = await sql`DELETE FROM acceso_emergencia WHERE usuario_id = ${usuarioId}`
        .execute(bd)
        .catch((e: unknown) => e);
      expect(borrar).toBeInstanceOf(Error);
    }
  });
});
