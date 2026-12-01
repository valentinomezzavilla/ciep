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

/** `segundo-factor`: la contraseña ya se verificó pero falta el segundo paso (A10). */
type Estado = 'cargando' | 'anonimo' | 'segundo-factor' | 'autenticado';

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

  useEffect(() => {
    api<SesionActual>('GET', '/auth/me')
      .then(aplicar)
      .catch(() => aplicar(null));
  }, [aplicar]);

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
