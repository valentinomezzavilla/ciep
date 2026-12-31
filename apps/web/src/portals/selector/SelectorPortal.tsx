import { Link } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';
import { TarjetaCentrada } from '../../shared/ui/componentes';

const RUTAS: Record<string, string> = { CENTRO: '/centro', DAI: '/dai' };

/** RF-03 · RF-04 · RN-21: solo se ofrecen los portales en los que el usuario tiene rol; DAI muestra "Próximamente". */
export function SelectorPortal() {
  const { sesion, cerrarSesion } = useAuth();
  if (!sesion) return null;
  const portales = sesion.portales;

  return (
    <TarjetaCentrada titulo={`Hola, ${sesion.usuario.nombre}`} pestana="Elegir portal">
      {portales.length === 0 ? (
        <p>
          Tu cuenta todavía no tiene ningún portal habilitado. Pedile a un administrador que te
          asigne un rol.
        </p>
      ) : (
        <>
          <p className="sub">Elegí el portal al que querés ingresar.</p>
          <ul className="lista-portales">
            {portales.map((p) => (
              <li key={p.codigo}>
                {p.disponible && RUTAS[p.codigo] ? (
                  <Link className="portal-opcion" to={RUTAS[p.codigo]!}>
                    <strong>{p.nombre}</strong>
                    <span>{p.rol.nombre}</span>
                  </Link>
                ) : (
                  <Link className="portal-opcion deshabilitado" to={RUTAS[p.codigo] ?? '/portales'}>
                    <strong>{p.nombre}</strong>
                    <span>{p.rol.nombre}</span>
                    <em className="etiqueta">Próximamente</em>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="pie-tarjeta">
        <button className="enlace" onClick={() => void cerrarSesion()}>
          Cerrar sesión
        </button>
      </p>
    </TarjetaCentrada>
  );
}
