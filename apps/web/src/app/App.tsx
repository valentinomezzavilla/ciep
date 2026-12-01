import { PORTALES, RECURSOS } from '@ciep/shared';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CentroLayout } from '../portals/centro/CentroLayout';
import { Inicio } from '../portals/centro/Inicio';
import { AuditoriaPage } from '../portals/centro/auditoria/AuditoriaPage';
import { RolesPage } from '../portals/centro/roles/RolesPage';
import { UsuariosPage } from '../portals/centro/usuarios/UsuariosPage';
import { ProximamenteDai } from '../portals/dai/ProximamenteDai';
import { Login } from '../portals/selector/Login';
import { Recuperar } from '../portals/selector/Recuperar';
import { Restablecer } from '../portals/selector/Restablecer';
import { SegundoFactor } from '../portals/selector/SegundoFactor';
import { SelectorPortal } from '../portals/selector/SelectorPortal';
import { AuthProvider, useAuth } from '../shared/auth/AuthContext';
import { Cargando } from '../shared/ui/componentes';

function RequiereSesion({ children }: { children: React.ReactNode }) {
  const { estado } = useAuth();
  const ubicacion = useLocation();
  if (estado === 'cargando') return <Cargando />;
  if (estado === 'anonimo')
    return <Navigate to="/login" replace state={{ desde: ubicacion.pathname }} />;
  if (estado === 'segundo-factor') return <Navigate to="/segundo-factor" replace />;
  return <>{children}</>;
}

/** El frontend solo oculta opciones; el servidor valida cada petición (AD-04). */
function RequierePermiso({
  recurso,
  accion,
  children,
}: {
  recurso: string;
  accion: string;
  children: React.ReactNode;
}) {
  const { puede } = useAuth();
  return puede(PORTALES.CENTRO, recurso, accion) ? (
    <>{children}</>
  ) : (
    <Navigate to="/centro" replace />
  );
}

function Raiz() {
  const { estado } = useAuth();
  if (estado === 'cargando') return <Cargando />;
  if (estado === 'segundo-factor') return <Navigate to="/segundo-factor" replace />;
  return <Navigate to={estado === 'autenticado' ? '/portales' : '/login'} replace />;
}

function RequiereSesionDai() {
  const { portal } = useAuth();
  return portal(PORTALES.DAI) ? <ProximamenteDai /> : <Navigate to="/portales" replace />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Raiz />} />
          <Route path="/login" element={<Login />} />
          <Route path="/recuperar" element={<Recuperar />} />
          <Route path="/restablecer" element={<Restablecer />} />
          <Route path="/segundo-factor" element={<SegundoFactor />} />
          <Route
            path="/portales"
            element={
              <RequiereSesion>
                <SelectorPortal />
              </RequiereSesion>
            }
          />
          <Route
            path="/centro"
            element={
              <RequiereSesion>
                <CentroLayout />
              </RequiereSesion>
            }
          >
            <Route index element={<Inicio />} />
            <Route
              path="usuarios"
              element={
                <RequierePermiso recurso={RECURSOS.USUARIOS} accion="ver">
                  <UsuariosPage />
                </RequierePermiso>
              }
            />
            <Route
              path="roles"
              element={
                <RequierePermiso recurso={RECURSOS.USUARIOS} accion="ver">
                  <RolesPage />
                </RequierePermiso>
              }
            />
            <Route
              path="auditoria"
              element={
                <RequierePermiso recurso={RECURSOS.AUDITORIA} accion="ver">
                  <AuditoriaPage />
                </RequierePermiso>
              }
            />
          </Route>
          <Route
            path="/dai/*"
            element={
              <RequiereSesion>
                <RequiereSesionDai />
              </RequiereSesion>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
