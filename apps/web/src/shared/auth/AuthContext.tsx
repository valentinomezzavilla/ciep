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

type Estado = 'cargando' | 'anonimo' | 'autenticado';

interface ValorAuth {
  estado: Estado;
  sesion: SesionActual | null;
  /** Aviso para mostrar en el login (p. ej. la sesión venció por inactividad). */
  aviso: string | null;
  iniciarSesion: (correo: string, password: string) => Promise<void>;
  cerrarSesion: () => Promise<void>;
  portal: (codigo: string) => PortalDelUsuario | undefined;
  puede: (codigoPortal: string, recurso: string, accion: string) => boolean;
}

const Contexto = createContext<ValorAuth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>('cargando');
  const [sesion, setSesion] = useState<SesionActual | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const aplicar = useCallback((nueva: SesionActual | null) => {
    fijarCsrf(nueva?.csrfToken ?? null);
    setSesion(nueva);
    setEstado(nueva ? 'autenticado' : 'anonimo');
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
