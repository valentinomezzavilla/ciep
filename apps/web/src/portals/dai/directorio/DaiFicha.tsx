import {
  ACEPTA_ADJUNTO,
  ETIQUETA_TIPO_DOCUMENTO_DAI,
  TAMANO_MAXIMO_ADJUNTO,
  TIPOS_DOCUMENTO_DAI,
  PORTALES,
  RECURSOS,
  formatearFecha,
  formatearFechaHora,
  type DaiDetalle,
  type TramoDelDai,
  type DocumentoDai,
  type TipoDocumentoDai,
} from '@ciep/shared';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo, DialogoConfirmar } from '../../../shared/ui/Dialogo';
import { leerBase64, peso } from '../../centro/pacientes/Adjuntos';
import { Disponibilidad } from '../../centro/profesionales/ProfesionalFicha';
import { DialogoDai } from './DialogoDai';
import { EtiquetaEstado, horasSemana, useCatalogosDai } from './DirectorioPage';

const fechaCorta = (iso: string) => formatearFecha(new Date(`${iso}T12:00:00-03:00`));
const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

/** Ficha del DAI: datos, perfil, zonas, disponibilidad y documentación (RF-D02 a RF-D08). */
export function DaiFicha() {
  const { id = '' } = useParams();
  const { especialidades, zonas } = useCatalogosDai();
  const { puede } = useAuth();
  const [d, setD] = useState<DaiDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [archivando, setArchivando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setD(await api<DaiDetalle>('GET', `/dai/profesionales/${id}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la ficha'));
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function archivar(motivo: string) {
    try {
      setD(await api<DaiDetalle>('POST', `/dai/profesionales/${id}/archivar`, { motivo }));
      setMensaje('Perfil DAI archivado. Deja de aparecer como disponible.');
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo archivar'));
    }
  }

  async function reactivar() {
    try {
      setD(await api<DaiDetalle>('POST', `/dai/profesionales/${id}/reactivar`));
      setMensaje('Perfil DAI reactivado.');
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo reactivar'));
    }
  }

  if (error && !d) return <Alerta>{error}</Alerta>;
  if (!d) return <Cargando />;
  const pf = d.perfil;

  return (
    <>
      <p>
        <Link to="/dai/directorio">← Directorio</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>
          {d.apellido}, {d.nombre} <EtiquetaEstado estado={d.estado} />
        </h1>
        <div className="acciones-inicio">
          {d.edicion && (
            <button className="boton" onClick={() => setEditando(true)}>
              {d.edicion === 'TOTAL' ? 'Editar ficha' : 'Editar mis datos de contacto'}
            </button>
          )}
          {d.puedeArchivar && !pf.archivado && (
            <button className="boton" onClick={() => setArchivando(true)}>
              Archivar
            </button>
          )}
          {d.puedeArchivar && pf.archivado && (
            <button className="boton" onClick={() => void reactivar()}>
              Reactivar
            </button>
          )}
        </div>
      </div>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {pf.archivado && (
        <Alerta>Perfil archivado{pf.motivoArchivo ? `: ${pf.motivoArchivo}` : ''}.</Alerta>
      )}
      {d.documentacionVencida && <Alerta>Hay documentación vencida: hay que renovarla.</Alerta>}
      {d.datosIncompletos && !pf.archivado && (
        <p className="ayuda">
          Le faltan zonas o franjas de disponibilidad: sin ellas no recibe sugerencias de
          asignación.
        </p>
      )}

      <section className="tarjeta-seccion">
        <h2>Datos</h2>
        <dl className="datos">
          <dt>Trabaja en</dt>
          <dd>{d.tipo === 'AMBOS' ? 'Centro y DAI' : 'DAI'}</dd>
          <dt>Edad</dt>
          <dd>{d.edad ?? '—'}</dd>
          <dt>Especialidades</dt>
          <dd>{d.especialidades.map((e) => e.nombre).join(', ') || '—'}</dd>
          <dt>Zonas</dt>
          <dd>{d.zonas.map((z) => z.nombre).join(', ') || '—'}</dd>
          <dt>Correo</dt>
          <dd>{d.email || '—'}</dd>
          <dt>Teléfono</dt>
          <dd>{d.telefono || '—'}</dd>
          {'domicilio' in d && (
            <>
              <dt>Domicilio</dt>
              <dd>{d.domicilio || '—'}</dd>
            </>
          )}
          {d.datos && (
            <>
              <dt>Documento</dt>
              <dd>
                {d.datos.documentoNumero
                  ? `${d.datos.documentoTipo} ${d.datos.documentoNumero}`
                  : '—'}
              </dd>
              <dt>Matrícula</dt>
              <dd>{d.matricula || '—'}</dd>
            </>
          )}
          <dt>Disponibilidad semanal</dt>
          <dd>
            {horasSemana(d.minutosDisponibles)}
            {d.minutosAsignados > 0 && ` · ${horasSemana(d.minutosAsignados)} asignadas`}
          </dd>
        </dl>
      </section>

      <section className="tarjeta-seccion">
        <h2>Perfil profesional</h2>
        <dl className="datos">
          <dt>Título</dt>
          <dd>{pf.titulo || '—'}</dd>
          <dt>Formación</dt>
          <dd>{pf.formacion || '—'}</dd>
          <dt>Experiencia</dt>
          <dd>
            {pf.experienciaAnios != null ? `${pf.experienciaAnios} años. ` : ''}
            {pf.experiencia || (pf.experienciaAnios == null ? '—' : '')}
          </dd>
          <dt>Distancia que acepta</dt>
          <dd>{pf.radioKm != null ? `${pf.radioKm} km` : '—'}</dd>
          <dt>Observaciones</dt>
          <dd>{pf.observaciones || '—'}</dd>
        </dl>
      </section>

      <Disponibilidad
        key={d.disponibilidad.map((f) => `${f.diaSemana}${f.desde}${f.hasta}`).join()}
        profesionalId={id}
        base="/dai/profesionales"
        inicial={d.disponibilidad}
        editable={!!d.edicion && !pf.archivado}
        ayuda="Franjas en las que puede acompañar (hora de Córdoba). Si también trabaja en el Centro, son las mismas que usa la agenda."
      />

      {d.puedeVerDocumentos && (
        <Documentacion
          id={id}
          cargar={d.puedeCargarDocumentos && !pf.archivado}
          archivar={d.puedeArchivarDocumentos}
          alCambiar={cargar}
        />
      )}

      {puede(PORTALES.DAI, RECURSOS.DAI_ASIGNACIONES, 'ver') && <Historial id={id} />}

      {archivando && (
        <DialogoConfirmar
          titulo="Archivar el perfil DAI"
          texto="Deja de aparecer como disponible. Se puede reactivar."
          boton="Archivar"
          pideMotivo
          alConfirmar={(motivo) => void archivar(motivo)}
          alCerrar={() => setArchivando(false)}
        />
      )}
      {editando && (
        <DialogoDai
          dai={d}
          especialidades={especialidades}
          zonas={zonas}
          alCerrar={() => setEditando(false)}
          alGuardado={async (nuevo) => {
            setD(nuevo);
            setEditando(false);
            setMensaje('Ficha actualizada.');
          }}
        />
      )}
    </>
  );
}

/** RF-D06 · RN-D16: documentación con vencimiento. Los archivos se guardan cifrados y se descargan. */
/**
 * RF-D07: asignaciones del DAI por tramos. El paciente figura solo si quien mira puede ver esa
 * asignación (RN-D10): el propio DAI no ve a los pacientes de tramos ya terminados.
 */
function Historial({ id }: { id: string }) {
  const [tramos, setTramos] = useState<TramoDelDai[] | null>(null);
  const [oculto, setOculto] = useState(false);
  useEffect(() => {
    api<TramoDelDai[]>('GET', `/dai/asignaciones/historial/${id}`).then(setTramos, () =>
      setOculto(true),
    );
  }, [id]);
  if (oculto) return null;
  return (
    <section className="tarjeta-seccion">
      <h2>Historial de asignaciones</h2>
      {!tramos ? (
        <Cargando />
      ) : tramos.length === 0 ? (
        <p className="vacio">Todavía no tuvo asignaciones.</p>
      ) : (
        <div className="tabla-contenedor">
          <table>
            <thead>
              <tr>
                <th>Paciente</th>
                <th>Institución</th>
                <th>Desde</th>
                <th>Hasta</th>
                <th>Motivo de fin</th>
              </tr>
            </thead>
            <tbody>
              {tramos.map((t) => (
                <tr key={`${t.asignacionId}-${t.desde}`}>
                  <td>
                    {t.paciente ? (
                      <Link to={`/dai/asignaciones/${t.asignacionId}`}>
                        {t.paciente.apellido}, {t.paciente.nombre}
                      </Link>
                    ) : (
                      <span className="ayuda">Reservado</span>
                    )}
                  </td>
                  <td>{t.institucion.nombre}</td>
                  <td>{fechaCorta(t.desde)}</td>
                  <td>{t.hasta ? fechaCorta(t.hasta) : 'actual'}</td>
                  <td>{t.motivoFin ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Documentacion({
  id,
  cargar: puedeCargar,
  archivar: puedeArchivar,
  alCambiar,
}: {
  id: string;
  cargar: boolean;
  archivar: boolean;
  alCambiar: () => Promise<void>;
}) {
  const [lista, setLista] = useState<DocumentoDai[] | null>(null);
  const [verArchivados, setVerArchivados] = useState(false);
  const [nuevo, setNuevo] = useState(false);
  const [archivando, setArchivando] = useState<DocumentoDai | null>(null);
  const [error, setError] = useState<string | null>(null);

  const traer = useCallback(async () => {
    try {
      setLista(
        await api<DocumentoDai[]>(
          'GET',
          `/dai/profesionales/${id}/documentos${verArchivados ? '?archivados=1' : ''}`,
        ),
      );
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo cargar la documentación'));
    }
  }, [id, verArchivados]);

  useEffect(() => {
    const t = setTimeout(() => void traer(), 0);
    return () => clearTimeout(t);
  }, [traer]);

  async function archivar(doc: DocumentoDai, motivo: string) {
    try {
      await api('POST', `/dai/profesionales/${id}/documentos/${doc.id}/archivar`, { motivo });
      await traer();
      await alCambiar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo archivar'));
    }
  }

  return (
    <section className="tarjeta-seccion">
      <div className="encabezado-pagina">
        <h2>Documentación</h2>
        <div className="acciones-inicio">
          <label className="casilla">
            <input
              type="checkbox"
              checked={verArchivados}
              onChange={(e) => setVerArchivados(e.target.checked)}
            />
            Ver archivados
          </label>
          {puedeCargar && (
            <button className="boton" onClick={() => setNuevo(true)}>
              Cargar documento
            </button>
          )}
        </div>
      </div>
      <p className="ayuda">
        Títulos, seguros y certificados. Antes de que venzan llega un aviso; la descarga queda
        registrada.
      </p>
      {error && <Alerta>{error}</Alerta>}
      {!lista ? (
        !error && <Cargando />
      ) : lista.length === 0 ? (
        <p className="vacio">Sin documentación cargada.</p>
      ) : (
        <ul className="lista-adjuntos">
          {lista.map((doc) => (
            <li key={doc.id} className={doc.archivado ? 'fila-archivada' : undefined}>
              <div className="adjunto-encabezado">
                <strong>{doc.descripcion}</strong>
                <em className="etiqueta">{ETIQUETA_TIPO_DOCUMENTO_DAI[doc.tipo]}</em>
                {doc.vencido && !doc.archivado && (
                  <em className="etiqueta etiqueta-vencida">vencido</em>
                )}
                {doc.archivado && <em className="etiqueta">archivado</em>}
              </div>
              <div className="ayuda">
                {doc.venceEl ? `Vence el ${fechaCorta(doc.venceEl)}` : 'Sin vencimiento'} · cargado
                el {formatearFechaHora(doc.cargadoEn)}
                {doc.motivoArchivo ? ` · Motivo del archivo: ${doc.motivoArchivo}` : ''}
              </div>
              <div className="acciones-inicio">
                <a
                  className="enlace"
                  href={`/api/v1/dai/profesionales/${id}/documentos/${doc.id}/archivo`}
                  download
                >
                  Descargar {doc.nombreArchivo} ({peso(doc.tamano)})
                </a>
                {puedeArchivar && !doc.archivado && (
                  <button className="enlace peligro" onClick={() => setArchivando(doc)}>
                    Archivar
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {archivando && (
        <DialogoConfirmar
          titulo={`Archivar "${archivando.descripcion}"`}
          boton="Archivar"
          pideMotivo
          alConfirmar={(motivo) => void archivar(archivando, motivo)}
          alCerrar={() => setArchivando(null)}
        />
      )}
      {nuevo && (
        <DialogoDocumento
          id={id}
          alCerrar={() => setNuevo(false)}
          alGuardado={async () => {
            setNuevo(false);
            await traer();
            await alCambiar();
          }}
        />
      )}
    </section>
  );
}

function DialogoDocumento({
  id,
  alCerrar,
  alGuardado,
}: {
  id: string;
  alCerrar: () => void;
  alGuardado: () => Promise<void>;
}) {
  const [tipo, setTipo] = useState<TipoDocumentoDai>('TITULO');
  const [descripcion, setDescripcion] = useState('');
  const [venceEl, setVenceEl] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCampos({});
    if (!archivo) return setError('Elegí el archivo');
    if (archivo.size > TAMANO_MAXIMO_ADJUNTO) return setError('El archivo supera los 20 MB');
    setEnviando(true);
    try {
      await api('POST', `/dai/profesionales/${id}/documentos`, {
        tipo,
        descripcion,
        venceEl,
        archivo: { nombre: archivo.name, contenido: await leerBase64(archivo) },
      });
      await alGuardado();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo cargar el documento'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialogo titulo="Cargar documento" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <div className="campo">
            <label htmlFor="doc-tipo">Tipo</label>
            <select
              id="doc-tipo"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as TipoDocumentoDai)}
            >
              {TIPOS_DOCUMENTO_DAI.map((t) => (
                <option key={t} value={t}>
                  {ETIQUETA_TIPO_DOCUMENTO_DAI[t]}
                </option>
              ))}
            </select>
          </div>
          <Campo
            etiqueta="Descripción"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            error={campos.descripcion}
          />
          <Campo
            etiqueta="Vence el (opcional)"
            type="date"
            value={venceEl}
            onChange={(e) => setVenceEl(e.target.value)}
            error={campos.venceEl}
          />
          <div className="campo">
            <label htmlFor="doc-archivo">Archivo (hasta 20 MB)</label>
            <input
              id="doc-archivo"
              type="file"
              accept={ACEPTA_ADJUNTO}
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            />
            {(campos['archivo.nombre'] || campos['archivo.contenido']) && (
              <small className="error-campo">
                {campos['archivo.nombre'] ?? campos['archivo.contenido']}
              </small>
            )}
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton" onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className="boton primario" disabled={enviando}>
              {enviando ? 'Cargando…' : 'Cargar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
