import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Response } from 'superagent';
import { crearContexto, entrarComo, limpiarUsuarios, type Cliente, type Contexto } from './helpers';

/** D-043 "Adjuntar otros": adjuntos del paciente (nota, archivo o ambos) con permisos por categoría. */
let ctx: Contexto;
let admin: Cliente;
let recepcion: Cliente;
let profesional: Cliente;
let pacienteId: string;
let profesionalId: string;
const ruta = () => `/api/v1/pacientes/${pacienteId}/adjuntos`;
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64');
const PDF = Buffer.from('%PDF-1.4\nInforme ficticio');
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('docx ficticio')]);
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(20, 1)]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
/** Respuestas binarias como Buffer, sin depender del tipo de contenido. */
const binario = (res: Response, cb: (err: Error | null, body: Buffer) => void) => {
  const partes: Buffer[] = [];
  res.on('data', (c: Buffer) => partes.push(c));
  res.on('end', () => cb(null, Buffer.concat(partes)));
};

beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  admin = await entrarComo(ctx, 'ADMINISTRADOR');
  recepcion = await entrarComo(ctx, 'ADMINISTRATIVO');
  profesional = await entrarComo(ctx, 'PROFESIONAL');
  const p = await admin.post('/api/v1/pacientes', {
    nombre: 'Paciente',
    apellido: 'Ficticio',
    fechaNacimiento: '1990-01-01',
  });
  pacienteId = p.body.datos.id;
  const pr = await admin.post('/api/v1/profesionales', {
    nombre: 'Profesional',
    apellido: 'Ficticio',
    tipo: 'CENTRO',
    usuarioId: profesional.usuarioId,
    especialidadIds: [],
  });
  profesionalId = pr.body.id;
});

describe('D-043 · Adjuntar otros (RF-26, RF-32, RN-12, RN-15, RN-16, RN-17)', () => {
  it('acepta una nota de texto sola y la lista sin dejar el texto en la auditoría', async () => {
    const r = await recepcion.post(ruta(), {
      categoria: 'ADMINISTRATIVO',
      titulo: 'Llamado de la escuela',
      texto: 'Texto privado ficticio',
    });
    expect(r.status).toBe(201);
    const lista = await recepcion.get(ruta());
    expect(lista.status).toBe(200);
    expect(lista.body[0]).toMatchObject({
      categoria: 'ADMINISTRATIVO',
      titulo: 'Llamado de la escuela',
      texto: 'Texto privado ficticio',
      archivo: null,
      archivado: false,
    });
    const eventos = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['accion', 'detalle'])
      .where('paciente_id', '=', pacienteId)
      .execute();
    expect(eventos.map((e) => e.accion)).toEqual(
      expect.arrayContaining(['ADJUNTO_CREADO', 'ADJUNTOS_CONSULTADOS']),
    );
    expect(JSON.stringify(eventos)).not.toContain('privado');
  });

  it('acepta Word, audio e imagen; fija el tipo y siempre descarga como archivo', async () => {
    for (const [nombre, contenido, mime] of [
      [
        'informe.docx',
        DOCX,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ],
      ['audio.mp3', MP3, 'audio/mpeg'],
      ['foto.png', PNG, 'image/png'],
      ['notas.txt', Buffer.from('Texto ficticio ñandú'), 'text/plain'],
    ] as const) {
      const r = await recepcion.post(ruta(), {
        categoria: 'ADMINISTRATIVO',
        titulo: `Archivo ${nombre}`,
        archivo: { nombre, contenido: b64(contenido) },
      });
      expect(r.status, nombre).toBe(201);
      const d = await recepcion.get(`${ruta()}/${r.body.id}/archivo`).buffer(true).parse(binario);
      expect(d.status).toBe(200);
      expect(d.headers['content-type']).toContain(mime);
      expect(d.headers['content-disposition']).toMatch(/^attachment; filename=/);
      expect(d.headers['x-content-type-options']).toBe('nosniff');
      expect(d.headers['content-security-policy']).toContain('sandbox');
      expect(d.headers['cache-control']).toBe('no-store');
      expect(Buffer.compare(d.body as Buffer, contenido)).toBe(0);
    }
  });

  it('admite archivos de más de 5 MB y rechaza los de más de 20 MB', async () => {
    const seis = Buffer.concat([PDF, Buffer.alloc(6 * 1024 * 1024, 32)]);
    expect(
      (
        await recepcion.post(ruta(), {
          categoria: 'ADMINISTRATIVO',
          titulo: 'Estudio grande',
          archivo: { nombre: 'estudio.pdf', contenido: b64(seis) },
        })
      ).status,
    ).toBe(201);
    const grande = Buffer.concat([PDF, Buffer.alloc(20 * 1024 * 1024, 32)]);
    expect(
      (
        await recepcion.post(ruta(), {
          categoria: 'ADMINISTRATIVO',
          titulo: 'Demasiado grande',
          archivo: { nombre: 'enorme.pdf', contenido: b64(grande) },
        })
      ).status,
    ).toBe(400);
  });

  it('rechaza tipos no admitidos, contenido que no coincide y cargas vacías', async () => {
    const intentar = (cuerpo: object) =>
      recepcion.post(ruta(), { categoria: 'ADMINISTRATIVO', titulo: 'Intento', ...cuerpo });
    expect(
      (await intentar({ archivo: { nombre: 'virus.exe', contenido: b64('MZ') } })).status,
    ).toBe(400);
    expect(
      (await intentar({ archivo: { nombre: 'falso.docx', contenido: b64(PDF) } })).status,
    ).toBe(400);
    expect(
      (await intentar({ archivo: { nombre: '../informe.pdf', contenido: b64(PDF) } })).status,
    ).toBe(400);
    expect((await intentar({ texto: '   ' })).status).toBe(400);
    expect((await intentar({})).status).toBe(400);
    expect(
      (
        await recepcion.post(ruta(), {
          categoria: 'CONSENTIMIENTO',
          titulo: 'Sin archivo',
          texto: 'No alcanza',
          consentimiento: { tipo: 'Tratamiento', firmanteId: pacienteId, desde: '2020-01-01' },
        })
      ).status,
    ).toBe(400);
  });

  it('RN-16/RN-17: lo clínico queda fuera de Recepción y cada lectura clínica se audita', async () => {
    expect(
      (await recepcion.post(ruta(), { categoria: 'CLINICO', titulo: 'Informe', texto: 'x x x' }))
        .status,
    ).toBe(403);
    const clinico = await admin.post(ruta(), {
      categoria: 'CLINICO',
      titulo: 'Informe ficticio',
      texto: 'Contenido clínico ficticio',
      archivo: { nombre: 'informe.pdf', contenido: b64(PDF) },
    });
    expect(clinico.status).toBe(201);
    await recepcion.post(ruta(), { categoria: 'ADMINISTRATIVO', titulo: 'DNI', texto: 'Copia' });

    const deRecepcion = await recepcion.get(ruta());
    expect(deRecepcion.body.map((a: { titulo: string }) => a.titulo)).toEqual(['DNI']);
    expect(JSON.stringify(deRecepcion.body)).not.toContain('clínico ficticio');
    expect((await recepcion.get(`${ruta()}/${clinico.body.id}/archivo`)).status).toBe(404);
    expect(
      (await recepcion.post(`${ruta()}/${clinico.body.id}/archivar`, { motivo: 'Intento' })).status,
    ).toBe(404);

    const antes = await ctx.db
      .selectFrom('evento_auditoria')
      .select('id')
      .where('accion', '=', 'LECTURA_CLINICA')
      .where('paciente_id', '=', pacienteId)
      .execute();
    expect((await admin.get(ruta())).body).toHaveLength(2);
    expect((await admin.get(`${ruta()}/${clinico.body.id}/archivo`)).status).toBe(200);
    const despues = await ctx.db
      .selectFrom('evento_auditoria')
      .select(['detalle', 'recurso'])
      .where('accion', '=', 'LECTURA_CLINICA')
      .where('paciente_id', '=', pacienteId)
      .execute();
    expect(despues.length - antes.length).toBe(2);
    expect(despues.every((e) => e.recurso === 'historial_clinico')).toBe(true);
    expect(JSON.stringify(despues)).not.toContain('clínico ficticio');
  });

  it('RN-15: el profesional solo ve y carga adjuntos de pacientes asignados', async () => {
    expect((await profesional.get(ruta())).status).toBe(404);
    expect(
      (await profesional.post(ruta(), { categoria: 'CLINICO', titulo: 'Nota', texto: 'Evolución' }))
        .status,
    ).toBe(404);
    const a = await admin.post('/api/v1/admisiones', { pacienteId, motivo: 'Consulta ficticia' });
    const asignacion = await admin.post(`/api/v1/admisiones/${a.body.id}/asignaciones`, {
      profesionalId,
    });
    const nota = await profesional.post(ruta(), {
      categoria: 'CLINICO',
      titulo: 'Nota de sesión',
      texto: 'Observación ficticia',
    });
    expect(nota.status).toBe(201);
    expect((await profesional.get(ruta())).body).toHaveLength(1);
    // D-045: todos los roles cargan adjuntos administrativos; el Profesional no los archiva.
    const dni = await profesional.post(ruta(), {
      categoria: 'ADMINISTRATIVO',
      titulo: 'DNI',
      texto: 'x',
    });
    expect(dni.status).toBe(201);
    expect(
      (await profesional.post(`${ruta()}/${dni.body.id}/archivar`, { motivo: 'Intento' })).status,
    ).toBe(403);
    await admin.post(
      `/api/v1/admisiones/${a.body.id}/asignaciones/${asignacion.body.id}/finalizar`,
    );
    expect((await profesional.get(ruta())).status).toBe(404);
    expect((await profesional.get(`${ruta()}/${nota.body.id}/archivo`)).status).toBe(404);
  });

  it('archivar es lógico; un consentimiento no se archiva y un paciente archivado no recibe adjuntos', async () => {
    const a = await recepcion.post(ruta(), {
      categoria: 'ADMINISTRATIVO',
      titulo: 'Constancia',
      archivo: { nombre: 'constancia.pdf', contenido: b64(PDF) },
    });
    // D-045: archivan Recepción, Dirección y Administrador.
    expect(
      (await recepcion.post(`${ruta()}/${a.body.id}/archivar`, { motivo: 'Cargado por error' }))
        .status,
    ).toBe(204);
    expect(
      (await admin.post(`${ruta()}/${a.body.id}/archivar`, { motivo: 'Otra vez' })).status,
    ).toBe(409);
    const lista = await admin.get(ruta());
    expect(lista.body[0]).toMatchObject({ archivado: true, motivoArchivo: 'Cargado por error' });
    expect((await admin.get(`${ruta()}/${a.body.id}/archivo`)).status).toBe(200);
    expect(
      await ctx.db
        .selectFrom('adjunto')
        .select('id')
        .where('id', '=', a.body.id)
        .executeTakeFirst(),
    ).toBeTruthy();

    const c = await admin.post(ruta(), {
      categoria: 'CONSENTIMIENTO',
      titulo: 'Consentimiento de tratamiento',
      archivo: { nombre: 'firmado.jpg', contenido: b64(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1])) },
      consentimiento: { tipo: 'Tratamiento', firmanteId: pacienteId, desde: '2020-01-01' },
    });
    expect(c.status).toBe(201);
    expect(
      (await admin.post(`${ruta()}/${c.body.id}/archivar`, { motivo: 'Nada que archivar' })).status,
    ).toBe(409);
    const consentimiento = (await admin.get(ruta())).body.find(
      (x: { id: string }) => x.id === c.body.id,
    ).consentimiento;
    expect(consentimiento).toMatchObject({ tipo: 'Tratamiento', vigente: true, revocado: false });

    await admin.post(`/api/v1/pacientes/${pacienteId}/archivar`, { motivo: 'Fin' });
    expect(
      (await admin.post(ruta(), { categoria: 'ADMINISTRATIVO', titulo: 'Nueva', texto: 'x' }))
        .status,
    ).toBe(409);
  });

  it('el borrado físico está bloqueado para el usuario de la aplicación', async () => {
    const a = await recepcion.post(ruta(), {
      categoria: 'ADMINISTRATIVO',
      titulo: 'Nota',
      texto: 'x',
    });
    await expect(
      ctx.dbApp.deleteFrom('adjunto').where('id', '=', a.body.id).execute(),
    ).rejects.toThrow();
  });
});
