import { PORTALES, RECURSOS, formatearFechaHora, type Aviso } from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { TarjetaAviso } from './comunicacion/AvisosPage';

/** RF-65: los tres avisos vigentes más recientes. */
function AvisosRecientes() {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  useEffect(() => {
    api<Aviso[]>('GET', '/avisos')
      .then((l) => setAvisos(l.slice(0, 3)))
      .catch(() => setAvisos([]));
  }, []);
  if (!avisos.length) return null;
  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Avisos</h2>
        <Link to="/centro/avisos">Ver todos</Link>
      </div>
      <div className="lista-avisos">
        {avisos.map((a) => (
          <TarjetaAviso key={a.id} a={a} />
        ))}
      </div>
    </section>
  );
}

/** Inicio provisorio del portal CENTRO. El panel por rol llega en la Etapa 9 (RF-70). */
export function Inicio() {
  const { sesion, puede, alcance } = useAuth();
  return (
    <>
      <h1>Bienvenido/a, {sesion?.usuario.nombre}</h1>
      <p className="sub">Sesión iniciada · {formatearFechaHora(new Date())} (hora de Córdoba)</p>
      <div className="aviso-etapa">
        Ya podés gestionar profesionales, pacientes, admisiones, la agenda, el historial clínico,
        las alertas de asistencia y los equipos, y comunicarte con mensajes y avisos. Las
        notificaciones aparecen en la campanita de arriba.
      </div>
      {puede(PORTALES.CENTRO, RECURSOS.MENSAJES, 'ver') && <AvisosRecientes />}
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
