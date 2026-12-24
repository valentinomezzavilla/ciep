import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { prepararCola } from '../../shared/sin-conexion/cola';
import {
  sincronizarPendientes,
  useColaSinConexion,
} from '../../shared/sin-conexion/sincronizacion';
import { Cargando } from '../../shared/ui/componentes';
import { Dialogo } from '../../shared/ui/Dialogo';
import { Campanita } from '../centro/notificaciones/NotificacionesPage';

/**
 * Marco del portal DAI (Fase 2). Confirma con el servidor que el usuario puede ingresar (RN-21).
 * El menú solo oculta opciones: cada pedido se valida en el servidor con el rol del portal DAI.
 */
export function DaiLayout() {
  const { sesion, portal, puede, alcance, cerrarSesion } = useAuth();
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');
  const [confirmarSalida, setConfirmarSalida] = useState(false);
  const { pendientes, enLinea } = useColaSinConexion();
  const usuarioId = sesion?.usuario.id;

  useEffect(() => {
    api('GET', `/portales/${PORTALES.DAI}/acceso`)
      .then(() => setVerificado('ok'))
      .catch(() => setVerificado('denegado'));
  }, []);

  // D4 · RNF-D02: la cola sin señal es de este usuario; lo que haya quedado de antes se envía al entrar.
  useEffect(() => {
    if (verificado !== 'ok' || !usuarioId) return;
    void prepararCola(usuarioId)
      .then(() => sincronizarPendientes())
      .catch(() => undefined);
  }, [verificado, usuarioId]);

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
          {alcance(PORTALES.DAI, RECURSOS.DAI_ACOMPANAMIENTOS, 'crear') === 'propio' && (
            <NavLink to="/dai/hoy">Hoy</NavLink>
          )}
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
          <button
            className="enlace"
            onClick={() => (pendientes.length ? setConfirmarSalida(true) : void cerrarSesion())}
          >
            Salir
          </button>
        </div>
      </header>
      {(!enLinea || pendientes.length > 0) && (
        <div className="aviso-sin-conexion" role="status">
          {!enLinea && <strong>Sin señal.</strong>}{' '}
          {pendientes.length > 0
            ? `${pendientes.length} ${pendientes.length === 1 ? 'jornada guardada espera' : 'jornadas guardadas esperan'} conexión para enviarse.`
            : 'Lo que marques en Hoy se guarda en el celular y se envía al volver la conexión.'}
        </div>
      )}
      <main id="contenido" className="contenido" key={pathname}>
        <Outlet />
      </main>
      {confirmarSalida && (
        <Dialogo titulo="¿Salir sin enviar?" alCerrar={() => setConfirmarSalida(false)}>
          {(cerrar) => (
            <>
              <p>
                Hay {pendientes.length}{' '}
                {pendientes.length === 1 ? 'jornada guardada' : 'jornadas guardadas'} sin señal que
                todavía no se enviaron. Si salís, se borran del celular y vas a tener que
                registrarlas de nuevo con conexión.
              </p>
              <div className="botones-dialogo">
                <button type="button" className="boton" onClick={cerrar}>
                  Quedarme
                </button>
                <button type="button" className="boton peligro" onClick={() => void cerrarSesion()}>
                  Salir y borrar
                </button>
              </div>
            </>
          )}
        </Dialogo>
      )}
    </div>
  );
}
