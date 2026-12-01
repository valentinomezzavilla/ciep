import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  fotoDeRolesDeSistema,
  limpiarUsuarios,
  restaurarRolesDeSistema,
  type Cliente,
  type Contexto,
} from './helpers';

let ctx: Contexto;
let foto: Awaited<ReturnType<typeof fotoDeRolesDeSistema>>;
let admin: Cliente;

beforeAll(async () => {
  ctx = crearContexto();
  foto = await fotoDeRolesDeSistema(ctx.db);
});
afterAll(() => ctx.cerrar());
beforeEach(async () => {
  await limpiarUsuarios(ctx.db);
  await crearUsuarioDePrueba(ctx.db, {
    correo: 'admin@ciep.example',
    accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
  });
  admin = await entrar(ctx.app, 'admin@ciep.example');
});
afterEach(() => restaurarRolesDeSistema(ctx.db, foto));

const ver = { recurso: 'agenda', accion: 'ver', alcance: 'todos' };

async function rol(codigo: string) {
  const lista = await admin.get('/api/v1/roles?todos=1');
  return lista.body.find((r: { codigo: string }) => r.codigo === codigo);
}

const cuerpoDe = (r: {
  nombre: string;
  descripcion: string | null;
  requiere2fa: boolean;
  permisos: unknown[];
}) => ({
  nombre: r.nombre,
  descripcion: r.descripcion,
  requiere2fa: r.requiere2fa,
  permisos: r.permisos,
});

describe('RF-06 · consultar roles y permisos', () => {
  it('lista los cinco roles del sistema con sus permisos y cantidad de usuarios', async () => {
    const res = await admin.get('/api/v1/roles');
    expect(res.status).toBe(200);
    expect(res.body.map((r: { codigo: string }) => r.codigo).sort()).toEqual(
      ['ADMINISTRADOR', 'ADMINISTRATIVO', 'COORDINACION', 'DIRECCION', 'PROFESIONAL'].sort(),
    );
    const administrador = await rol('ADMINISTRADOR');
    expect(administrador.cantidadUsuarios).toBe(1);
    expect(administrador.esSistema).toBe(true);
    expect(administrador.permisos).toContainEqual({
      recurso: 'usuarios',
      accion: 'editar',
      alcance: 'todos',
    });
  });

  it('expone el catálogo de recursos y acciones para armar la matriz', async () => {
    const res = await admin.get('/api/v1/roles/catalogo-permisos');
    expect(res.status).toBe(200);
    const historial = res.body.find((r: { recurso: string }) => r.recurso === 'historial_clinico');
    expect(historial).toMatchObject({ clinico: true, acciones: ['ver', 'crear', 'editar'] });
  });

  it('Dirección puede ver los roles pero no modificarlos', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'dir@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'DIRECCION' }],
    });
    const dir = await entrar(ctx.app, 'dir@ciep.example');
    expect((await dir.get('/api/v1/roles')).status).toBe(200);
    const r = await rol('COORDINACION');
    expect((await dir.put(`/api/v1/roles/${r.id}`, cuerpoDe(r))).status).toBe(403);
    expect((await dir.post('/api/v1/roles', { nombre: 'X', permisos: [] })).status).toBe(403);
  });

  it('el personal sin permiso sobre usuarios y roles no los ve', async () => {
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    const prof = await entrar(ctx.app, 'prof@ciep.example');
    expect((await prof.get('/api/v1/roles')).status).toBe(403);
    expect((await prof.get('/api/v1/roles/catalogo-permisos')).status).toBe(403);
  });
});

describe('RF-06 · crear y editar roles', () => {
  it('crea un rol propio con sus permisos y código derivado del nombre', async () => {
    const res = await admin.post('/api/v1/roles', {
      nombre: 'Psicopedagogía',
      descripcion: 'Equipo de psicopedagogía',
      permisos: [ver, { recurso: 'pacientes', accion: 'ver', alcance: 'propio' }],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      codigo: 'PSICOPEDAGOGIA',
      esSistema: false,
      activo: true,
      requiere2fa: false,
      cantidadUsuarios: 0,
    });
    expect(res.body.permisos).toHaveLength(2);
  });

  it('dos roles con nombres que dan el mismo código reciben códigos distintos', async () => {
    const a = await admin.post('/api/v1/roles', { nombre: 'Apoyo', permisos: [] });
    const b = await admin.post('/api/v1/roles', { nombre: 'Ápoyo!', permisos: [] });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(a.body.codigo).not.toBe(b.body.codigo);
  });

  it('rechaza nombres repetidos, permisos inexistentes y combinaciones inválidas', async () => {
    await admin.post('/api/v1/roles', { nombre: 'Apoyo', permisos: [] });
    expect((await admin.post('/api/v1/roles', { nombre: 'apoyo', permisos: [] })).status).toBe(409);
    const inexistente = await admin.post('/api/v1/roles', {
      nombre: 'Otro',
      permisos: [{ recurso: 'inventado', accion: 'ver', alcance: 'todos' }],
    });
    expect(inexistente.status).toBe(400);
    const invalida = await admin.post('/api/v1/roles', {
      nombre: 'Otro',
      permisos: [{ recurso: 'auditoria', accion: 'archivar', alcance: 'todos' }],
    });
    expect(invalida.status).toBe(400);
    const repetida = await admin.post('/api/v1/roles', { nombre: 'Otro', permisos: [ver, ver] });
    expect(repetida.status).toBe(400);
  });

  it('los cambios de permisos se aplican de inmediato en el servidor', async () => {
    const creado = await admin.post('/api/v1/roles', { nombre: 'Auditores', permisos: [] });
    await crearUsuarioDePrueba(ctx.db, { correo: 'aud@ciep.example' });
    await ctx.db
      .insertInto('acceso_usuario')
      .values({
        usuario_id: (
          await ctx.db
            .selectFrom('usuario')
            .select('id')
            .where('correo', '=', 'aud@ciep.example')
            .executeTakeFirstOrThrow()
        ).id,
        portal_id: (
          await ctx.db
            .selectFrom('portal')
            .select('id')
            .where('codigo', '=', 'CENTRO')
            .executeTakeFirstOrThrow()
        ).id,
        rol_id: creado.body.id,
      })
      .execute();
    const aud = await entrar(ctx.app, 'aud@ciep.example');
    expect((await aud.get('/api/v1/auditoria')).status).toBe(403);

    const otorga = await admin.put(`/api/v1/roles/${creado.body.id}`, {
      nombre: 'Auditores',
      descripcion: null,
      requiere2fa: false,
      permisos: [{ recurso: 'auditoria', accion: 'ver', alcance: 'todos' }],
    });
    expect(otorga.status).toBe(200);
    expect((await aud.get('/api/v1/auditoria')).status).toBe(200); // misma sesión, sin volver a ingresar

    const quita = await admin.put(`/api/v1/roles/${creado.body.id}`, { ...cuerpoDe(creado.body) });
    expect(quita.status).toBe(200);
    expect((await aud.get('/api/v1/auditoria')).status).toBe(403);
  });

  it('A1: el Administrador puede otorgar lectura clínica a un rol y queda marcado como cambio clínico', async () => {
    const coord = await rol('COORDINACION');
    const permisos = [
      ...coord.permisos,
      { recurso: 'historial_clinico', accion: 'crear', alcance: 'propio' },
    ];
    const res = await admin.put(`/api/v1/roles/${coord.id}`, { ...cuerpoDe(coord), permisos });
    expect(res.status).toBe(200);
    const evento = await ctx.db
      .selectFrom('evento_auditoria')
      .select('detalle')
      .where('accion', '=', 'ROL_EDITADO')
      .where('recurso_id', '=', coord.id)
      .orderBy('id', 'desc')
      .executeTakeFirstOrThrow();
    expect(evento.detalle).toMatchObject({
      agregados: ['historial_clinico.crear:propio'],
      quitados: [],
      cambioClinico: true,
    });
  });

  it('no permite editar los permisos del rol que uno mismo tiene asignado', async () => {
    const propio = await rol('ADMINISTRADOR');
    const res = await admin.put(`/api/v1/roles/${propio.id}`, {
      ...cuerpoDe(propio),
      permisos: [
        ...propio.permisos,
        { recurso: 'historial_clinico', accion: 'ver', alcance: 'todos' },
      ],
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ROL_PROPIO');
  });

  it('el rol Administrador no puede perder la gestión de usuarios ni el segundo factor', async () => {
    // Lo edita una persona con otro rol que también gestiona roles (quien tiene el rol no puede editarlo).
    const gestores = await admin.post('/api/v1/roles', {
      nombre: 'Gestores',
      permisos: ['ver', 'crear', 'editar', 'archivar'].map((accion) => ({
        recurso: 'usuarios',
        accion,
        alcance: 'todos',
      })),
    });
    const gestor = await crearUsuarioDePrueba(ctx.db, { correo: 'gestor@ciep.example' });
    await ctx.db
      .insertInto('acceso_usuario')
      .values({
        usuario_id: gestor.id,
        portal_id: (
          await ctx.db
            .selectFrom('portal')
            .select('id')
            .where('codigo', '=', 'CENTRO')
            .executeTakeFirstOrThrow()
        ).id,
        rol_id: gestores.body.id,
      })
      .execute();
    const otro = await entrar(ctx.app, 'gestor@ciep.example');
    const adm = await rol('ADMINISTRADOR');
    const sinGestion = await otro.put(`/api/v1/roles/${adm.id}`, {
      ...cuerpoDe(adm),
      permisos: adm.permisos.filter((p: { recurso: string }) => p.recurso !== 'usuarios'),
    });
    expect(sinGestion.status).toBe(400);
    expect(sinGestion.body.error.code).toBe('ADMINISTRADOR_SIN_GESTION');
    const sin2fa = await otro.put(`/api/v1/roles/${adm.id}`, {
      ...cuerpoDe(adm),
      requiere2fa: false,
    });
    expect(sin2fa.status).toBe(400);
    expect(sin2fa.body.error.code).toBe('SEGUNDO_FACTOR_OBLIGATORIO');
  });

  it('Dirección tampoco puede dejar de exigir el segundo factor', async () => {
    const dir = await rol('DIRECCION');
    const res = await admin.put(`/api/v1/roles/${dir.id}`, {
      ...cuerpoDe(dir),
      requiere2fa: false,
    });
    expect(res.status).toBe(400);
  });

  it('un rol que pasa a exigir el segundo factor corta las sesiones de quienes lo tienen', async () => {
    const creado = await admin.post('/api/v1/roles', { nombre: 'Sensible', permisos: [ver] });
    const usuario = await crearUsuarioDePrueba(ctx.db, { correo: 'sens@ciep.example' });
    await ctx.db
      .insertInto('acceso_usuario')
      .values({
        usuario_id: usuario.id,
        portal_id: (
          await ctx.db
            .selectFrom('portal')
            .select('id')
            .where('codigo', '=', 'CENTRO')
            .executeTakeFirstOrThrow()
        ).id,
        rol_id: creado.body.id,
      })
      .execute();
    const sens = await entrar(ctx.app, 'sens@ciep.example');
    expect((await sens.get('/api/v1/auth/me')).status).toBe(200);
    const res = await admin.put(`/api/v1/roles/${creado.body.id}`, {
      ...cuerpoDe(creado.body),
      requiere2fa: true,
    });
    expect(res.status).toBe(200);
    expect((await sens.get('/api/v1/auth/me')).status).toBe(401);
  });
});

describe('RF-06 · archivar roles', () => {
  it('archiva un rol propio sin usuarios y no se puede asignar a nadie', async () => {
    const creado = await admin.post('/api/v1/roles', { nombre: 'Temporal', permisos: [] });
    const archivado = await admin.post(`/api/v1/roles/${creado.body.id}/archivar`);
    expect(archivado.status).toBe(200);
    expect(archivado.body.activo).toBe(false);
    expect(
      (await admin.get('/api/v1/roles')).body.some((r: { id: string }) => r.id === creado.body.id),
    ).toBe(false);

    const nuevo = await admin.post('/api/v1/usuarios', {
      correo: 'n@ciep.example',
      nombre: 'N',
      apellido: 'N',
      accesos: [{ portal: 'CENTRO', rolId: creado.body.id }],
    });
    expect(nuevo.status).toBe(400);

    const reactivado = await admin.post(`/api/v1/roles/${creado.body.id}/reactivar`);
    expect(reactivado.body.activo).toBe(true);
  });

  it('no archiva roles del sistema ni roles con usuarios', async () => {
    const sistema = await rol('PROFESIONAL');
    const a = await admin.post(`/api/v1/roles/${sistema.id}/archivar`);
    expect(a.status).toBe(400);
    expect(a.body.error.code).toBe('ROL_DE_SISTEMA');

    const creado = await admin.post('/api/v1/roles', { nombre: 'Con gente', permisos: [] });
    const usuario = await crearUsuarioDePrueba(ctx.db, { correo: 'x@ciep.example' });
    await ctx.db
      .insertInto('acceso_usuario')
      .values({
        usuario_id: usuario.id,
        portal_id: (
          await ctx.db
            .selectFrom('portal')
            .select('id')
            .where('codigo', '=', 'CENTRO')
            .executeTakeFirstOrThrow()
        ).id,
        rol_id: creado.body.id,
      })
      .execute();
    const b = await admin.post(`/api/v1/roles/${creado.body.id}/archivar`);
    expect(b.status).toBe(409);
    expect(b.body.error.code).toBe('ROL_EN_USO');
  });
});
