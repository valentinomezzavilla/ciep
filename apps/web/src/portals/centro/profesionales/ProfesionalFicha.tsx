import {
  ETIQUETA_TIPO_LICENCIA,
  ETIQUETA_TIPO_PROFESIONAL,
  NOMBRES_DIA,
  PORTALES,
  RECURSOS,
  TIPOS_LICENCIA,
  formatearFecha,
  type Especialidad,
  type FranjaDisponibilidad,
  type LicenciaListada,
  type ProfesionalDetalle,
  type TipoLicencia,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { DialogoProfesional } from './ProfesionalesPage';
import { Caseload } from '../admisiones/Caseload';

/** Fecha "AAAA-MM-DD" → "dd/mm/aaaa" sin pasar por zonas horarias. */
const fechaCorta = (iso: string) => formatearFecha(new Date(`${iso}T12:00:00-03:00`));

/** Ficha del profesional: datos, disponibilidad semanal (RF-11) y licencias (RF-12). */
export function ProfesionalFicha() {
  const { id = '' } = useParams();
  const { alcance, puede } = useAuth();
  const [p, setP] = useState<ProfesionalDetalle | null>(null);
  const [especialidades, setEspecialidades] = useState<Especialidad[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setP(await api<ProfesionalDetalle>('GET', `/profesionales/${id}`));
      setError(null);
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar la ficha');
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => {
      void cargar();
      void api<Especialidad[]>('GET', '/profesionales/especialidades').then(
        setEspecialidades,
        () => undefined,
      );
    }, 0);
    return () => clearTimeout(t);
  }, [cargar]);

  // D-045: el servidor dice qué puede editar quien consulta (todo, solo su contacto o nada).
  const edicionTotal = p?.edicion === 'TOTAL';
  const soloContacto = p?.edicion === 'CONTACTO';
  const puedeArchivar = alcance(PORTALES.CENTRO, RECURSOS.PROFESIONALES, 'archivar') !== null;

  async function cambiarEstado(accion: 'archivar' | 'reactivar') {
    try {
      setP(await api<ProfesionalDetalle>('POST', `/profesionales/${id}/${accion}`));
      setMensaje(accion === 'archivar' ? 'Profesional archivado.' : 'Profesional reactivado.');
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo completar la acción');
    }
  }

  if (error && !p) return <Alerta>{error}</Alerta>;
  if (!p) return <Cargando />;

  return (
    <>
      <p>
        <Link to="/centro/profesionales">← Profesionales</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {p.apellido}, {p.nombre}
          {p.estado === 'INACTIVO' && <em className="etiqueta"> inactivo</em>}
        </h1>
        <div className="acciones-inicio">
          {(edicionTotal || soloContacto) && (
            <button className="boton" onClick={() => setEditando(true)}>
              {edicionTotal ? 'Editar ficha' : 'Editar mis datos de contacto'}
            </button>
          )}
          {puedeArchivar && p.estado === 'ACTIVO' && (
            <button className="boton" onClick={() => void cambiarEstado('archivar')}>
              Archivar
            </button>
          )}
          {puedeArchivar && p.estado === 'INACTIVO' && (
            <button className="boton" onClick={() => void cambiarEstado('reactivar')}>
              Reactivar
            </button>
          )}
        </div>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}

      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Trabaja en</dt>
          <dd>{ETIQUETA_TIPO_PROFESIONAL[p.tipo]}</dd>
          <dt>Especialidades</dt>
          <dd>{p.especialidades.map((e) => e.nombre).join(', ') || '—'}</dd>
          {p.completo && p.datos && (
            <>
              <dt>Matrícula</dt>
              <dd>{p.matricula || '—'}</dd>
              <dt>Documento</dt>
              <dd>
                {p.datos.documentoNumero
                  ? `${p.datos.documentoTipo} ${p.datos.documentoNumero}`
                  : '—'}
              </dd>
              <dt>Nacimiento</dt>
              <dd>{p.datos.fechaNacimiento ? fechaCorta(p.datos.fechaNacimiento) : '—'}</dd>
              <dt>Correo</dt>
              <dd>{p.datos.email || '—'}</dd>
              <dt>Teléfono</dt>
              <dd>{p.datos.telefono || '—'}</dd>
              <dt>Domicilio</dt>
              <dd>{p.datos.domicilio || '—'}</dd>
              <dt>Usuario del sistema</dt>
              <dd>{p.usuario?.correo ?? 'Sin usuario vinculado'}</dd>
            </>
          )}
        </dl>
        {!p.completo && <p className="ayuda">Tu rol ve solo los datos básicos del profesional.</p>}
      </section>

      <Disponibilidad profesionalId={id} editable={edicionTotal} />
      <Licencias profesionalId={id} editable={edicionTotal || !!p?.licencias} />

      {puede(PORTALES.CENTRO, 'admisiones', 'ver') && <Caseload profesionalId={id} />}
      {editando && (
        <DialogoProfesional
          profesional={p}
          especialidades={especialidades}
          soloContacto={!edicionTotal}
          alCerrar={() => setEditando(false)}
          alGuardado={async (nuevo) => {
            setP(nuevo);
            setEditando(false);
            setMensaje('Ficha actualizada.');
          }}
        />
      )}
    </>
  );
}

interface FilaFranja {
  diaSemana: number;
  desde: string;
  hasta: string;
}

const aFilas = (f: FranjaDisponibilidad[]) =>
  f.map(({ diaSemana, desde, hasta }) => ({ diaSemana, desde, hasta }));

/**
 * Franjas semanales del profesional (RF-11). La reusa el portal DAI (RF-D03) con `base`
 * `/dai/profesionales` y las franjas que ya trae la ficha en `inicial`.
 */
export function Disponibilidad({
  profesionalId,
  editable,
  base = '/profesionales',
  inicial,
  ayuda = 'Franjas en las que el profesional atiende (hora de Córdoba). La agenda solo ofrece turnos dentro de ellas.',
}: {
  profesionalId: string;
  editable: boolean;
  base?: string;
  inicial?: FranjaDisponibilidad[];
  ayuda?: string;
}) {
  const [franjas, setFranjas] = useState<FilaFranja[] | null>(inicial ? aFilas(inicial) : null);
  const [sucio, setSucio] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const traerDelServidor = !inicial;
  useEffect(() => {
    if (!traerDelServidor) return;
    const t = setTimeout(
      () =>
        void api<FranjaDisponibilidad[]>('GET', `${base}/${profesionalId}/disponibilidad`).then(
          (f) => setFranjas(aFilas(f)),
          (err) => setError(err instanceof ErrorDeApi ? err.message : 'No se pudo cargar'),
        ),
      0,
    );
    return () => clearTimeout(t);
  }, [profesionalId, base, traerDelServidor]);

  const cambiar = (i: number, parte: Partial<FilaFranja>) => {
    setFranjas((l) => (l ?? []).map((f, j) => (j === i ? { ...f, ...parte } : f)));
    setSucio(true);
    setOk(false);
  };

  async function guardar() {
    setError(null);
    try {
      const r = await api<FranjaDisponibilidad[] | { disponibilidad: FranjaDisponibilidad[] }>(
        'PUT',
        `${base}/${profesionalId}/disponibilidad`,
        { franjas },
      );
      setFranjas(aFilas(Array.isArray(r) ? r : r.disponibilidad));
      setSucio(false);
      setOk(true);
    } catch (err) {
      setError(
        err instanceof ErrorDeApi
          ? (err.campos?.franjas ?? err.campos?.['franjas.0.hasta'] ?? err.message)
          : 'No se pudo guardar',
      );
    }
  }

  return (
    <section className="tarjeta-seccion">
      <h2>Disponibilidad semanal</h2>
      <p className="ayuda">{ayuda}</p>
      {error && <Alerta>{error}</Alerta>}
      {ok && <Alerta tipo="ok">Disponibilidad guardada.</Alerta>}
      {!franjas ? (
        <Cargando />
      ) : (
        <>
          {franjas.length === 0 && <p className="vacio">Sin franjas cargadas.</p>}
          {franjas.map((f, i) => (
            <div className="fila-franja" key={i}>
              <select
                aria-label="Día"
                value={f.diaSemana}
                disabled={!editable}
                onChange={(e) => cambiar(i, { diaSemana: Number(e.target.value) })}
              >
                {NOMBRES_DIA.map((n, d) => (
                  <option key={n} value={d + 1}>
                    {n}
                  </option>
                ))}
              </select>
              <input
                type="time"
                aria-label="Desde"
                value={f.desde}
                disabled={!editable}
                onChange={(e) => cambiar(i, { desde: e.target.value })}
              />
              <span>a</span>
              <input
                type="time"
                aria-label="Hasta"
                value={f.hasta}
                disabled={!editable}
                onChange={(e) => cambiar(i, { hasta: e.target.value })}
              />
              {editable && (
                <button
                  className="enlace peligro"
                  onClick={() => {
                    setFranjas((l) => (l ?? []).filter((_, j) => j !== i));
                    setSucio(true);
                  }}
                >
                  Quitar
                </button>
              )}
            </div>
          ))}
          {editable && (
            <div className="acciones-inicio">
              <button
                className="boton"
                onClick={() => {
                  setFranjas((l) => [
                    ...(l ?? []),
                    { diaSemana: 1, desde: '09:00', hasta: '13:00' },
                  ]);
                  setSucio(true);
                }}
              >
                Agregar franja
              </button>
              <button className="boton primario" disabled={!sucio} onClick={() => void guardar()}>
                Guardar disponibilidad
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Licencias({ profesionalId, editable }: { profesionalId: string; editable: boolean }) {
  const [lista, setLista] = useState<LicenciaListada[] | null>(null);
  const [tipo, setTipo] = useState<TipoLicencia>('VACACIONES');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [motivo, setMotivo] = useState('');
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLista(await api<LicenciaListada[]>('GET', `/profesionales/${profesionalId}/licencias`));
  }, [profesionalId]);
  useEffect(() => {
    const t = setTimeout(() => void cargar().catch(() => undefined), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    try {
      await api('POST', `/profesionales/${profesionalId}/licencias`, {
        tipo,
        desde,
        hasta,
        motivo,
      });
      setDesde('');
      setHasta('');
      setMotivo('');
      await cargar();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo registrar');
    }
  }

  async function anular(l: LicenciaListada) {
    try {
      await api('POST', `/profesionales/${profesionalId}/licencias/${l.id}/anular`);
      await cargar();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudo anular');
    }
  }

  return (
    <section className="tarjeta-seccion">
      <h2>Licencias y excepciones</h2>
      <p className="ayuda">Bloquean la agenda del profesional en esas fechas.</p>
      {error && <Alerta>{error}</Alerta>}
      {!lista ? (
        <Cargando />
      ) : lista.length === 0 ? (
        <p className="vacio">Sin licencias vigentes.</p>
      ) : (
        <ul className="lista-simple">
          {lista.map((l) => (
            <li key={l.id}>
              <span>
                <strong>{ETIQUETA_TIPO_LICENCIA[l.tipo]}</strong> · {fechaCorta(l.desde)} al{' '}
                {fechaCorta(l.hasta)}
                {l.motivo ? ` · ${l.motivo}` : ''}
              </span>
              {editable && (
                <button className="enlace peligro" onClick={() => void anular(l)}>
                  Anular
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <form onSubmit={agregar} noValidate className="form-en-linea">
          <div className="campo">
            <label htmlFor="lic-tipo">Tipo</label>
            <select
              id="lic-tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoLicencia)}
            >
              {TIPOS_LICENCIA.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO_LICENCIA[t]}
                </option>
              ))}
            </select>
          </div>
          <Campo
            etiqueta="Desde"
            type="date"
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            error={campos.desde}
          />
          <Campo
            etiqueta="Hasta"
            type="date"
            value={hasta}
            onChange={(e) => setHasta(e.target.value)}
            error={campos.hasta}
          />
          <Campo
            etiqueta="Motivo (opcional)"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            error={campos.motivo}
          />
          <button className="boton primario" type="submit">
            Registrar
          </button>
        </form>
      )}
    </section>
  );
}
