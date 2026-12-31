import { PORTALES } from '@ciep/shared';
import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

/** El frontend solo oculta opciones; el servidor valida cada petición (AD-04). Alcanza con uno de los permisos. */
export function RequierePermiso({
  portal = PORTALES.CENTRO,
  recurso,
  accion,
  o,
  children,
}: {
  /** El permiso se mira con el rol de este portal (por defecto, el Centro). */
  portal?: string;
  recurso: string;
  accion: string;
  /** Alternativa: otro [recurso, acción] que también habilita la pantalla. */
  o?: [string, string];
  children: React.ReactNode;
}) {
  const { puede } = useAuth();
  const permitido = puede(portal, recurso, accion) || (o ? puede(portal, o[0], o[1]) : false);
  const inicio = portal === PORTALES.DAI ? '/dai' : '/centro';
  return permitido ? <>{children}</> : <Navigate to={inicio} replace />;
}
