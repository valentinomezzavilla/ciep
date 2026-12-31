import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Cargando } from '../../shared/ui/componentes';
import { useMarco } from '../../shared/ui/useMarco';
import { Campanita, MensajesSinLeer } from './notificaciones/NotificacionesPage';

/** Marco del portal CENTRO CIEP. Confirma con el servidor que el usuario puede ingresar (RN-21). */
export function CentroLayout() {
  const { sesion, portal, puede, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');
  const { nav, main, titulo } = useMarco(pathname, 'CENTRO', verificado === 'ok');

  useEffect(() => {
    api('GET', `/portales/${PORTALES.CENTRO}/acceso`)
      .then(() => setVerificado('ok'))
      .catch(() => setVerificado('denegado'));
  }, []);

  if (!portal(PORTALES.CENTRO) || verificado === 'denegado')
    return <Navigate to="/portales" replace />;
  if (verificado === 'pendiente') return <Cargando />;

  const rol = portal(PORTALES.CENTRO)!.rol.nombre;
  return (
    <div className="app">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <header className="barra">
        <Link to="/centro" className="marca-barra">
          <img src="/marca-ciep.png" alt="" />
          CIEP <span>CENTRO</span>
        </Link>
        <nav aria-label="Principal" ref={nav}>
          <NavLink to="/centro" end>
            Inicio
          </NavLink>
          {puede(PORTALES.CENTRO, RECURSOS.AGENDA, 'ver') && (
            <NavLink to="/centro/agenda">Agenda</NavLink>
          )}
          {puede(PORTALES.CENTRO, 'admisiones', 'ver') && (
            <NavLink to="/centro/admisiones">Admisiones</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.PACIENTES, 'ver') && (
            <NavLink to="/centro/pacientes">Pacientes</NavLink>
          )}
          {(puede(PORTALES.CENTRO, RECURSOS.ALERTAS, 'ver') ||
            puede(PORTALES.CENTRO, RECURSOS.REGLAS_ALERTA, 'ver')) && (
            <NavLink to="/centro/alertas">Alertas</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.MENSAJES, 'ver') && (
            <NavLink
              to="/centro/mensajes"
              className={({ isActive }) =>
                isActive || pathname.startsWith('/centro/avisos') ? 'active' : undefined
              }
            >
              Mensajes
              <MensajesSinLeer />
            </NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.EQUIPOS, 'ver') && (
            <NavLink to="/centro/equipos">Equipos</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.REPORTES, 'ver') && (
            <NavLink to="/centro/reportes">Reportes</NavLink>
          )}
          {(puede(PORTALES.CENTRO, RECURSOS.PROFESIONALES, 'ver') ||
            puede(PORTALES.CENTRO, RECURSOS.PROFESIONALES_DATOS_BASICOS, 'ver')) && (
            <NavLink to="/centro/profesionales">Profesionales</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.CONSULTORIOS, 'ver') && (
            <NavLink to="/centro/consultorios">Consultorios</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.FINANCIADORES, 'ver') && (
            <NavLink to="/centro/financiadores">Financiadores</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver') && (
            <NavLink to="/centro/usuarios">Usuarios</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver') && (
            <NavLink to="/centro/roles">Roles</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.CONFIGURACION, 'ver') && (
            <NavLink to="/centro/configuracion">Configuración</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.AUDITORIA, 'ver') && (
            <NavLink to="/centro/auditoria">Auditoría</NavLink>
          )}
        </nav>
        <div className="barra-usuario">
          <Campanita />
          <span>
            {sesion?.usuario.nombre} {sesion?.usuario.apellido} · {rol}
          </span>
          <Link to="/portales" aria-label="Cambiar de portal">
            Cambiar<span className="solo-ancho"> de portal</span>
          </Link>
          <button className="enlace" onClick={() => void cerrarSesion()}>
            Salir
          </button>
        </div>
      </header>
      <main
        id="contenido"
        className="contenido"
        key={pathname}
        ref={main}
        tabIndex={-1}
        aria-label={titulo}
      >
        <Outlet />
      </main>
    </div>
  );
}
