import { useId, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Campanita } from '../../portals/centro/notificaciones/NotificacionesPage';
import { useAuth } from '../auth/AuthContext';

export interface EnlaceBarra {
  a: string;
  texto: string;
  ver: boolean;
  /** Menú en el que va. Sin grupo, queda a la vista. */
  grupo?: 'Gestión' | 'Sistema';
  /** Otra ruta que también lo marca como activo. */
  tambien?: string;
  extra?: ReactNode;
}

const dentroDe = (pathname: string, ruta?: string) =>
  !!ruta && (pathname === ruta || pathname.startsWith(`${ruta}/`));

/** Botón que abre un menú. `popover` lo saca del recorte de la barra y resuelve Esc, clic afuera y el foco. */
function Menu({
  boton,
  clase,
  etiqueta,
  children,
}: {
  boton: ReactNode;
  clase?: string;
  etiqueta?: string;
  children: ReactNode;
}) {
  const id = useId();
  const disparador = useRef<HTMLButtonElement>(null);
  const alElegir = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('a, button')) e.currentTarget.hidePopover();
  };
  return (
    <>
      <button
        type="button"
        ref={disparador}
        className={clase}
        popoverTarget={id}
        aria-label={etiqueta}
      >
        {boton}
        <svg className="flecha" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path
            d="m2.5 4.5 3.5 3.5 3.5-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        id={id}
        popover="auto"
        className="menu"
        onClick={alElegir}
        onBeforeToggle={(e) => {
          const r = disparador.current!.getBoundingClientRect();
          e.currentTarget.style.setProperty('--menu-x', `${r.left}px`);
          e.currentTarget.style.setProperty('--menu-y', `${r.bottom}px`);
          e.currentTarget.style.setProperty('--menu-scroll', `${window.scrollY}px`);
        }}
      >
        {children}
      </div>
    </>
  );
}

/** Barra común a los portales: lo de todos los días a la vista, el resto en menús y la cuenta aparte. */
export function Barra({
  portal,
  inicio,
  rol,
  enlaces,
  nav,
  alSalir,
}: {
  portal: string;
  inicio: string;
  rol: string;
  enlaces: EnlaceBarra[];
  nav: RefObject<HTMLElement | null>;
  alSalir: () => void;
}) {
  const { sesion } = useAuth();
  const { pathname } = useLocation();
  const visibles = enlaces.filter((e) => e.ver);
  const grupos = [...new Set(visibles.flatMap((e) => e.grupo ?? []))];
  const nombre = `${sesion?.usuario.nombre ?? ''} ${sesion?.usuario.apellido ?? ''}`.trim();
  const iniciales = `${sesion?.usuario.nombre[0] ?? ''}${sesion?.usuario.apellido[0] ?? ''}`;

  const enlace = (e: EnlaceBarra) => (
    <NavLink
      key={e.a}
      to={e.a}
      className={({ isActive }) =>
        isActive || dentroDe(pathname, e.tambien) ? 'active' : undefined
      }
    >
      {e.texto}
      {e.extra}
    </NavLink>
  );

  return (
    <header className="barra">
      <Link to={inicio} className="marca-barra">
        <img src="/marca-ciep.png" alt="" />
        CIEP <span>{portal}</span>
      </Link>
      <nav aria-label="Principal" ref={nav}>
        <NavLink to={inicio} end>
          Inicio
        </NavLink>
        {visibles.filter((e) => !e.grupo).map(enlace)}
        {grupos.map((grupo) => {
          const propios = visibles.filter((e) => e.grupo === grupo);
          // Un menú con una sola opción es un clic de más.
          if (propios.length === 1) return enlace(propios[0]!);
          return (
            <Menu
              key={grupo}
              boton={grupo}
              clase={propios.some((e) => dentroDe(pathname, e.a)) ? 'active' : undefined}
            >
              {propios.map(enlace)}
            </Menu>
          );
        })}
      </nav>
      <div className="barra-usuario">
        <Campanita destino={`${inicio}/notificaciones`} />
        <Menu
          clase="cuenta"
          etiqueta={`Cuenta: ${nombre}, ${rol}`}
          boton={
            <>
              <span className="iniciales" aria-hidden="true">
                {iniciales}
              </span>
              <span className="cuenta-datos">
                <strong>{nombre}</strong>
                <small>{rol}</small>
              </span>
            </>
          }
        >
          <p className="menu-cuenta">
            <strong>{nombre}</strong>
            <small>{rol}</small>
          </p>
          <Link to="/portales">Cambiar de portal</Link>
          <button type="button" onClick={alSalir}>
            Salir
          </button>
        </Menu>
      </div>
    </header>
  );
}
