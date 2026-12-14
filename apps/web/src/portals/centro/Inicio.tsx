import { PORTALES, RECURSOS, formatearFechaHora } from '@ciep/shared';
import { Link } from 'react-router-dom';
import { useAuth } from '../../shared/auth/AuthContext';

/** Inicio provisorio del portal CENTRO. El panel por rol llega en la Etapa 9 (RF-70). */
export function Inicio() {
  const { sesion, puede, alcance } = useAuth();
  return (
    <>
      <h1>Bienvenido/a, {sesion?.usuario.nombre}</h1>
      <p className="sub">Sesión iniciada · {formatearFechaHora(new Date())} (hora de Córdoba)</p>
      <div className="aviso-etapa">
        Ya podés gestionar profesionales, pacientes, admisiones, la agenda, el historial clínico y
        las alertas de asistencia. Las notificaciones aparecen en la campanita de arriba.
      </div>
      <p className="accesos">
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
        {alcance(PORTALES.CENTRO, RECURSOS.HISTORIAL_CLINICO, 'ver') === 'propio' && (
          <Link className="boton" to="/centro/historial/emergencia">
            Acceso de emergencia al historial
          </Link>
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
