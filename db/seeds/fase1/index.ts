/**
 * Seed de las Fases 1 y 2: usuarios FICTICIOS para desarrollo y demostración (A.7: nunca datos reales).
 * Es idempotente: se puede correr varias veces. Los catálogos (portales, roles, permisos) los crean las migraciones.
 *
 *   npm run db:seed
 */
import { crearDb } from '../../../apps/api/src/core/db';
import { hashearPassword } from '../../../apps/api/src/core/auth/passwords';
import { sembrarEtapa3 } from './etapa3';
import { sembrarEtapa4 } from './etapa4';
import { sembrarEtapa5 } from './etapa5';
import { sembrarEtapa6 } from './etapa6';
import { sembrarEtapa7 } from './etapa7';
import { sembrarEtapa8 } from './etapa8';
import { sembrarEtapa9 } from './etapa9';
import { sembrarD1 } from '../fase2/d1';
import { sembrarD2 } from '../fase2/d2';
import { sembrarD3 } from '../fase2/d3';

interface UsuarioSeed {
  correo: string;
  nombre: string;
  apellido: string;
  estado: 'ACTIVO' | 'INACTIVO' | 'PENDIENTE';
  accesos: { portal: string; rol: string }[];
}

const USUARIOS: UsuarioSeed[] = [
  {
    correo: 'admin@ciep.example',
    nombre: 'Alma',
    apellido: 'Administradora',
    estado: 'ACTIVO',
    accesos: [
      { portal: 'CENTRO', rol: 'ADMINISTRADOR' },
      { portal: 'DAI', rol: 'ADMINISTRADOR' },
    ],
  },
  {
    correo: 'direccion@ciep.example',
    nombre: 'Darío',
    apellido: 'Dirección',
    estado: 'ACTIVO',
    accesos: [
      { portal: 'CENTRO', rol: 'DIRECCION' },
      { portal: 'DAI', rol: 'DIRECCION' },
    ],
  },
  {
    // D-045: Coordinación pasa a ser "Profesional Líder" (coordina su equipo y atiende).
    correo: 'lider@ciep.example',
    nombre: 'Lucía',
    apellido: 'Líder',
    estado: 'ACTIVO',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL_LIDER' }],
  },
  {
    correo: 'recepcion@ciep.example',
    nombre: 'Rocío',
    apellido: 'Recepción',
    estado: 'ACTIVO',
    accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRATIVO' }],
  },
  {
    correo: 'profesional@ciep.example',
    nombre: 'Pablo',
    apellido: 'Profesional',
    estado: 'ACTIVO',
    accesos: [{ portal: 'CENTRO', rol: 'PROFESIONAL' }],
  },
  {
    correo: 'profesional.dai@ciep.example',
    nombre: 'Delfina',
    apellido: 'Acompañante',
    estado: 'ACTIVO',
    // Fase 2 (D-054 §3.2): rol Profesional DAI.
    accesos: [{ portal: 'DAI', rol: 'PROFESIONAL_DAI' }],
  },
  {
    correo: 'baja@ciep.example',
    nombre: 'Bruno',
    apellido: 'Inactivo',
    estado: 'INACTIVO',
    accesos: [],
  },
  {
    correo: 'pendiente@ciep.example',
    nombre: 'Paula',
    apellido: 'Pendiente',
    estado: 'PENDIENTE',
    accesos: [],
  },
];

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('El seed de desarrollo no se ejecuta en producción.');
  }
  const databaseUrl = process.env.MIGRATION_DATABASE_URL;
  const password = process.env.SEED_PASSWORD;
  if (!databaseUrl) throw new Error('Falta MIGRATION_DATABASE_URL');
  if (!password || password.length < 12)
    throw new Error('SEED_PASSWORD debe tener al menos 12 caracteres');

  const db = crearDb(databaseUrl);
  const hash = await hashearPassword(password);
  try {
    for (const u of USUARIOS) {
      const existente = await db
        .selectFrom('usuario')
        .select('id')
        .where('correo', '=', u.correo)
        .executeTakeFirst();
      const id =
        existente?.id ??
        (
          await db
            .insertInto('usuario')
            .values({
              correo: u.correo,
              nombre: u.nombre,
              apellido: u.apellido,
              estado: u.estado,
              password_hash: u.estado === 'PENDIENTE' ? null : hash,
            })
            .returning('id')
            .executeTakeFirstOrThrow()
        ).id;

      for (const acceso of u.accesos) {
        const portal = await db
          .selectFrom('portal')
          .select('id')
          .where('codigo', '=', acceso.portal)
          .executeTakeFirstOrThrow();
        const rol = await db
          .selectFrom('rol')
          .select('id')
          .where('codigo', '=', acceso.rol)
          .executeTakeFirstOrThrow();
        await db
          .insertInto('acceso_usuario')
          .values({ usuario_id: id, portal_id: portal.id, rol_id: rol.id })
          .onConflict((oc) => oc.columns(['usuario_id', 'portal_id']).doNothing())
          .execute();
      }
    }
    const etapa3 = await sembrarEtapa3(db);
    await sembrarEtapa4(db);
    const etapa5 = await sembrarEtapa5(db);
    const etapa6 = await sembrarEtapa6(db);
    const etapa7 = await sembrarEtapa7(db);
    const etapa8 = await sembrarEtapa8(db);
    const etapa9 = await sembrarEtapa9(db);
    const d1 = await sembrarD1(db);
    const d2 = await sembrarD2(db);
    const d3 = await sembrarD3(db);
    console.log(
      `Seed listo: ${USUARIOS.length} usuarios ficticios (contraseña = SEED_PASSWORD), ${etapa3}; ${etapa5}; ${etapa6}; ${etapa7}; ${etapa8}; ${etapa9}; ${d1}; ${d2}; ${d3}.`,
    );
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
