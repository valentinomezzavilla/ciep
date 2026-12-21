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
 * Desde la Fase 2 suma la matriz del portal DAI: copia independiente de fase-2-plan.md §5.2 (D-054).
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
    // Fase 2 · portal DAI (§5.2).
    dai_directorio: 'V C E A',
    dai_domicilio: 'V',
    dai_documentacion: 'V C A',
    instituciones: 'V C E A',
    dai_solicitudes: 'V C E A',
    dai_asignaciones: 'V C E A',
    dai_cronograma: 'V C E',
    dai_acompanamientos: 'V C E',
    dai_pacientes: 'V',
    dai_plan: 'V C E',
    dai_informes: 'V C E',
    dai_informes_revision: 'E',
    dai_informes_envio: 'V C',
    dai_comunicaciones: 'V C A',
    dai_reportes: 'V',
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
    // Fase 2: lectura de todo, sin domicilios (RN-D15).
    dai_directorio: 'V',
    dai_documentacion: 'V',
    instituciones: 'V',
    dai_solicitudes: 'V',
    dai_asignaciones: 'V',
    dai_cronograma: 'V',
    dai_acompanamientos: 'V',
    dai_pacientes: 'V',
    dai_plan: 'V',
    dai_informes: 'V',
    dai_informes_envio: 'V',
    dai_comunicaciones: 'V',
    dai_reportes: 'V',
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
    // Fase 2: Coordinación del DAI (D-054 §3.1).
    dai_directorio: 'V C E A',
    dai_domicilio: 'V',
    dai_documentacion: 'V C A',
    instituciones: 'V C E A',
    dai_solicitudes: 'V C E A',
    dai_asignaciones: 'V* C* E* A*',
    dai_cronograma: 'V* C* E*',
    dai_acompanamientos: 'V* E*',
    dai_pacientes: 'V*',
    dai_plan: 'V* C* E*',
    dai_informes: 'V*',
    dai_informes_revision: 'E*',
    dai_informes_envio: 'V* C*',
    dai_comunicaciones: 'V* C* A*',
    dai_reportes: 'V*',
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
    // Fase 2: carga sin contenido clínico, salvo el registro de comunicaciones (§5.2).
    dai_directorio: 'V C E',
    dai_domicilio: 'V',
    dai_documentacion: 'V C A',
    instituciones: 'V C E',
    dai_solicitudes: 'V C E',
    dai_asignaciones: 'V',
    dai_cronograma: 'V',
    dai_acompanamientos: 'V',
    dai_pacientes: 'V',
    dai_comunicaciones: 'V C',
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
  // Fase 2 · rol nuevo (D-054 §3.2). Solo entra al portal DAI.
  PROFESIONAL_DAI: {
    equipos: 'V',
    mensajes: 'V C',
    dai_directorio: 'V E*',
    dai_domicilio: 'V*',
    dai_documentacion: 'V* C*',
    instituciones: 'V*',
    dai_asignaciones: 'V*',
    dai_cronograma: 'V*',
    dai_acompanamientos: 'V* C* E*',
    dai_pacientes: 'V*',
    dai_plan: 'V* C* E*',
    dai_informes: 'V* C* E*',
    dai_comunicaciones: 'V* C*',
    dai_reportes: 'V*',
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
    'el rol %s tiene exactamente los permisos de la sección 11 y del plan DAI §5.2',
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
    const clinicos = Object.keys(esperado('ADMINISTRATIVO')).filter((k) =>
      RECURSOS_CLINICOS.includes(k.split('.')[0] ?? ''),
    );
    // Única excepción aprobada en el plan DAI (§5.2): Recepción registra comunicaciones con la
    // institución o la familia (fecha, medio y un resumen breve), pero no ve plan ni informes.
    expect(clinicos.sort()).toEqual(['dai_comunicaciones.crear', 'dai_comunicaciones.ver']);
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
    expect(clinico.sort()).toEqual([
      'dai_comunicaciones.ver',
      'dai_informes.ver',
      'dai_informes_envio.ver',
      'dai_plan.ver',
      'historial_clinico.ver',
      'plan_terapeutico.ver',
    ]);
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
