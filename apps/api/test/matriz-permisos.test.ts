import { ACCIONES, CATALOGO_PERMISOS, RECURSOS_CLINICOS } from '@ciep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  crearContexto,
  crearUsuarioDePrueba,
  entrar,
  limpiarUsuarios,
  type Contexto,
} from './helpers';

/**
 * Matriz de permisos por defecto: copia independiente de la sección 11 de fase-1-centro.md con el ajuste A1.
 * V = ver, C = crear, E = editar, A = archivar. `*` = alcance "propio". Lo que no figura = sin acceso.
 */
const MATRIZ: Record<string, Record<string, string>> = {
  // D-029 (decisión del usuario, 2026-12-01): el Administrador puede hacer todo, también lo clínico.
  ADMINISTRADOR: {
    usuarios: 'V C E A',
    auditoria: 'V',
    reglas_alerta: 'V C E',
    profesionales: 'V C E A',
    profesionales_datos_basicos: 'V',
    pacientes: 'V C E A',
    admisiones: 'V C E A',
    adjuntos: 'V C E',
    historial_clinico: 'V C E',
    plan_terapeutico: 'V C E',
    agenda: 'V C E A',
    asistencia: 'V C E',
    alertas: 'V C E',
    consultorios: 'V C E A',
    equipos: 'V C E A',
    // D-050: archivar avisos de otros (moderación).
    mensajes: 'V C A',
    reportes: 'V',
    financiadores: 'V C E A',
    // D-046: módulo Configuración (Etapa 5).
    configuracion: 'V E',
  },
  DIRECCION: {
    usuarios: 'V',
    auditoria: 'V',
    reglas_alerta: 'V',
    profesionales: 'V',
    pacientes: 'V A',
    admisiones: 'V',
    adjuntos: 'V C E',
    historial_clinico: 'V',
    plan_terapeutico: 'V',
    agenda: 'V',
    asistencia: 'V',
    alertas: 'V',
    consultorios: 'V',
    equipos: 'V',
    mensajes: 'V C',
    reportes: 'V',
    financiadores: 'V',
    configuracion: 'V',
  },
  // D-045: reemplaza a Coordinación; coordina su equipo ("propio" incluye a los integrantes que lidera).
  PROFESIONAL_LIDER: {
    reglas_alerta: 'V C E',
    profesionales: 'V* E*',
    profesionales_datos_basicos: 'V',
    pacientes: 'V* C E* A*',
    admisiones: 'V* C* E* A*',
    adjuntos: 'V* C*',
    historial_clinico: 'V* C* E*',
    plan_terapeutico: 'V* C* E*',
    agenda: 'V* C* E* A*',
    asistencia: 'V* C* E*',
    alertas: 'V* C* E*',
    consultorios: 'V',
    equipos: 'V E*',
    mensajes: 'V C',
    reportes: 'V*',
    financiadores: 'V',
  },
  // Rol "Recepción" (código interno ADMINISTRATIVO).
  ADMINISTRATIVO: {
    profesionales_datos_basicos: 'V',
    pacientes: 'V C E A',
    admisiones: 'V C E',
    adjuntos: 'V C E',
    agenda: 'V C E A',
    asistencia: 'V C E',
    consultorios: 'V',
    equipos: 'V',
    mensajes: 'V C',
    financiadores: 'V',
  },
  PROFESIONAL: {
    profesionales: 'V* E*',
    profesionales_datos_basicos: 'V',
    pacientes: 'V* A*',
    admisiones: 'V*',
    adjuntos: 'V* C*',
    historial_clinico: 'V* C* E*',
    plan_terapeutico: 'V* C* E*',
    agenda: 'V* C* E*',
    asistencia: 'V* C* E*',
    alertas: 'V* C*',
    consultorios: 'V',
    equipos: 'V',
    mensajes: 'V C',
    reportes: 'V*',
  },
};
const ACCION_POR_LETRA: Record<string, string> = {
  V: 'ver',
  C: 'crear',
  E: 'editar',
  A: 'archivar',
};

/** Convierte "V C E*" en { 'recurso.ver': 'todos', 'recurso.editar': 'propio' }. */
function esperado(rol: string): Record<string, string> {
  const resultado: Record<string, string> = {};
  for (const [recurso, acciones] of Object.entries(MATRIZ[rol] ?? {})) {
    for (const token of acciones.split(' ')) {
      resultado[`${recurso}.${ACCION_POR_LETRA[token[0] ?? '']}`] = token.endsWith('*')
        ? 'propio'
        : 'todos';
    }
  }
  return resultado;
}

let ctx: Contexto;
beforeAll(() => {
  ctx = crearContexto();
});
afterAll(() => ctx.cerrar());

describe('RF-06 · matriz de permisos como datos', () => {
  it.each(Object.keys(MATRIZ))(
    'el rol %s tiene exactamente los permisos de la sección 11',
    async (codigo) => {
      const filas = await ctx.db
        .selectFrom('rol_permiso as rp')
        .innerJoin('permiso as p', 'p.id', 'rp.permiso_id')
        .innerJoin('rol as r', 'r.id', 'rp.rol_id')
        .select(['p.recurso', 'p.accion', 'rp.alcance'])
        .where('r.codigo', '=', codigo)
        .execute();
      const real = Object.fromEntries(filas.map((f) => [`${f.recurso}.${f.accion}`, f.alcance]));
      expect(real).toEqual(esperado(codigo));
    },
  );

  it('el catálogo compartido coincide con la tabla permiso', async () => {
    const filas = await ctx.db.selectFrom('permiso').select(['recurso', 'accion']).execute();
    const enBase = filas.map((f) => `${f.recurso}.${f.accion}`).sort();
    const enCatalogo = CATALOGO_PERMISOS.flatMap((r) =>
      r.acciones.map((a) => `${r.recurso}.${a}`),
    ).sort();
    expect(enBase).toEqual(enCatalogo);
    expect(ACCIONES.length).toBe(4);
  });
});

describe('A1 · D-029 · RN-16 · RN-17 · permisos clínicos por defecto', () => {
  it('el personal administrativo no tiene permisos clínicos (RN-16)', () => {
    for (const recurso of RECURSOS_CLINICOS) {
      expect(
        Object.keys(esperado('ADMINISTRATIVO')).filter((k) => k.startsWith(`${recurso}.`)),
      ).toEqual([]);
    }
  });

  it('el Administrador tiene todos los permisos del catálogo, con alcance "todos" (D-029)', async () => {
    const filas = await ctx.db
      .selectFrom('rol_permiso as rp')
      .innerJoin('rol as r', 'r.id', 'rp.rol_id')
      .select('rp.alcance')
      .where('r.codigo', '=', 'ADMINISTRADOR')
      .execute();
    const total = CATALOGO_PERMISOS.reduce((n, r) => n + r.acciones.length, 0);
    expect(filas).toHaveLength(total);
    expect(filas.every((f) => f.alcance === 'todos')).toBe(true);
  });

  it('Dirección solo puede leer lo clínico', () => {
    const clinico = Object.keys(esperado('DIRECCION')).filter((k) =>
      RECURSOS_CLINICOS.includes(k.split('.')[0] ?? ''),
    );
    expect(clinico.sort()).toEqual(['historial_clinico.ver', 'plan_terapeutico.ver']);
  });

  it('el servidor entrega a cada sesión los permisos y alcances de su rol', async () => {
    await limpiarUsuarios(ctx.db);
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'prof@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
    });
    await crearUsuarioDePrueba(ctx.db, {
      correo: 'admin@ciep.example',
      accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }],
    });
    const prof = await entrar(ctx.app, 'prof@ciep.example');
    const admin = await entrar(ctx.app, 'admin@ciep.example');
    const centroProf = (await prof.get('/api/v1/auth/me')).body.portales[0];
    const centroAdmin = (await admin.get('/api/v1/auth/me')).body.portales[0];
    expect(centroProf.permisos).toContain('historial_clinico.editar');
    expect(centroProf.alcances['historial_clinico.editar']).toBe('propio');
    // D-045: el Profesional ve completa solo su ficha; de los demás, datos básicos.
    expect(centroProf.alcances['profesionales.ver']).toBe('propio');
    expect(centroProf.alcances['profesionales_datos_basicos.ver']).toBe('todos');
    expect(centroAdmin.permisos).toContain('historial_clinico.ver');
    await limpiarUsuarios(ctx.db);
  });
});
