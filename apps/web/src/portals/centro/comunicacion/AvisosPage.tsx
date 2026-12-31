import {
  formatearFechaHora,
  PORTALES,
  RECURSOS,
  type Aviso,
  type EquipoResumen,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Campo, Cargando } from '../../../shared/ui/componentes';
import { Dialogo } from '../../../shared/ui/Dialogo';
import { PestanasComunicacion } from './MensajesPage';

const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);

/** Tarjeta de un aviso (también en el inicio). */
export function TarjetaAviso({ a, alArchivar }: { a: Aviso; alArchivar?: () => void }) {
  return (
    <article className="aviso">
      <header>
        <h3>{a.titulo}</h3>
        <small className="sub">
          {a.equipo ?? 'Todo el centro'} · {a.autor} · {formatearFechaHora(a.creadoEn)}
          {a.archivadoEn ? ` · archivado ${formatearFechaHora(a.archivadoEn)}` : ''}
        </small>
      </header>
      <p className="texto-libre">{a.cuerpo}</p>
      {alArchivar && a.puedeArchivar && (
        <button className="enlace" onClick={alArchivar}>
          Archivar
        </button>
      )}
    </article>
  );
}

/** RF-65: avisos generales a todo el centro o a un equipo. */
export function AvisosPage() {
  const { puede } = useAuth();
  const publica = puede(PORTALES.CENTRO, RECURSOS.MENSAJES, 'crear');
  const [archivados, setArchivados] = useState(false);
  const [avisos, setAvisos] = useState<Aviso[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setAvisos(await api<Aviso[]>('GET', `/avisos?archivados=${archivados ? 1 : 0}`));
      setError(null);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron cargar los avisos'));
    }
  }, [archivados]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function archivar(id: string) {
    try {
      await api('POST', `/avisos/${id}/archivar`, {});
      setMensaje('Aviso archivado.');
      await cargar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo archivar el aviso'));
    }
  }

  return (
    <>
      <div className="encabezado-pagina">
        <h1>Comunicación</h1>
        {publica && (
          <button className="boton primario" onClick={() => setNuevo(true)}>
            Publicar aviso
          </button>
        )}
      </div>
      <PestanasComunicacion activa="avisos" />
      <label className="casilla">
        <input
          type="checkbox"
          checked={archivados}
          onChange={(e) => {
            setAvisos(null);
            setArchivados(e.target.checked);
          }}
        />
        Ver archivados
      </label>
      {mensaje && <Alerta tipo="ok">{mensaje}</Alerta>}
      {error && <Alerta>{error}</Alerta>}
      {!avisos && !error && <Cargando />}
      {avisos && avisos.length === 0 && (
        <p className="vacio">
          {archivados ? 'No hay avisos archivados.' : 'No hay avisos vigentes.'}
        </p>
      )}
      <div className="lista-avisos">
        {avisos?.map((a) => (
          <TarjetaAviso key={a.id} a={a} alArchivar={() => void archivar(a.id)} />
        ))}
      </div>
      {nuevo && (
        <DialogoAviso
          alCerrar={() => setNuevo(false)}
          alGuardar={async () => {
            setNuevo(false);
            setMensaje('Aviso publicado. Les llega a los destinatarios en la app.');
            setArchivados(false);
            await cargar();
          }}
        />
      )}
    </>
  );
}

function DialogoAviso({
  alCerrar,
  alGuardar,
}: {
  alCerrar: () => void;
  alGuardar: () => Promise<void>;
}) {
  const { alcance } = useAuth();
  const idDestino = useId();
  const idCuerpo = useId();
  const [titulo, setTitulo] = useState('');
  const [cuerpo, setCuerpo] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [equipos, setEquipos] = useState<EquipoResumen[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const todos = alcance(PORTALES.CENTRO, RECURSOS.EQUIPOS, 'editar') === 'todos';

  useEffect(() => {
    api<EquipoResumen[]>('GET', '/equipos')
      .then((l) => setEquipos(todos ? l : l.filter((e) => e.soyIntegrante)))
      .catch(() => setEquipos([]));
  }, [todos]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    setCampos({});
    try {
      await api('POST', '/avisos', { titulo, cuerpo, equipoId: equipoId || null });
      await alGuardar();
    } catch (err) {
      if (err instanceof ErrorDeApi && err.campos) setCampos(err.campos);
      setError(mensajeDe(err, 'No se pudo publicar el aviso'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialogo titulo="Publicar aviso" alCerrar={alCerrar}>
      {(cerrar) => (
        <form onSubmit={enviar} noValidate>
          {error && <Alerta>{error}</Alerta>}
          <div className="campo">
            <label htmlFor={idDestino}>Para</label>
            <select id={idDestino} value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
              <option value="">Todo el centro</option>
              {equipos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </div>
          <Campo
            etiqueta="Título"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            maxLength={120}
            error={campos.titulo}
            autoFocus
          />
          <div className="campo">
            <label htmlFor={idCuerpo}>Aviso</label>
            <textarea
              id={idCuerpo}
              value={cuerpo}
              rows={5}
              maxLength={4000}
              onChange={(e) => setCuerpo(e.target.value)}
            />
            {campos.cuerpo && <span className="error-campo">{campos.cuerpo}</span>}
            <small className="ayuda">
              Lo leen todos los destinatarios: no incluyas datos de pacientes.
            </small>
          </div>
          <div className="botones-dialogo">
            <button type="button" className="boton secundario" onClick={cerrar}>
              Cancelar
            </button>
            <button className="boton primario" disabled={enviando}>
              {enviando ? 'Publicando…' : 'Publicar'}
            </button>
          </div>
        </form>
      )}
    </Dialogo>
  );
}
