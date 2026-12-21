import {
  ETIQUETA_ESTADO_SOLICITUD,
  ETIQUETA_ORIGEN_SOLICITUD,
  ORIGENES_SOLICITUD,
  PORTALES,
  RECURSOS,
  hoyCordoba,
  type EstadoSolicitud,
  type Franja,
  type InstitucionListado,
  type OrigenSolicitud,
  type PacienteParaSolicitud,
  type Pagina,
  type SinCubrir,
  type SolicitudDetalle,
  type SolicitudListado,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import {
  EditorFranjas,
  errorDeFranjas,
  fechaCorta,
  mensajeDe,
  textoFranjas,
} from '../asignaciones/comunes';
import { useCatalogosDai } from '../directorio/DirectorioPage';

type Pestana = 'SIN_CUBRIR' | EstadoSolicitud | 'TODAS';
const PESTANAS: [Pestana, string][] = [
  ['SIN_CUBRIR', 'Sin cubrir'],
  ['ABIERTA', 'Abiertas'],
  ['CUBIERTA', 'Cubiertas'],
  ['CANCELADA', 'Canceladas'],
  ['TODAS', 'Todas'],
];

export const ETIQUETA_PRIORIDAD: Record<number, string> = {
  1: '1 · Urgente',
  2: '2 · Alta',
  3: '3 · Normal',
  4: '4 · Baja',
  5: '5 · Sin apuro',
};

export function Prioridad({ valor }: { valor: number }) {
  return <em className={`etiqueta prioridad-${valor}`}>{ETIQUETA_PRIORIDAD[valor]}</em>;
}

/** RF-D20 · RF-D26 · RN-D17: solicitudes de acompañamiento y lo que espera un DAI. */
export function SolicitudesPage() {
  const { puede } = useAuth();
  const navegar = useNavigate();
  const [pestana, setPestana] = useState<Pestana>('SIN_CUBRIR');
  const [q, setQ] = useState('');
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<Pagina<SolicitudListado> | null>(null);
  const [sinCubrir, setSinCubrir] = useState<SinCubrir[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);

  const crear = puede(PORTALES.DAI, RECURSOS.DAI_SOLICITUDES, 'crear');

  const cargar = useCallback(async () => {
    try {
      if (pestana === 'SIN_CUBRIR') {
        setSinCubrir(await api<SinCubrir[]>('GET', '/dai/solicitudes/sin-cubrir'));
      } else {
        const params = new URLSearchParams({ pagina: String(pagina), porPagina: '20' });
        if (pestana !== 'TODAS') params.set('estado', pestana);
        if (q.trim()) params.set('q', q.trim());
        setLista(await api<Pagina<SolicitudListado>>('GET', `/dai/solicitudes?${params}`));
      }
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la lista'));
    }
  }, [pestana, pagina, q]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Solicitudes de acompañamiento</h1>
        {crear && (
          <button className="boton primario" onClick={() => setNueva(true)}>
            Nueva solicitud
          </button>
        )}
      </div>
      <div className="pestanas" role="tablist" aria-label="Estado">
        {PESTANAS.map(([valor, texto]) => (
          <button
            key={valor}
            role="tab"
            aria-selected={pestana === valor}
            className={pestana === valor ? 'activa' : undefined}
            onClick={() => {
              setPestana(valor);
              setPagina(1);
            }}
          >
            {texto}
          </button>
        ))}
      </div>
      {error && <Alerta>{error}</Alerta>}

      {pestana === 'SIN_CUBRIR' ? (
        !sinCubrir ? (
          <Cargando />
        ) : (
          <>
            <p className="ayuda">
              Solicitudes abiertas y asignaciones que quedaron sin DAI, por prioridad y antigüedad.
            </p>
            <div className="tabla-contenedor">
              <table>
                <thead>
                  <tr>
                    <th>Prioridad</th>
                    <th>Paciente</th>
                    <th>Institución</th>
                    <th>Espera desde</th>
                    <th>Qué es</th>
                    <th>
                      <span className="solo-lectores">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sinCubrir.length === 0 && (
                    <tr>
                      <td colSpan={6} className="vacio">
                        No hay nada sin cubrir.
                      </td>
                    </tr>
                  )}
                  {sinCubrir.map((s) => (
                    <tr key={`${s.tipo}-${s.id}`}>
                      <td>
                        <Prioridad valor={s.prioridad} />
                      </td>
                      <td>
                        {s.paciente.apellido}, {s.paciente.nombre}
                      </td>
                      <td>{s.institucion.nombre}</td>
                      <td>{fechaCorta(s.esperaDesde)}</td>
                      <td>{s.tipo === 'SOLICITUD' ? 'Solicitud nueva' : 'Asignación sin DAI'}</td>
                      <td className="acciones">
                        <Link
                          to={
                            s.tipo === 'SOLICITUD'
                              ? `/dai/solicitudes/${s.id}`
                              : `/dai/asignaciones/${s.id}`
                          }
                        >
                          {s.tipo === 'SOLICITUD' ? 'Ver y asignar' : 'Ver asignación'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : (
        <>
          <div className="filtros">
            <input
              type="search"
              placeholder="Buscar por paciente o institución"
              aria-label="Buscar solicitudes"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPagina(1);
              }}
            />
          </div>
          {!lista ? (
            <Cargando />
          ) : (
            <>
              <div className="tabla-contenedor">
                <table>
                  <thead>
                    <tr>
                      <th>Prioridad</th>
                      <th>Paciente</th>
                      <th>Institución</th>
                      <th>Recibida</th>
                      <th>Franjas pedidas</th>
                      <th>Estado</th>
                      <th>
                        <span className="solo-lectores">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.items.length === 0 && (
                      <tr>
                        <td colSpan={7} className="vacio">
                          No hay solicitudes.
                        </td>
                      </tr>
                    )}
                    {lista.items.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <Prioridad valor={s.prioridad} />
                        </td>
                        <td>
                          {s.paciente.apellido}, {s.paciente.nombre}
                        </td>
                        <td>{s.institucion.nombre}</td>
                        <td>{fechaCorta(s.recibidaEl)}</td>
                        <td>{textoFranjas(s.franjas)}</td>
                        <td>{ETIQUETA_ESTADO_SOLICITUD[s.estado]}</td>
                        <td className="acciones">
                          <Link to={`/dai/solicitudes/${s.id}`}>Ver</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="paginacion">
                <span>
                  {lista.total} {lista.total === 1 ? 'solicitud' : 'solicitudes'}
                </span>
                <button
                  className="boton"
                  disabled={pagina <= 1}
                  onClick={() => setPagina((p) => p - 1)}
                >
                  Anterior
                </button>
                <span>Página {lista.pagina}</span>
                <button
                  className="boton"
                  disabled={lista.pagina * lista.porPagina >= lista.total}
                  onClick={() => setPagina((p) => p + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          )}
        </>
      )}
      {nueva && (
        <DialogoSolicitud
          alCerrar={() => setNueva(false)}
          alGuardado={(id) => navegar(`/dai/solicitudes/${id}`)}
        />
      )}
    </>
  );
}

/** Búsqueda de pacientes con datos mínimos (nombre e institución). */
function BuscadorPaciente({
  elegido,
  alElegir,
  error,
}: {
  elegido: PacienteParaSolicitud | null;
  alElegir: (p: PacienteParaSolicitud | null) => void;
  error?: string;
}) {
  const [q, setQ] = useState('');
  const [resultados, setResultados] = useState<PacienteParaSolicitud[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return;
    const t = setTimeout(
      () =>
        void api<PacienteParaSolicitud[]>(
          'GET',
          `/dai/solicitudes/pacientes?q=${encodeURIComponent(q.trim())}`,
        ).then(setResultados, () => setResultados([])),
      250,
    );
    return () => clearTimeout(t);
  }, [q]);

  if (elegido)
    return (
      <div className="campo">
        <span className="etiqueta-campo">Paciente</span>
        <p>
          <strong>
            {elegido.apellido}, {elegido.nombre}
          </strong>{' '}
          <button type="button" className="enlace" onClick={() => alElegir(null)}>
            Cambiar
          </button>
        </p>
      </div>
    );
  return (
    <div className="campo">
      <label htmlFor="sol-paciente">Paciente</label>
      <input
        id="sol-paciente"
        type="search"
        placeholder="Nombre, apellido o documento"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoFocus
        aria-invalid={!!error}
      />
      {q.trim().length >= 2 && (
        <ul className="lista-resultados">
          {resultados.length === 0 && <li className="vacio">Sin coincidencias.</li>}
          {resultados.map((p) => (
            <li key={p.id}>
              <button type="button" className="enlace" onClick={() => alElegir(p)}>
                {p.apellido}, {p.nombre}
              </button>{' '}
              <small>{p.institucion?.nombre ?? 'sin institución'}</small>
            </li>
          ))}
        </ul>
      )}
      {error && <small className="error-campo">{error}</small>}
    </div>
  );
}

/** Alta o edición de una solicitud (RF-D20). Al editar, el paciente no cambia. */
export function DialogoSolicitud({
  solicitud,
  alCerrar,
  alGuardado,
}: {
  solicitud?: SolicitudDetalle;
  alCerrar: () => void;
  alGuardado: (id: string) => void;
}) {
  const { especialidades } = useCatalogosDai();
  const [instituciones, setInstituciones] = useState<InstitucionListado[]>([]);
  const [paciente, setPaciente] = useState<PacienteParaSolicitud | null>(
    solicitud ? { ...solicitud.paciente, institucion: solicitud.institucion } : null,
  );
  const [institucionId, setInstitucionId] = useState(solicitud?.institucion.id ?? '');
  const [origen, setOrigen] = useState<OrigenSolicitud>(solicitud?.origen ?? 'INSTITUCION');
  const [recibidaEl, setRecibidaEl] = useState(solicitud?.recibidaEl ?? hoyCordoba());
  const [necesidad, setNecesidad] = useState(solicitud?.necesidad ?? '');
  const [especialidadId, setEspecialidadId] = useState(solicitud?.especialidad?.id ?? '');
  const [prioridad, setPrioridad] = useState(solicitud?.prioridad ?? 3);
  const [franjas, setFranjas] = useState<Franja[]>(solicitud?.franjas ?? []);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<Pagina<InstitucionListado>>('GET', '/dai/instituciones?porPagina=100').then(
      (r) => setInstituciones(r.items),
      () => undefined,
    );
  }, []);

  function elegirPaciente(p: PacienteParaSolicitud | null) {
    setPaciente(p);
    setInstitucionId(p?.institucion?.id ?? '');
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    const cuerpo = {
      institucionId,
      origen,
      recibidaEl,
      necesidad,
      especialidadId,
      prioridad,
      franjas,
    };
    try {
      if (solicitud) {
        await api('PATCH', `/dai/solicitudes/${solicitud.id}`, cuerpo);
        alGuardado(solicitud.id);
      } else {
        if (!paciente) {
          setCampos({ pacienteId: 'Elegí el paciente' });
          return;
        }
        const r = await api<{ id: string }>('POST', '/dai/solicitudes', {
          pacienteId: paciente.id,
          ...cuerpo,
        });
        alGuardado(r.id);
      }
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar'));
    }
  }

  return (
    <Dialogo titulo={solicitud ? 'Editar solicitud' : 'Nueva solicitud'} alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          {solicitud ? (
            <p>
              Paciente:{' '}
              <strong>
                {solicitud.paciente.apellido}, {solicitud.paciente.nombre}
              </strong>
            </p>
          ) : (
            <BuscadorPaciente
              elegido={paciente}
              alElegir={elegirPaciente}
              error={campos.pacienteId}
            />
          )}
          <div className="dos-columnas">
            <div className="campo">
              <label htmlFor="sol-inst">Institución</label>
              <select
                id="sol-inst"
                value={institucionId}
                onChange={(e) => setInstitucionId(e.target.value)}
              >
                <option value="">
                  {paciente?.institucion ? 'La de la ficha del paciente' : 'Elegí una institución'}
                </option>
                {instituciones.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nombre}
                  </option>
                ))}
              </select>
              {campos.institucionId && (
                <small className="error-campo">{campos.institucionId}</small>
              )}
            </div>
            <div className="campo">
              <label htmlFor="sol-origen">Origen</label>
              <select
                id="sol-origen"
                value={origen}
                onChange={(e) => setOrigen(e.target.value as OrigenSolicitud)}
              >
                {ORIGENES_SOLICITUD.map((o) => (
                  <option key={o} value={o}>
                    {ETIQUETA_ORIGEN_SOLICITUD[o]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="dos-columnas">
            <Campo
              etiqueta="Recibida el"
              type="date"
              value={recibidaEl}
              onChange={(e) => setRecibidaEl(e.target.value)}
              error={campos.recibidaEl}
            />
            <div className="campo">
              <label htmlFor="sol-prioridad">Prioridad</label>
              <select
                id="sol-prioridad"
                value={prioridad}
                onChange={(e) => setPrioridad(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5].map((p) => (
                  <option key={p} value={p}>
                    {ETIQUETA_PRIORIDAD[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="campo">
            <label htmlFor="sol-esp">Especialidad requerida</label>
            <select
              id="sol-esp"
              value={especialidadId}
              onChange={(e) => setEspecialidadId(e.target.value)}
            >
              <option value="">Cualquiera</option>
              {especialidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="sol-necesidad">Necesidad</label>
            <textarea
              id="sol-necesidad"
              rows={3}
              value={necesidad}
              onChange={(e) => setNecesidad(e.target.value)}
              aria-invalid={!!campos.necesidad}
            />
            <small className="ayuda">
              Se guarda cifrada y cada lectura queda registrada. Anotá solo lo necesario para
              asignar.
            </small>
            {campos.necesidad && <small className="error-campo">{campos.necesidad}</small>}
          </div>
          <EditorFranjas franjas={franjas} alCambiar={setFranjas} error={errorDeFranjas(campos)} />
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario">
              Guardar
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
