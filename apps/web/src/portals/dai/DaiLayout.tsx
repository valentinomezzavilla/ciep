import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Cargando } from '../../shared/ui/componentes';
import { Campanita } from '../centro/notificaciones/NotificacionesPage';

/**
 * Marco del portal DAI (Fase 2). Confirma con el servidor que el usuario puede ingresar (RN-21).
 * El menú solo oculta opciones: cada pedido se valida en el servidor con el rol del portal DAI.
 */
export function DaiLayout() {
  const { sesion, portal, puede, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');

  useEffect(() => {
    api('GET', `/portales/${PORTALES.DAI}/acceso`)
      .then(() => setVerificado('ok'))
      .catch(() => setVerificado('denegado'));
  }, []);

  // Igual que en el Centro: un solo indicador se desliza hasta el enlace activo.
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

  if (!portal(PORTALES.DAI) || verificado === 'denegado')
    return <Navigate to="/portales" replace />;
  if (verificado === 'pendiente') return <Cargando />;

  const p = (recurso: string, accion = 'ver') => puede(PORTALES.DAI, recurso, accion);
  const rol = portal(PORTALES.DAI)!.rol.nombre;
  return (
    <div className="app">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <header className="barra">
        <Link to="/dai" className="marca-barra">
          <img src="/marca-ciep.png" alt="" />
          CIEP <span>DAI</span>
        </Link>
        <nav aria-label="Principal" ref={nav}>
          <NavLink to="/dai" end>
            Inicio
          </NavLink>
          {p(RECURSOS.DAI_ACOMPANAMIENTOS) && <NavLink to="/dai/agenda">Agenda</NavLink>}
          {p(RECURSOS.DAI_PACIENTES) && <NavLink to="/dai/pacientes">Pacientes</NavLink>}
          {p(RECURSOS.DAI_SOLICITUDES) && <NavLink to="/dai/solicitudes">Solicitudes</NavLink>}
          {p(RECURSOS.DAI_ASIGNACIONES) && <NavLink to="/dai/asignaciones">Asignaciones</NavLink>}
          {p(RECURSOS.DAI_DIRECTORIO) && <NavLink to="/dai/directorio">Directorio</NavLink>}
          {p(RECURSOS.INSTITUCIONES) && <NavLink to="/dai/instituciones">Instituciones</NavLink>}
          {p(RECURSOS.CONFIGURACION) && <NavLink to="/dai/zonas">Zonas</NavLink>}
        </nav>
        <div className="barra-usuario">
          <Campanita destino="/dai/notificaciones" />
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
