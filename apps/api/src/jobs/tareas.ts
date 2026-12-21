import type { Deps } from '../core/http/deps';
import { evaluacionDiaria } from '../modules/alertas/evaluacion';
import { tareaDiariaDai } from '../modules/dai-directorio/tarea-diaria';

const CADA_MINUTOS = 15;

/**
 * Tareas periódicas de la API. RN-13: la evaluación diaria de alertas se intenta cada 15 minutos y corre
 * una sola vez por día de Córdoba (la base lo garantiza con `tarea_diaria`, aunque haya varias instancias).
 * Los logs llevan solo cantidades: nunca datos de pacientes.
 */
export function programarTareas(deps: Pick<Deps, 'db' | 'logger'>): () => void {
  let corriendo = false;
  const correr = async () => {
    if (corriendo) return;
    corriendo = true;
    try {
      const r = await evaluacionDiaria(deps.db);
      if (r) deps.logger.info(r, 'evaluación diaria de alertas terminada');
    } catch (err) {
      deps.logger.error(
        { err: { message: (err as Error).message } },
        'falló la evaluación diaria de alertas',
      );
    }
    // Fase 2: cada tarea en su propio intento, para que una falla no frene a la otra.
    try {
      const dai = await tareaDiariaDai(deps.db);
      if (dai) deps.logger.info(dai, 'tarea diaria del DAI terminada');
    } catch (err) {
      deps.logger.error(
        { err: { message: (err as Error).message } },
        'falló la tarea diaria del DAI',
      );
    } finally {
      corriendo = false;
    }
  };
  const inicial = setTimeout(() => void correr(), 10_000);
  const periodica = setInterval(() => void correr(), CADA_MINUTOS * 60_000);
  inicial.unref();
  periodica.unref();
  return () => {
    clearTimeout(inicial);
    clearInterval(periodica);
  };
}
