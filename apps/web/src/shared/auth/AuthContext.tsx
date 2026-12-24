import type { PortalDelUsuario, SesionActual } from '@ciep/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { alVencerLaSesion, api, ErrorDeApi, fijarCsrf } from '../api/cliente';
import { borrarSinConexion } from '../sin-conexion/cola';

/** RNF-D03: sin tocar la pantalla este tiempo, se cierra la sesión (igual que la del servidor). */
const BLOQUEO_INACTIVIDAD_MS = 30 * 60_000;

/**
 * `segundo-factor`: la contraseña ya se verificó pero falta el segundo paso (A10).
 * `sin-conexion`: no se pudo consultar la sesión porque no hay señal (D4); se reintenta al volver.
 */
type Estado = 'cargando' | 'anonimo' | 'segundo-factor' | 'autenticado' | 'sin-conexion';

interface ValorAuth {
  estado: Estado;
  sesion: SesionActual | null;
  /** Aviso para mostrar en el login (p. ej. la sesión venció por inactividad). */
  aviso: string | null;
  iniciarSesion: (correo: string, password: string) => Promise<void>;
  /** Completa el segundo factor con el código de la app o uno de respaldo. */
  verificarSegundoFactor: (codigo: string) => Promise<void>;
  /** Vuelve a pedir la sesión al servidor (p. ej. tras activar el segundo factor). */
  refrescarSesion: () => Promise<void>;
  cerrarSesion: () => Promise<void>;
  portal: (codigo: string) => PortalDelUsuario | undefined;
  puede: (codigoPortal: string, recurso: string, accion: string) => boolean;
  /** Alcance del permiso (todos o propio), o null si el rol no lo tiene. Solo para ocultar opciones. */
  alcance: (codigoPortal: string, recurso: string, accion: string) => 'todos' | 'propio' | null;
}

const Contexto = createContext<ValorAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>('cargando');
  const [sesion, setSesion] = useState<SesionActual | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const aplicar = useCallback((nueva: SesionActual | null) => {
    fijarCsrf(nueva?.csrfToken ?? null);
    setSesion(nueva);
    setEstado(!nueva ? 'anonimo' : nueva.segundoFactor ? 'segundo-factor' : 'autenticado');
  }, []);

  const consultar = useCallback(() => {
    api<SesionActual>('GET', '/auth/me')
      .then(aplicar)
      .catch((err) => {
        if (err instanceof ErrorDeApi && err.codigo === 'SIN_CONEXION') setEstado('sin-conexion');
        else aplicar(null);
      });
  }, [aplicar]);

  useEffect(() => {
    consultar();
  }, [consultar]);

  // Sin señal al abrir: se vuelve a consultar apenas vuelve la conexión.
  useEffect(() => {
    if (estado !== 'sin-conexion') return;
    window.addEventListener('online', consultar);
    return () => window.removeEventListener('online', consultar);
  }, [estado, consultar]);

  // RNF-D03 · bloqueo por inactividad: en un celular olvidado no queda nada a la vista. Lo guardado sin
  // señal no se borra (está cifrado y vence solo); lo borra "Salir".
  useEffect(() => {
    if (estado !== 'autenticado') return;
    let ultima = Date.now();
    const tocar = () => {
      ultima = Date.now();
    };
    const revisar = () => {
      if (Date.now() - ultima < BLOQUEO_INACTIVIDAD_MS) return;
      void api('POST', '/auth/logout').catch(() => undefined);
      aplicar(null);
      setAviso('Por seguridad, cerramos la sesión después de 30 minutos sin uso.');
    };
    const eventos = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    eventos.forEach((e) => window.addEventListener(e, tocar, { passive: true }));
    document.addEventListener('visibilitychange', revisar);
    const t = setInterval(revisar, 30_000);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, tocar));
      document.removeEventListener('visibilitychange', revisar);
      clearInterval(t);
    };
  }, [estado, aplicar]);

  useEffect(
    () =>
      alVencerLaSesion(() => {
        aplicar(null);
        setAviso('Tu sesión venció por inactividad. Volvé a iniciar sesión.');
      }),
    [aplicar],
  );

  const valor = useMemo<ValorAuth>(
    () => ({
      estado,
      sesion,
      aviso,
      async iniciarSesion(correo, password) {
        aplicar(await api<SesionActual>('POST', '/auth/login', { correo, password }));
        setAviso(null);
      },
      async verificarSegundoFactor(codigo) {
        aplicar(await api<SesionActual>('POST', '/auth/2fa/verificar', { codigo }));
      },
      async refrescarSesion() {
        aplicar(await api<SesionActual>('GET', '/auth/me'));
      },
      async cerrarSesion() {
        await borrarSinConexion();
        try {
          await api('POST', '/auth/logout');
        } catch (err) {
          if (!(err instanceof ErrorDeApi)) throw err;
        }
        aplicar(null);
        setAviso(null);
      },
      portal: (codigo) => sesion?.portales.find((p) => p.codigo === codigo),
      alcance: (codigoPortal, recurso, accion) =>
        sesion?.portales.find((p) => p.codigo === codigoPortal)?.alcances[`${recurso}.${accion}`] ??
        null,
      puede: (codigoPortal, recurso, accion) =>
        sesion?.portales
          .find((p) => p.codigo === codigoPortal)
          ?.permisos.includes(`${recurso}.${accion}`) ?? false,
    }),
    [estado, sesion, aviso, aplicar],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAuth(): ValorAuth {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return valor;
}
