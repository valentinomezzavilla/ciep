import { RECURSOS } from '@ciep/shared';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequierePermiso } from '../../shared/auth/RequierePermiso';
import { CentroLayout } from './CentroLayout';
import { AdmisionesPage, AdmisionFicha } from './admisiones/AdmisionesPage';
import { Inicio } from './Inicio';
import { AgendaPage } from './agenda/AgendaPage';
import { AlertaPage, AlertasPage } from './alertas/AlertasPage';
import { AuditoriaPage } from './auditoria/AuditoriaPage';
import { ReportesPage } from './reportes/ReportesPage';
import { ConfiguracionPage } from './configuracion/ConfiguracionPage';
import { ConsultoriosPage } from './consultorios/ConsultoriosPage';
import { FinanciadoresPage } from './financiadores/FinanciadoresPage';
import { EmergenciaPage } from './historial/EmergenciaPage';
import { HistorialPage } from './historial/HistorialPage';
import { NotificacionesPage } from './notificaciones/NotificacionesPage';
import { AvisosPage } from './comunicacion/AvisosPage';
import { MensajesPage } from './comunicacion/MensajesPage';
import { EquipoPage, EquiposPage } from './equipos/EquiposPage';
import { PacienteFicha } from './pacientes/PacienteFicha';
import { PacientesPage } from './pacientes/PacientesPage';
import { ProfesionalFicha } from './profesionales/ProfesionalFicha';
import { ProfesionalesPage } from './profesionales/ProfesionalesPage';
import { RolesPage } from './roles/RolesPage';
import { UsuariosPage } from './usuarios/UsuariosPage';

/** Pantallas del portal Centro. Se descargan aparte: un DAI que entra desde el celular no las necesita. */
export function RutasCentro() {
  return (
    <Routes>
      <Route element={<CentroLayout />}>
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
