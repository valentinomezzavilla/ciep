/**
 * Crea el primer Administrador de una instalación nueva (Etapa 9, D-051), sin datos ficticios y sin
 * depender del correo: imprime el enlace de invitación para definir la contraseña (vence en 72 horas).
 * El segundo factor del Administrador es opcional desde D-053 (se puede exigir desde Roles). Se niega si ya hay un Administrador
 * (activo o pendiente): los siguientes se crean desde Usuarios. Si el mismo Administrador todavía no
 * definió su contraseña, vuelve a emitir el enlace.
 *
 *   npm run db:crear-admin -- --correo persona@dominio --nombre Nombre --apellido Apellido
 *
 * Usa MIGRATION_DATABASE_URL (o, si no está, DATABASE_URL: el usuario de la API alcanza) y APP_URL.
 * En producción corre en el contenedor de herramientas o, compilado, en el de la API:
 *   node apps/api/dist/crear-administrador.js --correo … --nombre … --apellido …   (Coolify, D-052)
 */
import { correoSchema } from '@ciep/shared';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { auditar } from '../../apps/api/src/core/audit/auditoria';
import { crearDb } from '../../apps/api/src/core/db';
import { emitirToken } from '../../apps/api/src/modules/acceso/tokens';

const datosSchema = z.object({
  correo: correoSchema,
  nombre: z.string().trim().min(1, 'Falta --nombre').max(100),
  apellido: z.string().trim().min(1, 'Falta --apellido').max(100),
});

export async function crearAdministrador(
  url: string,
  appUrl: string,
  datos: z.infer<typeof datosSchema>,
): Promise<{ enlace: string; reemitido: boolean }> {
  const db = crearDb(url);
  const enlace = (token: string) =>
    `${appUrl.replace(/\/$/, '')}/restablecer?token=${encodeURIComponent(token)}`;
  try {
    const existentes = await db
      .selectFrom('acceso_usuario as a')
      .innerJoin('rol as r', 'r.id', 'a.rol_id')
      .innerJoin('usuario as u', 'u.id', 'a.usuario_id')
      .select(['u.id', 'u.correo', 'u.estado'])
      .where('r.codigo', '=', 'ADMINISTRADOR')
      .where('u.estado', '!=', 'INACTIVO')
      .execute();
    // Si el mismo Administrador sigue sin definir su contraseña (el enlace venció), se emite otro.
    const pendiente = existentes.find((u) => u.correo === datos.correo && u.estado === 'PENDIENTE');
    if (pendiente && existentes.length === 1)
      return { enlace: enlace(await emitirToken(db, pendiente.id, 'INVITACION')), reemitido: true };
    if (existentes.length)
      throw new Error(
        'Ya hay un Administrador: creá los demás usuarios desde la pantalla Usuarios',
      );
    const usuarioId = await db.transaction().execute(async (trx) => {
      const [portal, rol] = await Promise.all([
        trx
          .selectFrom('portal')
          .select('id')
          .where('codigo', '=', 'CENTRO')
          .executeTakeFirstOrThrow(),
        trx
          .selectFrom('rol')
          .select('id')
          .where('codigo', '=', 'ADMINISTRADOR')
          .executeTakeFirstOrThrow(),
      ]);
      const { id } = await trx
        .insertInto('usuario')
        .values({ correo: datos.correo, nombre: datos.nombre, apellido: datos.apellido })
        .returning('id')
        .executeTakeFirstOrThrow();
      await trx
        .insertInto('acceso_usuario')
        .values({ usuario_id: id, portal_id: portal.id, rol_id: rol.id })
        .execute();
      // Sin actor: lo creó la instalación, no un usuario. El detalle solo lleva códigos.
      await auditar(trx, {
        accion: 'USUARIO_CREADO',
        actor: { usuarioId: null },
        recurso: 'usuarios',
        recursoId: id,
        detalle: { accesos: [{ portal: 'CENTRO', rol: 'ADMINISTRADOR' }], origen: 'instalacion' },
      });
      return id;
    });
    return { enlace: enlace(await emitirToken(db, usuarioId, 'INVITACION')), reemitido: false };
  } finally {
    await db.destroy();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      correo: { type: 'string' },
      nombre: { type: 'string' },
      apellido: { type: 'string' },
    },
  });
  const url = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  const appUrl = process.env.APP_URL;
  try {
    if (!url) throw new Error('Falta MIGRATION_DATABASE_URL o DATABASE_URL');
    if (!appUrl) throw new Error('Falta APP_URL (la dirección pública del sistema)');
    const datos = datosSchema.parse(values);
    const { enlace, reemitido } = await crearAdministrador(url, appUrl, datos);
    console.log(
      reemitido
        ? `${datos.correo} todavía no definió su contraseña: enlace nuevo (el anterior ya no sirve).`
        : `Administrador creado: ${datos.correo}`,
    );
    console.log('Abrí este enlace para definir la contraseña (vence en 72 horas, un solo uso):');
    console.log(enlace);
  } catch (err) {
    console.error(
      err instanceof z.ZodError
        ? err.issues.map((i) => i.message).join('\n')
        : (err as Error).message,
    );
    process.exit(1);
  }
}
