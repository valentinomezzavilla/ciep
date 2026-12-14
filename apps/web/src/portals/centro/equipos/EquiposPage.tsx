import {
  ACCION_JERARQUIA,
  ACCIONES_JERARQUIA,
  ETIQUETA_TIPO_EQUIPO,
  PORTALES,
  RECURSOS,
  TIPOS_EQUIPO,
  arbolDeEquipo,
  problemaDeJerarquia,
  type AccionJerarquia,
  type EquipoDetalle,
  type EquipoResumen,
  type OrganigramaCentro,
  type PacienteSupervisado,
  type ProfesionalListado,
  type TipoEquipo,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { ArbolEquipo, OrganigramaDelCentro } from './Organigrama';

const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

type Pestana = 'EQUIPOS' | 'ORGANIGRAMA' | 'SUPERVISION' | 'ARCHIVADOS';

/** RF-60 a RF-63: equipos, organigrama del centro y, para quien supervisa, los pacientes a su cargo. */
export function EquiposPage() {
  const { puede } = useAuth();
  const crear = puede(PORTALES.CENTRO, RECURSOS.EQUIPOS, 'crear');
  const verArchivados = puede(PORTALES.CENTRO, RECURSOS.EQUIPOS, 'archivar');
  const [pestana, setPestana] = useState<Pestana>('EQUIPOS');
  const [equipos, setEquipos] = useState<EquipoResumen[] | null>(null);
  const [organigrama, setOrganigrama] = useState<OrganigramaCentro | null>(null);
  const [supervision, setSupervision] = useState<PacienteSupervisado[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const navegar = useNavigate();

  const cargar = useCallback(async () => {
    try {
      setError(null);
      if (pestana === 'ORGANIGRAMA')
        setOrganigrama(await api<OrganigramaCentro>('GET', '/equipos/organigrama'));
      else if (pestana !== 'SUPERVISION')
        setEquipos(
          await api<EquipoResumen[]>(
            'GET',
            `/equipos${pestana === 'ARCHIVADOS' ? '?archivados=1' : ''}`,
          ),
        );
      setSupervision(await api<PacienteSupervisado[]>('GET', '/equipos/supervision'));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron cargar los equipos'));
    }
  }, [pestana]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  const pestanas: [Pestana, string][] = [
    ['EQUIPOS', 'Equipos'],
    ['ORGANIGRAMA', 'Organigrama del centro'],
    ...(supervision.length ? ([['SUPERVISION', 'A mi cargo']] as [Pestana, string][]) : []),
    ...(verArchivados ? ([['ARCHIVADOS', 'Archivados']] as [Pestana, string][]) : []),
  ];

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Equipos</h1>
        {crear && (
          <button className="boton primario" onClick={() => setNuevo(true)}>
            Nuevo equipo
          </button>
        )}
      </div>
      <p className="sub">
        Cada equipo tiene un Líder, que coordina y ve los pacientes de sus integrantes, y una
        jerarquía (quién reporta a quién) que habilita las acciones configuradas en cada equipo.
      </p>
      <div className="pestanas" role="tablist" aria-label="Vista">
        {pestanas.map(([p, etiqueta]) => (
          <button
            key={p}
            role="tab"
            aria-selected={pestana === p}
            className={pestana === p ? 'activa' : undefined}
            onClick={() => setPestana(p)}
          >
            {etiqueta}
          </button>
        ))}
      </div>
      {error && <Alerta>{error}</Alerta>}
      {pestana === 'ORGANIGRAMA' &&
        (organigrama ? <OrganigramaDelCentro datos={organigrama} /> : !error && <Cargando />)}
      {pestana === 'SUPERVISION' && <Supervision pacientes={supervision} />}
      {(pestana === 'EQUIPOS' || pestana === 'ARCHIVADOS') &&
        (equipos ? <TablaEquipos equipos={equipos} /> : !error && <Cargando />)}
      {nuevo && (
        <EditorEquipo
          equipo={null}
          alCerrar={() => setNuevo(false)}
          alGuardar={(id) => navegar(`/centro/equipos/${id}`)}
        />
      )}
    </>
  );
}

function TablaEquipos({ equipos }: { equipos: EquipoResumen[] }) {
  return (
    <div className="tabla-contenedor">
      <table>
        <thead>
          <tr>
            <th>Equipo</th>
            <th>Tipo</th>
            <th>Líder</th>
            <th>Integrantes</th>
          </tr>
        </thead>
        <tbody>
          {equipos.length === 0 && (
            <tr>
              <td colSpan={4} className="vacio">
                No hay equipos.
              </td>
            </tr>
          )}
          {equipos.map((e) => (
            <tr key={e.id} className={e.estado === 'ACTIVO' ? undefined : 'fila-archivada'}>
              <td>
                <Link to={`/centro/equipos/${e.id}`}>{e.nombre}</Link>
                {e.soyIntegrante && <span className="estado estado-activo"> Integrás</span>}
                {e.descripcion && (
                  <>
                    <br />
                    <small className="sub">{e.descripcion}</small>
                  </>
                )}
              </td>
              <td>{ETIQUETA_TIPO_EQUIPO[e.tipo]}</td>
              <td>{e.lider ?? <em className="sub">Sin Líder</em>}</td>
              <td>{e.cantidadIntegrantes}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** RF-62: pacientes de quienes le reportan al usuario, con lo que la jerarquía le permite. */
function Supervision({ pacientes }: { pacientes: PacienteSupervisado[] }) {
  return (
    <section className="tarjeta-seccion">
      <p className="sub">
        Pacientes de los integrantes que te reportan, según las acciones que habilita cada equipo y
        los permisos de tu rol. Cada lectura del historial queda en la auditoría.
      </p>
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>Paciente</th>
              <th>Lo atiende</th>
              <th>
                <span className="solo-lectores">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pacientes.map((p) => (
              <tr key={`${p.pacienteId}-${p.profesionalId}`}>
                <td>
                  {p.apellido}, {p.nombre}
                </td>
                <td>{p.profesional}</td>
                <td className="acciones">
                  {p.verHistorial && (
                    <Link to={`/centro/pacientes/${p.pacienteId}/historial`}>Ver historial</Link>
                  )}
                  {p.reasignar && <Link to={`/centro/equipos/${p.equipoId}`}>Reasignar</Link>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Detalle del equipo: organigrama, integrantes, acciones del superior y reasignación. */
export function EquipoPage() {
  const { id } = useParams();
  const navegar = useNavigate();
  const { puede } = useAuth();
  const [e, setE] = useState<EquipoDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<'editar' | 'reasignar' | 'archivar' | null>(null);

  const cargar = useCallback(async () => {
    try {
      setE(await api<EquipoDetalle>('GET', `/equipos/${id}`));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar el equipo'));
    }
  }, [id]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function escribir() {
    try {
      const c = await api<{ id: string }>('POST', '/mensajes/conversaciones', { equipoId: id });
      navegar(`/centro/mensajes/${c.id}`);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo abrir la conversación'));
    }
  }

  if (error && !e) return <Alerta>{error}</Alerta>;
  if (!e) return <Cargando />;
  const nombreDe = (pid: string | null) => {
    const i = e.integrantes.find((x) => x.profesionalId === pid);
    return i ? `${i.nombre} ${i.apellido}` : null;
  };
  const activo = e.estado === 'ACTIVO';
  return (
    <>
      <p>
        <Link to="/centro/equipos">← Equipos</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {e.nombre}
          {!activo && <span className="estado estado-inactivo"> Archivado</span>}
        </h1>
        <div className="acciones-fila">
          {activo && e.soyIntegrante && puede(PORTALES.CENTRO, RECURSOS.MENSAJES, 'ver') && (
            <button className="boton secundario" onClick={() => void escribir()}>
              Mensajes del equipo
            </button>
          )}
          {e.puede.reasignar && (
            <button className="boton secundario" onClick={() => setDialogo('reasignar')}>
              Reasignar un paciente
            </button>
          )}
          {e.puede.editarJerarquia && (
            <button className="boton primario" onClick={() => setDialogo('editar')}>
              {e.puede.editarTodo ? 'Editar equipo' : 'Editar jerarquía'}
            </button>
          )}
          {e.puede.archivar && (
            <button className="boton peligro" onClick={() => setDialogo('archivar')}>
              Archivar
            </button>
          )}
        </div>
      </div>
      <p className="sub">
        {ETIQUETA_TIPO_EQUIPO[e.tipo]}
        {e.descripcion ? ` · ${e.descripcion}` : ''}
      </p>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}

      <section className="tarjeta-seccion">
        <h2>Organigrama</h2>
        <ArbolEquipo raices={arbolDeEquipo(e.integrantes)} />
      </section>

      <section className="tarjeta-seccion">
        <h2>Integrantes</h2>
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Profesional</th>
                <th>Cargo</th>
                <th>Reporta a</th>
                <th>Especialidades</th>
              </tr>
            </thead>
            <tbody>
              {e.integrantes.map((i) => (
                <tr key={i.profesionalId} className={i.activo ? undefined : 'fila-archivada'}>
                  <td>
                    {i.apellido}, {i.nombre}
                    {i.esLider && <span className="estado estado-activo"> Líder</span>}
                    {!i.activo && <em className="etiqueta"> ficha inactiva</em>}
                  </td>
                  <td>{i.cargo ?? '—'}</td>
                  <td>
                    {nombreDe(i.superiorId) ??
                      (i.esLider
                        ? '—'
                        : (nombreDe(e.integrantes.find((x) => x.esLider)?.profesionalId ?? null) ??
                          '—'))}
                  </td>
                  <td>{i.especialidades.join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="tarjeta-seccion">
        <h2>Acciones de un superior sobre quienes le reportan</h2>
        <p className="sub">
          Rigen para los integrantes con personas a cargo (el Líder coordina todo el equipo por su
          rol). Nunca superan los permisos del rol de quien las usa.
        </p>
        <ul className="lista-acciones-equipo">
          {e.acciones.map((a) => (
            <li key={a.accion}>
              <span className={a.permitida ? 'estado estado-activo' : 'estado estado-inactivo'}>
                {a.permitida ? 'Permitida' : 'No permitida'}
              </span>{' '}
              {ACCION_JERARQUIA[a.accion].etiqueta}
              <small className="sub"> · requiere {ACCION_JERARQUIA[a.accion].requiere}</small>
            </li>
          ))}
        </ul>
      </section>

      {dialogo === 'editar' && (
        <EditorEquipo
          equipo={e}
          alCerrar={() => setDialogo(null)}
          alGuardar={async () => {
            setDialogo(null);
            setMensaje('Equipo guardado.');
            await cargar();
          }}
        />
      )}
      {dialogo === 'reasignar' && (
        <DialogoReasignar
          equipo={e}
          alCerrar={() => setDialogo(null)}
          alGuardar={() => {
            setDialogo(null);
            setMensaje('Paciente reasignado. Se avisó al nuevo profesional.');
          }}
        />
      )}
      {dialogo === 'archivar' && (
        <Dialogo titulo="Archivar el equipo" alCerrar={() => setDialogo(null)}>
          {(cerrar) => (
            <>
              <p>
                El Líder deja de ver los pacientes de los integrantes por este equipo, la jerarquía
                deja de valer y la conversación del equipo se cierra. Nada se borra y las
                asignaciones de los pacientes siguen vigentes.
              </p>
              <div className="botones-dialogo">
                <button className="boton secundario" onClick={cerrar}>
                  Cancelar
                </button>
                <button
                  className="boton peligro"
                  onClick={async () => {
                    try {
                      await api('POST', `/equipos/${id}/archivar`, {});
                      setDialogo(null);
                      await cargar();
                    } catch (err) {
                      setError(mensajeDe(err, 'No se pudo archivar el equipo'));
                    }
                  }}
                >
                  Archivar
                </button>
              </div>
            </>
          )}
        </Dialogo>
      )}
    </>
  );
}

interface FilaIntegrante {
  profesionalId: string;
  nombre: string;
  cargo: string;
  superiorId: string;
}

/**
 * Alta o edición del equipo. Con "editar todo" (Administrador) se cambian nombre, integrantes y Líder;
 * el Líder del equipo cambia cargos, "reporta a" y acciones (D-050).
 */
function EditorEquipo({
  equipo,
  alCerrar,
  alGuardar,
}: {
  equipo: EquipoDetalle | null;
  alCerrar: () => void;
  alGuardar: (id: string) => void | Promise<void>;
}) {
  const todo = !equipo || equipo.puede.editarTodo;
  const idTipo = useId();
  const idLider = useId();
  const idSumar = useId();
  const [nombre, setNombre] = useState(equipo?.nombre ?? '');
  const [tipo, setTipo] = useState<TipoEquipo>(equipo?.tipo ?? 'AREA');
  const [descripcion, setDescripcion] = useState(equipo?.descripcion ?? '');
  const [filas, setFilas] = useState<FilaIntegrante[]>(
    (equipo?.integrantes ?? []).map((i) => ({
      profesionalId: i.profesionalId,
      nombre: `${i.nombre} ${i.apellido}`,
      cargo: i.cargo ?? '',
      superiorId: i.superiorId ?? '',
    })),
  );
  const [liderId, setLiderId] = useState(
    equipo?.integrantes.find((i) => i.esLider)?.profesionalId ?? '',
  );
  const [acciones, setAcciones] = useState<Record<AccionJerarquia, boolean>>(
    Object.fromEntries(
      ACCIONES_JERARQUIA.map((a) => [
        a,
        equipo?.acciones.find((x) => x.accion === a)?.permitida ?? ACCION_JERARQUIA[a].porDefecto,
      ]),
    ) as Record<AccionJerarquia, boolean>,
  );
  const [profesionales, setProfesionales] = useState<ProfesionalListado[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!todo) return;
    api<{ items: ProfesionalListado[] }>('GET', '/profesionales?estado=ACTIVO&porPagina=100')
      .then((r) => setProfesionales(r.items.filter((p) => p.tipo !== 'DAI')))
      .catch(() => setError('No se pudo cargar la lista de profesionales'));
  }, [todo]);

  const disponibles = profesionales.filter((p) => !filas.some((f) => f.profesionalId === p.id));
  const cambiar = (pid: string, cambio: Partial<FilaIntegrante>) =>
    setFilas((fs) => fs.map((f) => (f.profesionalId === pid ? { ...f, ...cambio } : f)));

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    setCampos({});
    const datos = {
      nombre,
      tipo,
      descripcion,
      liderId: liderId || null,
      integrantes: filas.map((f) => ({
        profesionalId: f.profesionalId,
        cargo: f.cargo,
        superiorId: f.profesionalId === liderId ? null : f.superiorId || null,
      })),
      acciones,
    };
    const problema = problemaDeJerarquia(datos.integrantes, datos.liderId);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    try {
      if (equipo) {
        await api('PUT', `/equipos/${equipo.id}`, datos);
        await alGuardar(equipo.id);
      } else {
        const r = await api<{ id: string }>('POST', '/equipos', datos);
        await alGuardar(r.id);
      }
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo guardar el equipo'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialogo
      titulo={equipo ? (todo ? 'Editar equipo' : 'Editar jerarquía') : 'Nuevo equipo'}
      alCerrar={alCerrar}
      ancho
    >
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          {!todo && (
            <Alerta tipo="info">
              Como Líder cambiás cargos, a quién reporta cada uno y las acciones. Los integrantes y
              el Líder los cambia el Administrador.
            </Alerta>
          )}
          <div className="fila-campos">
            <Campo
              etiqueta="Nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              maxLength={100}
              disabled={!todo}
              error={campos.nombre}
              autoFocus={todo}
            />
            <div className="campo">
              <label htmlFor={idTipo}>Tipo</label>
              <select
                id={idTipo}
                value={tipo}
                disabled={!todo}
                onChange={(e) => setTipo(e.target.value as TipoEquipo)}
              >
                {TIPOS_EQUIPO.map((t) => (
                  <option key={t} value={t}>
                    {ETIQUETA_TIPO_EQUIPO[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Campo
            etiqueta="Descripción (opcional)"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            maxLength={300}
            disabled={!todo}
          />

          <h3>Integrantes y jerarquía</h3>
          {todo && (
            <div className="campo">
              <label htmlFor={idSumar}>Sumar integrante</label>
              <select
                id={idSumar}
                value=""
                onChange={(e) => {
                  const p = profesionales.find((x) => x.id === e.target.value);
                  if (p)
                    setFilas((fs) => [
                      ...fs,
                      {
                        profesionalId: p.id,
                        nombre: `${p.nombre} ${p.apellido}`,
                        cargo: '',
                        superiorId: '',
                      },
                    ]);
                }}
              >
                <option value="">Elegir profesional</option>
                {disponibles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apellido}, {p.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
          {filas.length === 0 && <p className="vacio">Sumá al menos un integrante.</p>}
          {filas.length > 0 && (
            <div className="tabla-contenedor">
              <table className="tabla-integrantes">
                <thead>
                  <tr>
                    <th>Profesional</th>
                    <th>Cargo</th>
                    <th>Reporta a</th>
                    {todo && (
                      <th>
                        <span className="solo-lectores">Quitar</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.profesionalId}>
                      <td>
                        {f.nombre}
                        {f.profesionalId === liderId && (
                          <span className="estado estado-activo"> Líder</span>
                        )}
                      </td>
                      <td>
                        <input
                          aria-label={`Cargo de ${f.nombre}`}
                          value={f.cargo}
                          maxLength={60}
                          placeholder="Opcional"
                          onChange={(e) => cambiar(f.profesionalId, { cargo: e.target.value })}
                        />
                      </td>
                      <td>
                        {f.profesionalId === liderId ? (
                          '—'
                        ) : (
                          <select
                            aria-label={`A quién reporta ${f.nombre}`}
                            value={f.superiorId}
                            onChange={(e) =>
                              cambiar(f.profesionalId, { superiorId: e.target.value })
                            }
                          >
                            <option value="">{liderId ? 'Al Líder' : 'A nadie'}</option>
                            {filas
                              .filter(
                                (o) =>
                                  o.profesionalId !== f.profesionalId &&
                                  o.profesionalId !== liderId,
                              )
                              .map((o) => (
                                <option key={o.profesionalId} value={o.profesionalId}>
                                  {o.nombre}
                                </option>
                              ))}
                          </select>
                        )}
                      </td>
                      {todo && (
                        <td>
                          <button
                            type="button"
                            className="enlace"
                            onClick={() => {
                              setFilas((fs) =>
                                fs
                                  .filter((x) => x.profesionalId !== f.profesionalId)
                                  .map((x) =>
                                    x.superiorId === f.profesionalId ? { ...x, superiorId: '' } : x,
                                  ),
                              );
                              if (liderId === f.profesionalId) setLiderId('');
                            }}
                          >
                            Quitar
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {todo && (
            <div className="campo">
              <label htmlFor={idLider}>Líder del equipo</label>
              <select id={idLider} value={liderId} onChange={(e) => setLiderId(e.target.value)}>
                <option value="">Sin Líder</option>
                {filas.map((f) => (
                  <option key={f.profesionalId} value={f.profesionalId}>
                    {f.nombre}
                  </option>
                ))}
              </select>
              <small className="ayuda">
                Coordina el equipo y ve los pacientes de sus integrantes. Su usuario necesita el rol
                Profesional Líder.
              </small>
            </div>
          )}

          <fieldset className="grupo-campos">
            <legend>Acciones de un superior sobre quienes le reportan</legend>
            {ACCIONES_JERARQUIA.map((a) => (
              <label key={a} className="casilla">
                <input
                  type="checkbox"
                  checked={acciones[a]}
                  onChange={(e) => setAcciones((x) => ({ ...x, [a]: e.target.checked }))}
                />
                <span>
                  {ACCION_JERARQUIA[a].etiqueta}
                  <small className="sub"> · requiere {ACCION_JERARQUIA[a].requiere}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="botones-dialogo">
            <button type="button" className="boton secundario" onClick={cerrar}>
              Cancelar
            </button>
            <button className="boton primario" disabled={enviando || filas.length === 0}>
              {enviando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}

function DialogoReasignar({
  equipo,
  alCerrar,
  alGuardar,
}: {
  equipo: EquipoDetalle;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const idPaciente = useId();
  const idDestino = useId();
  const [pacientes, setPacientes] = useState<PacienteSupervisado[] | null>(null);
  const [elegido, setElegido] = useState('');
  const [destino, setDestino] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<PacienteSupervisado[]>('GET', `/equipos/${equipo.id}/pacientes`)
      .then(setPacientes)
      .catch((err) => setError(mensajeDe(err, 'No se pudieron cargar los pacientes')));
  }, [equipo.id]);

  const actual = pacientes?.find((p) => `${p.pacienteId}|${p.profesionalId}` === elegido);
  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (!actual || !destino) return;
    setEnviando(true);
    setError(null);
    try {
      await api('POST', `/equipos/${equipo.id}/reasignar`, {
        pacienteId: actual.pacienteId,
        deProfesionalId: actual.profesionalId,
        aProfesionalId: destino,
      });
      alGuardar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo reasignar'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialogo titulo="Reasignar un paciente" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar}>
          {error && <Alerta>{error}</Alerta>}
          {!pacientes && !error && <Cargando />}
          {pacientes && pacientes.length === 0 && (
            <p className="vacio">No hay pacientes que puedas reasignar en este equipo.</p>
          )}
          {pacientes && pacientes.length > 0 && (
            <>
              <div className="campo">
                <label htmlFor={idPaciente}>Paciente y profesional actual</label>
                <select
                  id={idPaciente}
                  value={elegido}
                  required
                  onChange={(e) => {
                    setElegido(e.target.value);
                    setDestino('');
                  }}
                >
                  <option value="">Elegir</option>
                  {pacientes.map((p) => (
                    <option
                      key={`${p.pacienteId}|${p.profesionalId}`}
                      value={`${p.pacienteId}|${p.profesionalId}`}
                    >
                      {p.apellido}, {p.nombre} — {p.profesional}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor={idDestino}>Pasa a</label>
                <select
                  id={idDestino}
                  value={destino}
                  required
                  disabled={!actual}
                  onChange={(e) => setDestino(e.target.value)}
                >
                  <option value="">Elegir integrante</option>
                  {equipo.integrantes
                    .filter((i) => i.activo && i.profesionalId !== actual?.profesionalId)
                    .map((i) => (
                      <option key={i.profesionalId} value={i.profesionalId}>
                        {i.apellido}, {i.nombre}
                      </option>
                    ))}
                </select>
                <small className="ayuda">
                  Termina la asignación actual y crea la nueva; queda en la auditoría.
                </small>
              </div>
            </>
          )}
          <div className="botones-dialogo">
            <button type="button" className="boton secundario" onClick={cerrar}>
              Cancelar
            </button>
            <button className="boton primario" disabled={enviando || !actual || !destino}>
              {enviando ? 'Reasignando…' : 'Reasignar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
