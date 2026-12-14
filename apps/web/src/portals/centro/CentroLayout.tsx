import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Cargando } from '../../shared/ui/componentes';
import { Campanita, MensajesSinLeer } from './notificaciones/NotificacionesPage';

/** Marco del portal CENTRO CIEP. Confirma con el servidor que el usuario puede ingresar (RN-21). */
export function CentroLayout() {
  const { sesion, portal, puede, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');

  useEffect(() => {
    api('GET', `/portales/${PORTALES.CENTRO}/acceso`)
      .then(() => setVerificado('ok'))
      .catch(() => setVerificado('denegado'));
  }, []);

  // La selección de la barra se desliza: se mide el enlace activo y se mueve un solo indicador.
  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const mover = () => {
      const activo = el.querySelector<HTMLElement>('a.active');
      el.style.setProperty('--x', `${activo?.offsetLeft ?? 0}px`);
      el.style.setProperty('--ancho', `${activo?.offsetWidth ?? 0}px`);
      el.style.setProperty('--y', `${activo?.offsetTop ?? 0}px`);
      el.style.setProperty('--alto', `${activo?.offsetHeight ?? 0}px`);
      if (activo) el.dataset.listo = '1';
    };
    mover();
    window.addEventListener('resize', mover);
    void document.fonts?.ready.then(mover);
    return () => window.removeEventListener('resize', mover);
  }, [pathname, verificado]);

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
          <Link to="/portales">Cambiar de portal</Link>
          <button className="enlace" onClick={() => void cerrarSesion()}>
            Salir
          </button>
        </div>
      </header>
      <main id="contenido" className="contenido" key={pathname}>
        <Outlet />
      </main>
    </div>
  );
}
