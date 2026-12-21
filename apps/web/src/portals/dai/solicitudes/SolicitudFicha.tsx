import {
  ETIQUETA_ESTADO_ASIGNACION,
  ETIQUETA_ESTADO_SOLICITUD,
  ETIQUETA_ORIGEN_SOLICITUD,
  PORTALES,
  RECURSOS,
  hoyCordoba,
  type Franja,
  type SolicitudDetalle,
  type Sugerencia,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import {
  BloqueAdvertencias,
  EditorFranjas,
  errorDeFranjas,
  fechaCorta,
  horas,
  mensajeDe,
  textoFranjas,
  useAdvertencias,
} from '../asignaciones/comunes';
import { DialogoSolicitud, Prioridad } from './SolicitudesPage';

/** Detalle de la solicitud, DAI sugeridos y asignación (RF-D20 a RF-D23, RF-D26). */
export function SolicitudFicha() {
  const { id = '' } = useParams();
  const { puede } = useAuth();
  const [s, setS] = useState<SolicitudDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  const p = (recurso: string, accion: string) => puede(PORTALES.DAI, recurso, accion);

  const cargar = useCallback(async () => {
    try {
      setS(await api<SolicitudDetalle>('GET', `/dai/solicitudes/${id}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la solicitud'));
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  if (error && !s) return <Alerta>{error}</Alerta>;
  if (!s) return <Cargando />;
  const abierta = s.estado === 'ABIERTA';

  return (
    <>
      <p>
        <Link to="/dai/solicitudes">← Solicitudes</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          Solicitud de {s.paciente.apellido}, {s.paciente.nombre}{' '}
          <em className="etiqueta">{ETIQUETA_ESTADO_SOLICITUD[s.estado]}</em>
        </h1>
        {abierta && (
          <div className="acciones-inicio">
            {p(RECURSOS.DAI_SOLICITUDES, 'editar') && (
              <button className="boton" onClick={() => setEditando(true)}>
                Editar
              </button>
            )}
            {p(RECURSOS.DAI_SOLICITUDES, 'archivar') && (
              <button className="boton" onClick={() => setCancelando(true)}>
                Cancelar solicitud
              </button>
            )}
          </div>
        )}
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {s.motivoCancelacion && <Alerta>Cancelada: {s.motivoCancelacion}</Alerta>}

      <section className="tarjeta-seccion">
        <h2>Pedido</h2>
        <dl className="datos">
          <dt>Institución</dt>
          <dd>
            <Link to={`/dai/instituciones/${s.institucion.id}`}>{s.institucion.nombre}</Link>
          </dd>
          <dt>Origen</dt>
          <dd>{ETIQUETA_ORIGEN_SOLICITUD[s.origen]}</dd>
          <dt>Recibida el</dt>
          <dd>{fechaCorta(s.recibidaEl)}</dd>
          <dt>Prioridad</dt>
          <dd>
            <Prioridad valor={s.prioridad} />
          </dd>
          <dt>Especialidad</dt>
          <dd>{s.especialidad?.nombre ?? 'Cualquiera'}</dd>
          <dt>Franjas pedidas</dt>
          <dd>{textoFranjas(s.franjas)}</dd>
          <dt>Necesidad</dt>
          <dd className="texto-largo">{s.necesidad}</dd>
        </dl>
      </section>

      {s.asignaciones.length > 0 && (
        <section className="tarjeta-seccion">
          <h2>Asignación</h2>
          <ul className="lista-simple">
            {s.asignaciones.map((a) => (
              <li key={a.id}>
                <Link to={`/dai/asignaciones/${a.id}`}>
                  Desde el {fechaCorta(a.desde)}
                  {a.hasta ? ` hasta el ${fechaCorta(a.hasta)}` : ''}
                </Link>{' '}
                <em className="etiqueta">{ETIQUETA_ESTADO_ASIGNACION[a.estado]}</em>
              </li>
            ))}
          </ul>
        </section>
      )}

      {abierta && p(RECURSOS.DAI_ASIGNACIONES, 'crear') && <Sugerencias solicitud={s} />}

      {editando && (
        <DialogoSolicitud
          solicitud={s}
          alCerrar={() => setEditando(false)}
          alGuardado={() => {
            setEditando(false);
            setMensaje('Solicitud actualizada.');
            void cargar();
          }}
        />
      )}
      {cancelando && (
        <DialogoMotivo
          titulo="Cancelar solicitud"
          ayuda="La solicitud no se borra: queda cancelada con este motivo."
          ruta={`/dai/solicitudes/${s.id}/cancelar`}
          alCerrar={() => setCancelando(false)}
          alGuardado={() => {
            setCancelando(false);
            setMensaje('Solicitud cancelada.');
            void cargar();
          }}
        />
      )}
    </>
  );
}

/** RF-D21 · RN-D06: DAI sugeridos, con los motivos de cada uno. */
function Sugerencias({ solicitud }: { solicitud: SolicitudDetalle }) {
  const [lista, setLista] = useState<Sugerencia[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elegido, setElegido] = useState<Sugerencia | null>(null);

  useEffect(() => {
    api<Sugerencia[]>('GET', `/dai/solicitudes/${solicitud.id}/sugerencias`).then(setLista, (err) =>
      setError(mensajeDe(err, 'No se pudieron calcular las sugerencias')),
    );
  }, [solicitud.id]);

  return (
    <section className="tarjeta-seccion">
      <h2>DAI sugeridos</h2>
      <p className="ayuda">
        Ordenados por: cubre las franjas pedidas sin chocar con lo que ya tiene, zona de la
        institución, especialidad, documentación al día y menos horas asignadas.
      </p>
      {error && <Alerta>{error}</Alerta>}
      {!lista && !error && <Cargando />}
      {lista && lista.length === 0 && <p className="vacio">No hay DAI activos para sugerir.</p>}
      {lista && lista.length > 0 && (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>DAI</th>
                <th>Franjas</th>
                <th>Motivos</th>
                <th>Carga semanal</th>
                <th>
                  <span className="solo-lectores">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((x, i) => (
                <tr key={x.profesional.id} className={i === 0 ? 'fila-destacada' : undefined}>
                  <td>
                    <Link to={`/dai/directorio/${x.profesional.id}`}>
                      {x.profesional.apellido}, {x.profesional.nombre}
                    </Link>
                  </td>
                  <td>
                    {x.franjasPedidas === 0 ? '—' : `${x.franjasCubiertas} de ${x.franjasPedidas}`}
                  </td>
                  <td className="motivos">
                    <Motivo ok={x.cubreTodas} si="Cubre las franjas" no="No cubre todo" />
                    <Motivo ok={x.zonaCoincide} si="Su zona" no="Otra zona" />
                    <Motivo
                      ok={x.especialidadCoincide}
                      si="Especialidad"
                      no="Sin la especialidad"
                    />
                    <Motivo ok={x.documentacionVigente} si="Documentación" no="Doc. vencida" />
                  </td>
                  <td>
                    {horas(x.minutosAsignados)} de {horas(x.minutosDisponibles)}
                  </td>
                  <td className="acciones">
                    <button className="boton" onClick={() => setElegido(x)}>
                      Asignar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {elegido && (
        <DialogoAsignar
          solicitud={solicitud}
          sugerencia={elegido}
          alCerrar={() => setElegido(null)}
        />
      )}
    </section>
  );
}

function Motivo({ ok, si, no }: { ok: boolean; si: string; no: string }) {
  return <em className={`etiqueta ${ok ? 'motivo-si' : 'motivo-no'}`}>{ok ? si : no}</em>;
}

/** RF-D22 · RF-D23 · RN-D03: confirma el DAI; con advertencias, pide justificación. */
function DialogoAsignar({
  solicitud,
  sugerencia,
  alCerrar,
}: {
  solicitud: SolicitudDetalle;
  sugerencia: Sugerencia;
  alCerrar: () => void;
}) {
  const navegar = useNavigate();
  const [desde, setDesde] = useState(hoyCordoba());
  const [franjas, setFranjas] = useState<Franja[]>(solicitud.franjas);
  const [justificacion, setJustificacion] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const advertencias = useAdvertencias({
    profesionalId: sugerencia.profesional.id,
    desde,
    franjas,
  });

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      const r = await api<{ id: string }>('POST', '/dai/asignaciones', {
        solicitudId: solicitud.id,
        profesionalId: sugerencia.profesional.id,
        desde,
        franjas,
        justificacion,
      });
      navegar(`/dai/asignaciones/${r.id}`);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo asignar'));
    }
  }

  return (
    <Dialogo
      titulo={`Asignar a ${sugerencia.profesional.apellido}, ${sugerencia.profesional.nombre}`}
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <Campo
            etiqueta="Desde"
            type="date"
            min={hoyCordoba()}
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            error={campos.desde}
          />
          <EditorFranjas franjas={franjas} alCambiar={setFranjas} error={errorDeFranjas(campos)} />
          <BloqueAdvertencias
            advertencias={advertencias}
            justificacion={justificacion}
            alCambiar={setJustificacion}
            error={campos.justificacion}
          />
          <p className="ayuda">
            El DAI recibe un aviso en la app y desde ese día ve al paciente con datos mínimos.
          </p>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario">
              {advertencias?.length ? 'Confirmar igual' : 'Confirmar asignación'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

/** Pide un motivo y lo envía a `ruta` (cancelar una solicitud). */
export function DialogoMotivo({
  titulo,
  ayuda,
  ruta,
  alCerrar,
  alGuardado,
}: {
  titulo: string;
  ayuda: string;
  ruta: string;
  alCerrar: () => void;
  alGuardado: () => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      await api('POST', ruta, { motivo });
      alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  return (
    <Dialogo titulo={titulo} alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <p className="ayuda">{ayuda}</p>
          <Campo
            etiqueta="Motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            error={campos.motivo}
            autoFocus
          />
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Volver
            </button>
            <button type="submit" className="boton primario">
              Confirmar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
