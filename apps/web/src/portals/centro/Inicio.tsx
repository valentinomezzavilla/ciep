import { PORTALES, RECURSOS, formatearFechaHora } from '@ciep/shared';
import { Link } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';

/** Inicio provisorio del portal CENTRO. El panel por rol llega en la Etapa 9 (RF-70). */
export function Inicio() {
  const { sesion, puede } = useAuth();
  return (
    <>
      <h1>Bienvenido/a, {sesion?.usuario.nombre}</h1>
      <p className="sub">Sesión iniciada · {formatearFechaHora(new Date())} (hora de Córdoba)</p>
      <div className="aviso-etapa">
        Ya podés gestionar profesionales, pacientes y admisiones. La agenda y el historial clínico
        completo se suman en las próximas etapas.
      </div>
      <p className="acciones-inicio">
        {puede(PORTALES.CENTRO, 'admisiones', 'ver') && (
          <Link className="boton" to="/centro/admisiones">
            Gestionar admisiones
          </Link>
        )}
        {puede(PORTALES.CENTRO, RECURSOS.USUARIOS, 'ver') && (
          <>
            <Link className="boton" to="/centro/usuarios">
              Gestionar usuarios
            </Link>
            <Link className="boton" to="/centro/roles">
              Roles y permisos
            </Link>
          </>
        )}
        {puede(PORTALES.CENTRO, RECURSOS.AUDITORIA, 'ver') && (
          <Link className="boton" to="/centro/auditoria">
            Consultar la auditoría
          </Link>
        )}
      </p>
    </>
  );
}
