import { PORTALES, RECURSOS } from '@ciep/shared';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CentroLayout } from '../portals/centro/CentroLayout';
import { AdmisionesPage, AdmisionFicha } from '../portals/centro/admisiones/AdmisionesPage';
import { Inicio } from '../portals/centro/Inicio';
import { AgendaPage } from '../portals/centro/agenda/AgendaPage';
import { AlertaPage, AlertasPage } from '../portals/centro/alertas/AlertasPage';
import { AuditoriaPage } from '../portals/centro/auditoria/AuditoriaPage';
import { ReportesPage } from '../portals/centro/reportes/ReportesPage';
import { ConfiguracionPage } from '../portals/centro/configuracion/ConfiguracionPage';
import { ConsultoriosPage } from '../portals/centro/consultorios/ConsultoriosPage';
import { FinanciadoresPage } from '../portals/centro/financiadores/FinanciadoresPage';
import { EmergenciaPage } from '../portals/centro/historial/EmergenciaPage';
import { HistorialPage } from '../portals/centro/historial/HistorialPage';
import { NotificacionesPage } from '../portals/centro/notificaciones/NotificacionesPage';
import { AvisosPage } from '../portals/centro/comunicacion/AvisosPage';
import { MensajesPage } from '../portals/centro/comunicacion/MensajesPage';
import { EquipoPage, EquiposPage } from '../portals/centro/equipos/EquiposPage';
import { PacienteFicha } from '../portals/centro/pacientes/PacienteFicha';
import { PacientesPage } from '../portals/centro/pacientes/PacientesPage';
import { ProfesionalFicha } from '../portals/centro/profesionales/ProfesionalFicha';
import { ProfesionalesPage } from '../portals/centro/profesionales/ProfesionalesPage';
import { RolesPage } from '../portals/centro/roles/RolesPage';
import { UsuariosPage } from '../portals/centro/usuarios/UsuariosPage';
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

/** El frontend solo oculta opciones; el servidor valida cada petición (AD-04). Alcanza con uno de los permisos. */
function RequierePermiso({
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
            path="/centro"
            element={
              <RequiereSesion>
                <CentroLayout />
              </RequiereSesion>
            }
          >
            <Route index element={<Inicio />} />
            <Route
              path="admisiones"
              element={
                <RequierePermiso recurso="admisiones" accion="ver">
                  <AdmisionesPage />
                </RequierePermiso>
              }
            />
            <Route
              path="admisiones/:id"
              element={
                <RequierePermiso recurso="admisiones" accion="ver">
                  <AdmisionFicha />
                </RequierePermiso>
              }
            />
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
              path="pacientes"
              element={
                <RequierePermiso recurso={RECURSOS.PACIENTES} accion="ver">
                  <PacientesPage />
                </RequierePermiso>
              }
            />
            <Route
              path="pacientes/:id"
              element={
                <RequierePermiso recurso={RECURSOS.PACIENTES} accion="ver">
                  <PacienteFicha />
                </RequierePermiso>
              }
            />
            <Route
              path="pacientes/:id/historial"
              element={
                <RequierePermiso recurso={RECURSOS.HISTORIAL_CLINICO} accion="ver">
                  <HistorialPage />
                </RequierePermiso>
              }
            />
            <Route
              path="historial/emergencia"
              element={
                <RequierePermiso recurso={RECURSOS.HISTORIAL_CLINICO} accion="ver">
                  <EmergenciaPage />
                </RequierePermiso>
              }
            />
            <Route
              path="profesionales"
              element={
                <RequierePermiso
                  recurso={RECURSOS.PROFESIONALES}
                  accion="ver"
                  o={[RECURSOS.PROFESIONALES_DATOS_BASICOS, 'ver']}
                >
                  <ProfesionalesPage />
                </RequierePermiso>
              }
            />
            <Route
              path="profesionales/:id"
              element={
                <RequierePermiso
                  recurso={RECURSOS.PROFESIONALES}
                  accion="ver"
                  o={[RECURSOS.PROFESIONALES_DATOS_BASICOS, 'ver']}
                >
                  <ProfesionalFicha />
                </RequierePermiso>
              }
            />
            <Route
              path="financiadores"
              element={
                <RequierePermiso recurso={RECURSOS.FINANCIADORES} accion="ver">
                  <FinanciadoresPage />
                </RequierePermiso>
              }
            />
            <Route
              path="agenda"
              element={
                <RequierePermiso recurso={RECURSOS.AGENDA} accion="ver">
                  <AgendaPage />
                </RequierePermiso>
              }
            />
            <Route
              path="consultorios"
              element={
                <RequierePermiso recurso={RECURSOS.CONSULTORIOS} accion="ver">
                  <ConsultoriosPage />
                </RequierePermiso>
              }
            />
            <Route
              path="configuracion"
              element={
                <RequierePermiso recurso={RECURSOS.CONFIGURACION} accion="ver">
                  <ConfiguracionPage />
                </RequierePermiso>
              }
            />
            <Route
              path="alertas"
              element={
                <RequierePermiso
                  recurso={RECURSOS.ALERTAS}
                  accion="ver"
                  o={[RECURSOS.REGLAS_ALERTA, 'ver']}
                >
                  <AlertasPage />
                </RequierePermiso>
              }
            />
            <Route
              path="alertas/:id"
              element={
                <RequierePermiso recurso={RECURSOS.ALERTAS} accion="ver">
                  <AlertaPage />
                </RequierePermiso>
              }
            />
            <Route path="notificaciones" element={<NotificacionesPage />} />
            <Route
              path="equipos"
              element={
                <RequierePermiso recurso={RECURSOS.EQUIPOS} accion="ver">
                  <EquiposPage />
                </RequierePermiso>
              }
            />
            <Route
              path="equipos/:id"
              element={
                <RequierePermiso recurso={RECURSOS.EQUIPOS} accion="ver">
                  <EquipoPage />
                </RequierePermiso>
              }
            />
            {['mensajes', 'mensajes/:id'].map((ruta) => (
              <Route
                key={ruta}
                path={ruta}
                element={
                  <RequierePermiso recurso={RECURSOS.MENSAJES} accion="ver">
                    <MensajesPage />
                  </RequierePermiso>
                }
              />
            ))}
            <Route
              path="avisos"
              element={
                <RequierePermiso recurso={RECURSOS.MENSAJES} accion="ver">
                  <AvisosPage />
                </RequierePermiso>
              }
            />
            <Route
              path="reportes"
              element={
                <RequierePermiso recurso={RECURSOS.REPORTES} accion="ver">
                  <ReportesPage />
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
