import type { Db } from '../../core/db';
import { ErrorApp, noEncontrado } from '../../core/http/errores';

/** Un paciente archivado no se modifica: hay que reactivarlo primero. */
export async function exigirPacienteActivo(db: Db, id: string): Promise<void> {
  const fila = await db
    .selectFrom('paciente')
    .select('archivado_en')
    .where('persona_id', '=', id)
    .executeTakeFirst();
  if (!fila) throw noEncontrado('No se encontró el paciente');
  if (fila.archivado_en) {
    throw new ErrorApp(
      409,
      'PACIENTE_ARCHIVADO',
      'El paciente está archivado: reactivalo para modificarlo',
    );
  }
}
