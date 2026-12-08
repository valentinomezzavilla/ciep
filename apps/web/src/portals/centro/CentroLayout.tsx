import { PORTALES, RECURSOS } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Cargando } from '../../shared/ui/componentes';

/** Marco del portal CENTRO CIEP. Confirma con el servidor que el usuario puede ingresar (RN-21). */
export function CentroLayout() {
  const { sesion, portal, puede, cerrarSesion } = useAuth();
  const [verificado, setVerificado] = useState<'pendiente' | 'ok' | 'denegado'>('pendiente');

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
      <header className="barra">
        <Link to="/centro" className="marca-barra">
          CIEP · <span>CENTRO</span>
        </Link>
        <nav aria-label="Principal">
          <NavLink to="/centro" end>
            Inicio
          </NavLink>
          {puede(PORTALES.CENTRO, 'admisiones', 'ver') && (
            <NavLink to="/centro/admisiones">Admisiones</NavLink>
          )}
          {puede(PORTALES.CENTRO, RECURSOS.PACIENTES, 'ver') && (
            <NavLink to="/centro/pacientes">Pacientes</NavLink>
          )}
          {(puede(PORTALES.CENTRO, RECURSOS.PROFESIONALES, 'ver') ||
            puede(PORTALES.CENTRO, RECURSOS.PROFESIONALES_DATOS_BASICOS, 'ver')) && (
            <NavLink to="/centro/profesionales">Profesionales</NavLink>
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
          {puede(PORTALES.CENTRO, RECURSOS.AUDITORIA, 'ver') && (
            <NavLink to="/centro/auditoria">Auditoría</NavLink>
          )}
        </nav>
        <div className="barra-usuario">
          <span>
            {sesion?.usuario.nombre} {sesion?.usuario.apellido} · {rol}
          </span>
          <Link to="/portales">Cambiar de portal</Link>
          <button className="enlace" onClick={() => void cerrarSesion()}>
            Salir
          </button>
        </div>
      </header>
      <main className="contenido">
        <Outlet />
      </main>
    </div>
  );
}
