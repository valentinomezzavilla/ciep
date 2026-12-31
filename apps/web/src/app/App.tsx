import { PORTALES, RECURSOS } from '@ciep/shared';
import { lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { NotificacionesPage } from '../portals/centro/notificaciones/NotificacionesPage';
import { DaiLayout } from '../portals/dai/DaiLayout';
import { AcompanamientoFicha } from '../portals/dai/acompanamientos/AcompanamientoFicha';
import { AgendaDai } from '../portals/dai/acompanamientos/AgendaDai';
import { HoyDai } from '../portals/dai/acompanamientos/HoyDai';
import { AsignacionFicha } from '../portals/dai/asignaciones/AsignacionFicha';
import { PacienteDaiFicha, PacientesDaiPage } from '../portals/dai/pacientes/PacientesDai';
import { AsignacionesPage } from '../portals/dai/asignaciones/AsignacionesPage';
import { SolicitudFicha } from '../portals/dai/solicitudes/SolicitudFicha';
import { SolicitudesPage } from '../portals/dai/solicitudes/SolicitudesPage';
import { InicioDai } from '../portals/dai/InicioDai';
import { DaiFicha } from '../portals/dai/directorio/DaiFicha';
import { DirectorioPage } from '../portals/dai/directorio/DirectorioPage';
import { InstitucionFicha } from '../portals/dai/instituciones/InstitucionFicha';
import { InstitucionesPage } from '../portals/dai/instituciones/InstitucionesPage';
import { ZonasPage } from '../portals/dai/zonas/ZonasPage';
import { Login } from '../portals/selector/Login';
import { Recuperar } from '../portals/selector/Recuperar';
import { Restablecer } from '../portals/selector/Restablecer';
import { SegundoFactor } from '../portals/selector/SegundoFactor';
import { SelectorPortal } from '../portals/selector/SelectorPortal';
import { AuthProvider, useAuth } from '../shared/auth/AuthContext';
import { RequierePermiso } from '../shared/auth/RequierePermiso';
import { Diferido } from '../shared/ui/Diferido';
import { Cargando, TarjetaCentrada } from '../shared/ui/componentes';

function RequiereSesion({ children }: { children: React.ReactNode }) {
  const { estado } = useAuth();
  const ubicacion = useLocation();
  if (estado === 'cargando') return <Cargando />;
  if (estado === 'anonimo')
    return <Navigate to="/login" replace state={{ desde: ubicacion.pathname }} />;
  if (estado === 'segundo-factor') return <Navigate to="/segundo-factor" replace />;
  if (estado === 'sin-conexion') return <SinConexion />;
  return <>{children}</>;
}

// Aparte del resto: trae la librería del mapa, que solo usa Dirección (los DAI entran desde el celular).
const MapaPage = lazy(() =>
  import('../portals/dai/mapa/MapaPage').then((m) => ({ default: m.MapaPage })),
);

// El portal DAI queda en el archivo principal: es el que tiene que abrir sin señal (D4).
const RutasCentro = lazy(() =>
  import('../portals/centro/RutasCentro').then((m) => ({ default: m.RutasCentro })),
);

/** D4: se abrió la app sin señal. Lo guardado en el celular se envía solo cuando vuelve la conexión. */
function SinConexion() {
  return (
    <TarjetaCentrada titulo="Sin conexión">
      <p>No hay señal para abrir la sesión.</p>
      <p className="ayuda">
        Lo que registraste sin señal sigue guardado en el celular y se envía solo cuando vuelve la
        conexión, después de entrar.
      </p>
      <button className="boton primario" onClick={() => window.location.reload()}>
        Reintentar
      </button>
    </TarjetaCentrada>
  );
}

/** Pantalla del portal DAI que exige un permiso del rol DAI. */
const Dai = ({ recurso, children }: { recurso: string; children: React.ReactNode }) => (
  <RequierePermiso portal={PORTALES.DAI} recurso={recurso} accion="ver">
    {children}
  </RequierePermiso>
);

function Raiz() {
  const { estado } = useAuth();
  if (estado === 'cargando') return <Cargando />;
  if (estado === 'segundo-factor') return <Navigate to="/segundo-factor" replace />;
  return <Navigate to={estado === 'autenticado' ? '/portales' : '/login'} replace />;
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
            path="/centro/*"
            element={
              <RequiereSesion>
                <Diferido>
                  <RutasCentro />
                </Diferido>
              </RequiereSesion>
            }
          />
          <Route
            path="/dai"
            element={
              <RequiereSesion>
                <DaiLayout />
              </RequiereSesion>
            }
          >
            <Route index element={<InicioDai />} />
            <Route
              path="solicitudes"
              element={
                <Dai recurso={RECURSOS.DAI_SOLICITUDES}>
                  <SolicitudesPage />
                </Dai>
              }
            />
            <Route
              path="solicitudes/:id"
              element={
                <Dai recurso={RECURSOS.DAI_SOLICITUDES}>
                  <SolicitudFicha />
                </Dai>
              }
            />
            <Route
              path="asignaciones"
              element={
                <Dai recurso={RECURSOS.DAI_ASIGNACIONES}>
                  <AsignacionesPage />
                </Dai>
              }
            />
            <Route
              path="asignaciones/:id"
              element={
                <Dai recurso={RECURSOS.DAI_ASIGNACIONES}>
                  <AsignacionFicha />
                </Dai>
              }
            />
            <Route
              path="hoy"
              element={
                <Dai recurso={RECURSOS.DAI_ACOMPANAMIENTOS}>
                  <HoyDai />
                </Dai>
              }
            />
            <Route
              path="agenda"
              element={
                <Dai recurso={RECURSOS.DAI_ACOMPANAMIENTOS}>
                  <AgendaDai />
                </Dai>
              }
            />
            <Route
              path="acompanamientos/:id"
              element={
                <Dai recurso={RECURSOS.DAI_ACOMPANAMIENTOS}>
                  <AcompanamientoFicha />
                </Dai>
              }
            />
            <Route
              path="pacientes"
              element={
                <Dai recurso={RECURSOS.DAI_PACIENTES}>
                  <PacientesDaiPage />
                </Dai>
              }
            />
            <Route
              path="pacientes/:id"
              element={
                <Dai recurso={RECURSOS.DAI_PACIENTES}>
                  <PacienteDaiFicha />
                </Dai>
              }
            />
            <Route
              path="directorio"
              element={
                <Dai recurso={RECURSOS.DAI_DIRECTORIO}>
                  <DirectorioPage />
                </Dai>
              }
            />
            <Route
              path="directorio/:id"
              element={
                <Dai recurso={RECURSOS.DAI_DIRECTORIO}>
                  <DaiFicha />
                </Dai>
              }
            />
            <Route
              path="instituciones"
              element={
                <Dai recurso={RECURSOS.INSTITUCIONES}>
                  <InstitucionesPage />
                </Dai>
              }
            />
            <Route
              path="instituciones/:id"
              element={
                <Dai recurso={RECURSOS.INSTITUCIONES}>
                  <InstitucionFicha />
                </Dai>
              }
            />
            <Route
              path="mapa"
              element={
                <Dai recurso={RECURSOS.DAI_MAPA}>
                  <Diferido>
                    <MapaPage />
                  </Diferido>
                </Dai>
              }
            />
            <Route
              path="zonas"
              element={
                <Dai recurso={RECURSOS.CONFIGURACION}>
                  <ZonasPage />
                </Dai>
              }
            />
            <Route path="notificaciones" element={<NotificacionesPage />} />
            <Route path="*" element={<Navigate to="/dai" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
