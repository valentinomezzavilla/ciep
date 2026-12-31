import {
  MAX_SINCRONIZACION,
  type ItemSincronizacion,
  type ResultadoSincronizacion,
} from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { api, ErrorDeApi } from '../api/cliente';
import { pendientesSinConexion, quitarSinConexion } from './cola';

/**
 * Fase 2 · D4 · RNF-D02: envía lo guardado sin señal. El servidor responde por jornada: lo aceptado y lo
 * rechazado salen de la cola (lo rechazado no se va a aceptar reintentando). Sin señal o sin sesión,
 * queda guardado para la próxima vez.
 */

let enCurso: Promise<void> | null = null;
let ultimosRechazos: ResultadoSincronizacion[] = [];

const avisar = (evento: string) => window.dispatchEvent(new Event(evento));

async function enviarLote(items: ItemSincronizacion[]) {
  try {
    const { resultados } = await api<{ resultados: ResultadoSincronizacion[] }>(
      'POST',
      '/dai/acompanamientos/sincronizar',
      { items },
    );
    await quitarSinConexion(resultados.map((r) => r.acompanamientoId));
    return resultados.filter((r) => r.estado === 'RECHAZADO');
  } catch (err) {
    // 400: el lote no es válido y no lo va a ser; se descarta para no reintentarlo para siempre.
    if (err instanceof ErrorDeApi && err.estado === 400) {
      await quitarSinConexion(items.map((i) => i.acompanamientoId));
      return items.map((i): ResultadoSincronizacion => ({
        acompanamientoId: i.acompanamientoId,
        estado: 'RECHAZADO',
        codigo: 'INVALIDO',
        mensaje: err.message,
      }));
    }
    throw err;
  }
}

/** Envía todo lo pendiente. Si ya hay un envío en curso, espera ese. */
export function sincronizarPendientes(): Promise<void> {
  enCurso ??= (async () => {
    const items = await pendientesSinConexion();
    if (!items.length) return;
    const rechazos: ResultadoSincronizacion[] = [];
    try {
      for (let i = 0; i < items.length; i += MAX_SINCRONIZACION)
        rechazos.push(...(await enviarLote(items.slice(i, i + MAX_SINCRONIZACION))));
    } catch {
      // Sin señal, sesión vencida o error del servidor: queda guardado.
    }
    if (rechazos.length) ultimosRechazos = [...ultimosRechazos, ...rechazos];
    avisar('ciep-cola-sincronizada');
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/** Estado de la cola para la pantalla: cuántos quedan, qué se rechazó y si hay señal. */
export function useColaSinConexion() {
  const [pendientes, setPendientes] = useState<ItemSincronizacion[]>([]);
  const [rechazos, setRechazos] = useState<ResultadoSincronizacion[]>(ultimosRechazos);
  const [enLinea, setEnLinea] = useState(() => navigator.onLine);

  const contar = useCallback(() => {
    void pendientesSinConexion()
      .then(setPendientes)
      .catch(() => setPendientes([]));
  }, []);

  useEffect(() => {
    const t = setTimeout(contar, 0);
    const alCambiar = () => contar();
    const alSincronizar = () => {
      contar();
      setRechazos(ultimosRechazos);
    };
    const conSenal = () => {
      setEnLinea(true);
      void sincronizarPendientes();
    };
    const sinSenal = () => setEnLinea(false);
    window.addEventListener('ciep-cola-cambio', alCambiar);
    window.addEventListener('ciep-cola-sincronizada', alSincronizar);
    window.addEventListener('online', conSenal);
    window.addEventListener('offline', sinSenal);
    return () => {
      clearTimeout(t);
      window.removeEventListener('ciep-cola-cambio', alCambiar);
      window.removeEventListener('ciep-cola-sincronizada', alSincronizar);
      window.removeEventListener('online', conSenal);
      window.removeEventListener('offline', sinSenal);
    };
  }, [contar]);

  // Mientras quede algo, se reintenta cada 30 segundos (el evento "online" no siempre llega).
  useEffect(() => {
    if (!pendientes.length) return;
    const t = setInterval(() => void sincronizarPendientes(), 30_000);
    return () => clearInterval(t);
  }, [pendientes.length]);

  const olvidarRechazos = useCallback(() => {
    ultimosRechazos = [];
    setRechazos([]);
  }, []);

  return { pendientes, rechazos, enLinea, olvidarRechazos };
}
