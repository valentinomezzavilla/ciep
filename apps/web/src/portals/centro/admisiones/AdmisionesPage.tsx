import {
  PORTALES,
  TRANSICIONES_ADMISION,
  formatearFechaHora,
  type AdmisionResumen,
  type AdmisionDetalle,
  type ConsentimientoResumen,
  type EstadoAdmision,
  type Pagina,
  type PacienteListado,
  type ProfesionalListado,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { api } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';

const etiqueta = (s: EstadoAdmision) =>
  ({
    CONSULTA_INICIAL: 'Consulta inicial',
    EVALUACION: 'Evaluación',
    LISTA_ESPERA: 'Lista de espera',
    INGRESO: 'Ingreso',
    ALTA: 'Alta',
    BAJA: 'Baja',
    DERIVACION: 'Derivación',
  })[s] ?? s;
const mensaje = (e: unknown) =>
  e instanceof Error ? e.message : 'No se pudo completar la operación';
export function AdmisionesPage() {
  const { puede } = useAuth();
  const navegar = useNavigate();
  const [filas, setFilas] = useState<AdmisionResumen[]>([]);
  const [espera, setEspera] = useState(false);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [pacientes, setPacientes] = useState<PacienteListado[]>([]);
  const [pacienteId, setPaciente] = useState('');
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    let activo = true;
    api<AdmisionResumen[]>('GET', `/admisiones?espera=${espera ? 1 : 0}`).then(
      (x) => {
        if (activo) setFilas(x);
      },
      (e) => {
        if (activo) setError(mensaje(e));
      },
    );
    return () => {
      activo = false;
    };
  }, [espera]);
  async function buscar(e: FormEvent) {
    e.preventDefault();
    try {
      const p = await api<Pagina<PacienteListado>>(
        'GET',
        `/pacientes?q=${encodeURIComponent(busqueda)}&porPagina=20`,
      );
      setPacientes(p.items);
      setPaciente('');
    } catch (e) {
      setError(mensaje(e));
    }
  }
  async function crear(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      const a = await api<{ id: string }>('POST', '/admisiones', { pacienteId, motivo });
      navegar(`/centro/admisiones/${a.id}`);
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <>
      <h1>Admisiones</h1>
      {error && <Alerta>{error}</Alerta>}
      <label className="casilla">
        <input type="checkbox" checked={espera} onChange={(e) => setEspera(e.target.checked)} />{' '}
        Solo lista de espera
      </label>
      <p>
        Prioridad 1: más urgente. A igual prioridad, primero quien ingresó antes a la lista. Se
        muestran hasta 200 admisiones.
      </p>
      <div className="tabla-contenedor">
        <table>
          <thead>
            <tr>
              <th>Paciente</th>
              <th>Estado</th>
              <th>Prioridad</th>
              <th>En espera desde</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((a) => (
              <tr key={a.id}>
                <td>
                  <Link to={`/centro/admisiones/${a.id}`}>
                    {a.apellido}, {a.nombre}
                  </Link>
                </td>
                <td>{etiqueta(a.estado)}</td>
                <td>{a.prioridad}</td>
                <td>{formatearFechaHora(a.esperaDesde)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filas.length && <p>No hay admisiones para mostrar.</p>}
      {puede(PORTALES.CENTRO, 'admisiones', 'crear') && (
        <section className="tarjeta-seccion">
          <h2>Nueva consulta inicial</h2>
          <form onSubmit={(e) => void buscar(e)}>
            <Campo
              etiqueta="Buscar paciente"
              required
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
            <button>Buscar</button>
          </form>
          <form onSubmit={(e) => void crear(e)}>
            <label>
              Paciente
              <select required value={pacienteId} onChange={(e) => setPaciente(e.target.value)}>
                <option value="">Elegir paciente</option>
                {pacientes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.apellido}, {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <Campo
              etiqueta="Motivo administrativo (sin contenido clínico)"
              required
              minLength={3}
              maxLength={500}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
            />
            <button className="boton primario" disabled={ocupado}>
              Registrar consulta
            </button>
          </form>
        </section>
      )}
    </>
  );
}

export function AdmisionFicha() {
  const { id = '' } = useParams();
  const { puede } = useAuth();
  const [a, setA] = useState<AdmisionDetalle | null>(null);
  const [cons, setCons] = useState<ConsentimientoResumen[]>([]);
  const [profesionales, setProfesionales] = useState<ProfesionalListado[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [plan, setPlan] = useState('');
  const [firmantes, setFirmantes] = useState<{ id: string; nombre: string; apellido: string }[]>(
    [],
  );
  const [equipos, setEquipos] = useState<{ id: string; nombre: string }[]>([]);
  const editar = puede(PORTALES.CENTRO, 'admisiones', 'editar');
  const verConsentimientos = puede(PORTALES.CENTRO, 'consentimientos', 'ver');
  const cargar = useCallback(async () => {
    setA(await api<AdmisionDetalle>('GET', `/admisiones/${id}`));
    if (puede(PORTALES.CENTRO, 'consentimientos', 'crear'))
      setFirmantes(await api('GET', `/admisiones/${id}/firmantes`));
    if (editar) setEquipos(await api('GET', '/admisiones/equipos'));
    if (verConsentimientos)
      setCons(await api<ConsentimientoResumen[]>('GET', `/admisiones/${id}/consentimientos`));
  }, [id, verConsentimientos, puede, editar]);
  useEffect(() => {
    const t = setTimeout(() => {
      void cargar().catch((e) => setError(mensaje(e)));
      if (editar)
        void api<Pagina<ProfesionalListado>>('GET', '/profesionales?porPagina=100').then(
          (p) => setProfesionales(p.items),
          (e) => setError(mensaje(e)),
        );
    }, 0);
    return () => clearTimeout(t);
  }, [cargar, editar]);
  async function operar(ruta: string, cuerpo?: unknown) {
    setOcupado(true);
    setError('');
    setOk('');
    try {
      await api(
        ruta === 'prioridad' ? 'PATCH' : 'POST',
        ruta === 'crear-equipo' ? '/admisiones/equipos' : `/admisiones/${id}/${ruta}`,
        cuerpo,
      );
      await cargar();
      setOk('Operación registrada.');
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setOcupado(false);
    }
  }
  async function consentimiento(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const archivo = f.get('archivo') as File;
    if (archivo.size > 5242880) {
      setError('El adjunto debe pesar hasta 5 MB.');
      return;
    }
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    let binario = '';
    for (const b of bytes) binario += String.fromCharCode(b);
    await operar('consentimientos', {
      tipo: f.get('tipo'),
      firmanteId: f.get('firmante'),
      desde: f.get('desde'),
      hasta: f.get('hasta') || undefined,
      adjunto: { nombre: archivo.name, mime: archivo.type, contenido: btoa(binario) },
    });
  }
  if (!a) return error ? <Alerta>{error}</Alerta> : <Cargando />;
  const cerrada = TRANSICIONES_ADMISION[a.estado].length === 0;
  return (
    <>
      <p>
        <Link to="/centro/admisiones">Admisiones</Link> ·{' '}
        <Link to={`/centro/pacientes/${a.pacienteId}`}>Ficha del paciente</Link>
      </p>
      <h1>
        {a.apellido}, {a.nombre}
      </h1>
      <h2>{etiqueta(a.estado)}</h2>
      {error && <Alerta>{error}</Alerta>}
      {ok && <Alerta tipo="ok">{ok}</Alerta>}
      {editar && !cerrada && (
        <section className="tarjeta-seccion">
          <h2>Cambiar estado</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void operar('estado', {
                estado: f.get('estado') as EstadoAdmision,
                motivo: f.get('motivo'),
                prioridad: Number(f.get('prioridad')),
              });
            }}
          >
            <label>
              Estado
              <select name="estado" required>
                {TRANSICIONES_ADMISION[a.estado].map((s) => (
                  <option key={s} value={s}>
                    {etiqueta(s)}
                  </option>
                ))}
              </select>
            </label>
            <Campo
              etiqueta="Motivo administrativo"
              name="motivo"
              required
              minLength={3}
              maxLength={500}
            />
            <Campo
              etiqueta="Prioridad en espera (1 a 5)"
              name="prioridad"
              type="number"
              min={1}
              max={5}
              defaultValue={a.prioridad}
              required
            />
            <button className="boton primario" disabled={ocupado}>
              Guardar cambio
            </button>
          </form>
          <p>
            Para ingresar: fecha de nacimiento, responsable legal si es menor, consentimiento
            vigente, profesional activo y plan inicial.
          </p>
        </section>
      )}
      {editar && a.estado === 'LISTA_ESPERA' && (
        <section className="tarjeta-seccion">
          <h2>Prioridad de la espera</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void operar('prioridad', {
                prioridad: Number(new FormData(e.currentTarget).get('prioridad')),
              });
            }}
          >
            <Campo
              etiqueta="Nueva prioridad (1: más urgente, 5: menos urgente)"
              name="prioridad"
              type="number"
              min={1}
              max={5}
              defaultValue={a.prioridad}
              required
            />
            <button className="boton primario" disabled={ocupado}>
              Cambiar prioridad sin perder antigüedad
            </button>
          </form>
        </section>
      )}
      <section className="tarjeta-seccion">
        <h2>Profesionales asignados e historial</h2>
        <ul>
          {a.asignaciones.map((x) => (
            <li key={x.id}>
              {x.apellido}, {x.nombre} · {formatearFechaHora(x.desde)} —{' '}
              {x.hasta ? formatearFechaHora(x.hasta) : 'Vigente'}{' '}
              {editar && !x.hasta && (
                <button
                  disabled={ocupado}
                  onClick={() => void operar(`asignaciones/${x.id}/finalizar`)}
                >
                  Finalizar asignación
                </button>
              )}
            </li>
          ))}
        </ul>
        {editar && !cerrada && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void operar('asignaciones', {
                profesionalId: new FormData(e.currentTarget).get('profesional'),
              });
            }}
          >
            <label>
              Profesional
              <select name="profesional" required>
                <option value="">Elegir</option>
                {profesionales
                  .filter((p) => p.estado === 'ACTIVO' && p.tipo !== 'DAI')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.apellido}, {p.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <button className="boton primario" disabled={ocupado}>
              Asignar
            </button>
          </form>
        )}
        {editar && !cerrada && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void operar('asignar-equipo', {
                equipoId: new FormData(e.currentTarget).get('equipo'),
              });
            }}
          >
            <label>
              Equipo
              <select name="equipo" required>
                <option value="">Elegir equipo</option>
                {equipos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
            </label>
            <button className="boton primario" disabled={ocupado}>
              Asignar equipo
            </button>
          </form>
        )}
        {editar && puede(PORTALES.CENTRO, 'equipos', 'crear') && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void operar('crear-equipo', {
                nombre: f.get('nombre'),
                profesionalIds: f.getAll('integrantes'),
              });
            }}
          >
            <h3>Nuevo equipo de asignación</h3>
            <Campo
              etiqueta="Nombre del equipo"
              name="nombre"
              required
              minLength={2}
              maxLength={100}
            />
            <label>
              Integrantes (Ctrl para seleccionar varios)
              <select name="integrantes" multiple required>
                {profesionales
                  .filter((p) => p.estado === 'ACTIVO' && p.tipo !== 'DAI')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.apellido}, {p.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <button className="boton primario" disabled={ocupado}>
              Crear equipo
            </button>
          </form>
        )}
      </section>
      {puede(PORTALES.CENTRO, 'plan_terapeutico', 'ver') && (
        <section className="tarjeta-seccion">
          <h2>Plan inicial</h2>
          <button
            onClick={() => {
              void api<{ contenido: string } | null>('GET', `/admisiones/${id}/plan-inicial`).then(
                (p) => setPlan(p?.contenido ?? 'Todavía no hay plan registrado.'),
                (e) => setError(mensaje(e)),
              );
            }}
          >
            Consultar plan (lectura auditada)
          </button>
          {plan && <p style={{ whiteSpace: 'pre-wrap' }}>{plan}</p>}
          {puede(PORTALES.CENTRO, 'plan_terapeutico', 'crear') && !cerrada && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void operar('plan-inicial', {
                  contenido: new FormData(e.currentTarget).get('contenido'),
                });
              }}
            >
              <label>
                Contenido clínico del plan inicial
                <textarea name="contenido" required minLength={3} maxLength={4000} />
              </label>
              <button className="boton primario" disabled={ocupado}>
                Registrar plan inicial
              </button>
            </form>
          )}
        </section>
      )}
      {verConsentimientos && (
        <section className="tarjeta-seccion">
          <h2>Consentimientos</h2>
          <ul>
            {cons.map((c) => (
              <li key={c.id}>
                {c.tipo} · {c.desde} — {c.hasta ?? 'Sin vencimiento'} {c.revocado && '(revocado)'} ·{' '}
                <a href={`/api/v1/admisiones/${id}/consentimientos/${c.id}/adjunto`}>
                  Descargar adjunto
                </a>
                {!c.revocado && puede(PORTALES.CENTRO, 'consentimientos', 'editar') && (
                  <button
                    disabled={ocupado}
                    onClick={() => {
                      const motivo = window.prompt('Motivo de revocación');
                      if (motivo) void operar(`consentimientos/${c.id}/revocar`, { motivo });
                    }}
                  >
                    Revocar
                  </button>
                )}
              </li>
            ))}
          </ul>
          {puede(PORTALES.CENTRO, 'consentimientos', 'crear') && (
            <form onSubmit={(e) => void consentimiento(e)}>
              <Campo
                etiqueta="Tipo de consentimiento"
                name="tipo"
                required
                minLength={2}
                maxLength={100}
              />
              <label>
                Firmante
                <select name="firmante" required>
                  <option value="">Elegir paciente o responsable legal</option>
                  {firmantes.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.apellido}, {f.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <Campo etiqueta="Vigente desde" name="desde" type="date" required />
              <Campo etiqueta="Vigente hasta (opcional)" name="hasta" type="date" />
              <Campo
                etiqueta="Adjunto firmado (PDF, PNG o JPEG, hasta 5 MB)"
                name="archivo"
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                required
              />
              <button className="boton primario" disabled={ocupado}>
                Registrar consentimiento
              </button>
            </form>
          )}
        </section>
      )}
      <section className="tarjeta-seccion">
        <h2>Historial de estados</h2>
        <ol>
          {a.cambios.map((c) => (
            <li key={c.id}>
              {etiqueta(c.estado)} · {formatearFechaHora(c.fecha)} · Responsable:{' '}
              {c.responsableNombre}
              <p>{c.motivo}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
