import {
  ESTADOS_ADMISION_EN_CURSO,
  ETIQUETA_ESTADO_ADMISION,
  ETIQUETA_ESTADO_TURNO,
  PORTALES,
  RECURSOS,
  enCordoba,
  formatearFechaHora,
  hoyCordoba,
  type AdmisionResumen,
  type AlertaResumen,
  type Aviso,
  type TurnoListado,
} from '@ciep/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/cliente';
import { useAuth } from '../../shared/auth/AuthContext';
import { Cargando } from '../../shared/ui/componentes';
import { describirValor } from './alertas/AlertasPage';
import { nombrePersona, pacientesDe } from './agenda/comun';
import { TarjetaAviso } from './comunicacion/AvisosPage';

/** Carga una lista del panel; si falla, la tarjeta se oculta (el resto del panel sigue). */
function useLista<T>(ruta: string | null) {
  const [lista, setLista] = useState<T[] | null>(null);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    if (!ruta) return;
    api<T[]>('GET', ruta)
      .then(setLista)
      .catch(() => setFallo(true));
  }, [ruta]);
  return { lista, fallo };
}

const ACTIVOS_HOY = ['PROGRAMADO', 'EN_ESPERA', 'EN_ATENCION'];

/** RF-70: turnos del día dentro del alcance (los propios, los del equipo o todos, según el rol). */
function TurnosDeHoy({ hoy }: { hoy: string }) {
  const { lista, fallo } = useLista<TurnoListado>(`/turnos?desde=${hoy}&hasta=${hoy}`);
  if (fallo) return null;
  const ahora = enCordoba(new Date()).hora;
  const pendientes = (lista ?? []).filter(
    (t) => ACTIVOS_HOY.includes(t.estado) && (t.estado !== 'PROGRAMADO' || t.horaFin > ahora),
  );
  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Turnos de hoy</h2>
        <Link to={`/centro/agenda?vista=dia&fecha=${hoy}`}>Ver la agenda</Link>
      </div>
      {!lista ? (
        <Cargando />
      ) : (
        <>
          <p>
            <span className="cifra-panel">
              {lista.filter((t) => t.estado !== 'CANCELADO').length}
            </span>{' '}
            en total · {pendientes.length} por atender ·{' '}
            {lista.filter((t) => t.estado === 'FINALIZADO').length} finalizados
          </p>
          {pendientes.length === 0 ? (
            <p className="vacio">No quedan turnos por atender hoy.</p>
          ) : (
            <ul>
              {pendientes.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <span>
                    <strong>{t.hora}</strong> {pacientesDe(t)}
                    <br />
                    <small className="sub">{nombrePersona(t.profesional)}</small>
                  </span>
                  <small>{ETIQUETA_ESTADO_TURNO[t.estado]}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** RF-70: alertas de asistencia abiertas del alcance. */
function AlertasPendientes() {
  const { lista, fallo } = useLista<AlertaResumen>('/alertas?estado=ABIERTA');
  if (fallo) return null;
  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Alertas pendientes</h2>
        <Link to="/centro/alertas">Ver todas</Link>
      </div>
      {!lista ? (
        <Cargando />
      ) : (
        <>
          <p>
            <span className="cifra-panel">{lista.length}</span> abiertas
          </p>
          {lista.length === 0 ? (
            <p className="vacio">No hay alertas abiertas.</p>
          ) : (
            <ul>
              {lista.slice(0, 5).map((a) => (
                <li key={a.id}>
                  <Link to={`/centro/alertas/${a.id}`}>{nombrePersona(a.paciente)}</Link>
                  <small>{describirValor(a.regla.tipo, a.valor)}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/** RF-70: admisiones en curso (antes del ingreso), por estado. */
function AdmisionesEnCurso() {
  const { lista, fallo } = useLista<AdmisionResumen>('/admisiones');
  if (fallo) return null;
  const enCurso = (lista ?? []).filter((a) => ESTADOS_ADMISION_EN_CURSO.includes(a.estado));
  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Admisiones en curso</h2>
        <Link to="/centro/admisiones">Ver admisiones</Link>
      </div>
      {!lista ? (
        <Cargando />
      ) : (
        <>
          <p>
            <span className="cifra-panel">{enCurso.length}</span> en curso
          </p>
          <ul>
            {ESTADOS_ADMISION_EN_CURSO.map((e) => (
              <li key={e}>
                <span>{ETIQUETA_ESTADO_ADMISION[e]}</span>
                <strong>{enCurso.filter((a) => a.estado === e).length}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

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

/** Inicio del portal CENTRO: panel por rol (RF-70). Cada tarjeta aparece según los permisos del rol. */
export function Inicio() {
  const { sesion, puede, alcance } = useAuth();
  const hoy = hoyCordoba();
  const verAgenda = puede(PORTALES.CENTRO, RECURSOS.AGENDA, 'ver');
  const verAlertas = puede(PORTALES.CENTRO, RECURSOS.ALERTAS, 'ver');
  const verAdmisiones = puede(PORTALES.CENTRO, RECURSOS.ADMISIONES, 'ver');
  return (
    <>
      <h1>Bienvenido/a, {sesion?.usuario.nombre}</h1>
      <p className="sub">Sesión iniciada · {formatearFechaHora(new Date())} (hora de Córdoba)</p>
      {(verAgenda || verAlertas || verAdmisiones) && (
        <div className="panel-rol">
          {verAgenda && <TurnosDeHoy hoy={hoy} />}
          {verAlertas && <AlertasPendientes />}
          {verAdmisiones && <AdmisionesEnCurso />}
        </div>
      )}
      {puede(PORTALES.CENTRO, RECURSOS.MENSAJES, 'ver') && <AvisosRecientes />}
      <p className="accesos">
        {puede(PORTALES.CENTRO, RECURSOS.REPORTES, 'ver') && (
          <Link className="boton" to="/centro/reportes">
            Reportes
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
