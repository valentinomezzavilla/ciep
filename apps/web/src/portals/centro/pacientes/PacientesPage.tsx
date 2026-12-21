import {
  PORTALES,
  RECURSOS,
  type Pagina,
  type PacienteDetalle,
  type PacienteListado,
  type PosibleDuplicado,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import {
  CamposPersona,
  normalizarForm,
  personaVacia,
  type PersonaForm,
} from '../../../shared/ui/CamposPersona';
import { SelectorInstitucion, type InstitucionElegida } from './SelectorInstitucion';
import { Dialogo } from '../../../shared/ui/Dialogo';

/** RF-20 · CU-04: listar, buscar y registrar pacientes. El listado muestra solo nombre y documento (RNF-04). */
export function PacientesPage() {
  const { puede } = useAuth();
  const [q, setQ] = useState('');
  const [archivados, setArchivados] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<Pagina<PacienteListado> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);

  const crear = puede(PORTALES.CENTRO, RECURSOS.PACIENTES, 'crear');

  const cargar = useCallback(async () => {
    const params = new URLSearchParams({
      pagina: String(pagina),
      porPagina: '15',
      archivados: archivados ? '1' : '0',
    });
    if (q.trim()) params.set('q', q.trim());
    try {
      setDatos(await api<Pagina<PacienteListado>>('GET', `/pacientes?${params}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la lista');
    }
  }, [pagina, q, archivados]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 250);
    return () => clearTimeout(t);
  }, [cargar]);

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Pacientes</h1>
        {crear && (
          <button className="boton primario" onClick={() => setNuevo(true)}>
            Nuevo paciente
          </button>
        )}
      </div>
      <div className="filtros">
        <input
          type="search"
          placeholder="Buscar por nombre o documento"
          aria-label="Buscar pacientes"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPagina(1);
          }}
        />
        <label className="casilla">
          <input
            type="checkbox"
            checked={archivados}
            onChange={(e) => {
              setArchivados(e.target.checked);
              setPagina(1);
            }}
          />
          Ver archivados
        </label>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!datos && !error && <Cargando />}
      {datos && (
        <>
          <div className="tabla-contenedor">
            <table>
              <thead>
                <tr>
                  <th>Apellido y nombre</th>
                  <th>Documento</th>
                  <th>
                    <span className="solo-lectores">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={3} className="vacio">
                      No hay pacientes que coincidan con la búsqueda.
                    </td>
                  </tr>
                )}
                {datos.items.map((p) => (
                  <tr key={p.id} className={p.archivado ? 'fila-archivada' : undefined}>
                    <td>
                      {p.apellido}, {p.nombre}
                      {p.archivado && <em className="etiqueta"> archivado</em>}
                    </td>
                    <td>{p.documentoNumero ? `${p.documentoTipo} ${p.documentoNumero}` : '—'}</td>
                    <td className="acciones">
                      <Link to={`/centro/pacientes/${p.id}`}>Abrir ficha</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'paciente' : 'pacientes'}
            </span>
            <button
              className="boton"
              disabled={pagina <= 1}
              onClick={() => setPagina((p) => p - 1)}
            >
              Anterior
            </button>
            <span>Página {datos.pagina}</span>
            <button
              className="boton"
              disabled={datos.pagina * datos.porPagina >= datos.total}
              onClick={() => setPagina((p) => p + 1)}
            >
              Siguiente
            </button>
          </div>
        </>
      )}
      {nuevo && (
        <DialogoPaciente
          alCerrar={() => setNuevo(false)}
          alGuardado={async () => {
            setNuevo(false);
            setMensaje('Paciente registrado.');
            await cargar();
          }}
        />
      )}
    </>
  );
}

/** Alta (sin `paciente`) o edición de la ficha. En el alta, avisa de posibles duplicados por documento (RF-28). */
export function DialogoPaciente({
  paciente,
  alCerrar,
  alGuardado,
}: {
  paciente?: PacienteDetalle;
  alCerrar: () => void;
  alGuardado: (p: PacienteDetalle) => Promise<void>;
}) {
  const d = paciente?.datos;
  const [persona, setPersona] = useState<PersonaForm>(
    d
      ? {
          nombre: d.nombre,
          apellido: d.apellido,
          documentoTipo: d.documentoTipo ?? 'DNI',
          documentoNumero: d.documentoNumero ?? '',
          fechaNacimiento: d.fechaNacimiento ?? '',
          email: d.email ?? '',
          telefono: d.telefono ?? '',
          domicilio: d.domicilio ?? '',
        }
      : personaVacia(),
  );
  const inicial = paciente?.institucion ?? null;
  const [institucion, setInstitucion] = useState<InstitucionElegida | null>(
    inicial && { id: inicial.id, nombre: inicial.nombre },
  );
  const [observaciones, setObservaciones] = useState(paciente?.observaciones ?? '');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [duplicados, setDuplicados] = useState<PosibleDuplicado[] | null>(null);

  async function guardar(confirmarDuplicado: boolean) {
    setError(null);
    setGuardando(true);
    try {
      const cuerpo = {
        ...normalizarForm(persona),
        // Solo se envía si cambió: una institución archivada después sigue en la ficha (AD-D08).
        ...((institucion?.id ?? null) !== (inicial?.id ?? null) && {
          institucionId: institucion?.id ?? null,
        }),
        observaciones,
        ...(paciente ? {} : { confirmarDuplicado }),
      };
      const r = paciente
        ? await api<PacienteDetalle>('PATCH', `/pacientes/${paciente.datos.id}`, cuerpo)
        : await api<PacienteDetalle>('POST', '/pacientes', cuerpo);
      await alGuardado(r);
    } catch (err) {
      if (err instanceof ErrorDeApi && err.codigo === 'POSIBLE_DUPLICADO') {
        setDuplicados((err.extra?.candidatos as PosibleDuplicado[]) ?? []);
      } else {
        if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
        setError(err instanceof ErrorDeApi ? err.message : 'No se pudo guardar');
      }
    } finally {
      setGuardando(false);
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setDuplicados(null);
    void guardar(false);
  }

  return (
    <Dialogo titulo={paciente ? 'Editar paciente' : 'Nuevo paciente'} alCerrar={alCerrar} ancho>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          {duplicados && (
            <Alerta tipo="info">
              <strong>Ya hay un paciente con ese documento.</strong> Revisá si es la misma persona:
              <ul className="lista-simple">
                {duplicados.map((c) => (
                  <li key={c.id}>
                    <span>
                      {c.apellido}, {c.nombre} · {c.documentoTipo} {c.documentoNumero}
                      {c.archivado && <em className="etiqueta"> archivado</em>}
                    </span>
                    <Link to={`/centro/pacientes/${c.id}`} target="_blank" rel="noreferrer">
                      Abrir ficha
                    </Link>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="boton"
                onClick={() => void guardar(true)}
                disabled={guardando}
              >
                Es otra persona, crear igual
              </button>
            </Alerta>
          )}
          <CamposPersona valor={persona} alCambiar={setPersona} errores={campos} />
          <SelectorInstitucion
            valor={institucion}
            alCambiar={setInstitucion}
            textoAnterior={paciente?.institucionEducativa}
            error={campos.institucionId}
          />
          <div className="campo">
            <label htmlFor="pac-obs">Observaciones administrativas (opcional)</label>
            <textarea
              id="pac-obs"
              rows={3}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
            <small className="ayuda">
              Solo datos administrativos. Lo clínico va en el historial, nunca acá.
            </small>
            {campos.observaciones && <small className="error-campo">{campos.observaciones}</small>}
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
