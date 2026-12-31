import {
  formatearFechaHora,
  PORTALES,
  RECURSOS,
  type Contacto,
  type ConversacionDetalle,
  type ConversacionResumen,
} from '@ciep/shared';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';

const mensajeDe = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);
const CADA_MS = 15_000;
const EVENTO = 'ciep:notificaciones';

/** Pestañas compartidas por Mensajes y Avisos (RF-64, RF-65). */
export function PestanasComunicacion({ activa }: { activa: 'mensajes' | 'avisos' }) {
  return (
    <nav className="pestanas" aria-label="Comunicación">
      <Link to="/centro/mensajes" className={activa === 'mensajes' ? 'activa' : undefined}>
        Mensajes
      </Link>
      <Link to="/centro/avisos" className={activa === 'avisos' ? 'activa' : undefined}>
        Avisos
      </Link>
    </nav>
  );
}

/** RF-64: conversaciones del equipo y directas. A la izquierda la lista; a la derecha, la abierta. */
export function MensajesPage() {
  const { id } = useParams();
  const navegar = useNavigate();
  const { puede } = useAuth();
  const escribe = puede(PORTALES.CENTRO, RECURSOS.MENSAJES, 'crear');
  const [lista, setLista] = useState<ConversacionResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contactos, setContactos] = useState<Contacto[] | null>(null);
  const idNueva = useId();

  const cargarLista = useCallback(async () => {
    try {
      setLista(await api<ConversacionResumen[]>('GET', '/mensajes/conversaciones'));
    } catch (err) {
      setError(mensajeDe(err, 'No se pudieron cargar los mensajes'));
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargarLista(), 0);
    const i = setInterval(() => void cargarLista(), CADA_MS);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [cargarLista, id]);

  async function abrir(destino: { equipoId: string } | { usuarioId: string }) {
    try {
      const c = await api<{ id: string }>('POST', '/mensajes/conversaciones', destino);
      navegar(`/centro/mensajes/${c.id}`);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo abrir la conversación'));
    }
  }

  return (
    <>
      <h1>Comunicación</h1>
      <PestanasComunicacion activa="mensajes" />
      {error && <Alerta>{error}</Alerta>}
      <div className={id ? 'mensajeria con-abierta' : 'mensajeria'}>
        <aside className="lista-conversaciones" aria-label="Conversaciones">
          {escribe && (
            <div className="campo">
              <label htmlFor={idNueva}>Mensaje directo a</label>
              <select
                id={idNueva}
                value=""
                onFocus={() => {
                  if (!contactos)
                    void api<Contacto[]>('GET', '/mensajes/contactos').then(setContactos);
                }}
                onChange={(e) => e.target.value && void abrir({ usuarioId: e.target.value })}
              >
                <option value="">{contactos ? 'Elegir persona' : 'Elegir persona…'}</option>
                {contactos?.map((c) => (
                  <option key={c.usuarioId} value={c.usuarioId}>
                    {c.nombre} ({c.rol})
                  </option>
                ))}
              </select>
            </div>
          )}
          {!lista && !error && <Cargando />}
          {lista && lista.length === 0 && (
            <p className="vacio">
              Todavía no tenés conversaciones. Si integrás un equipo, su conversación aparece acá.
            </p>
          )}
          <ul>
            {lista?.map((c) => (
              <li key={c.id ?? `equipo-${c.equipoId}`}>
                <button
                  className={c.id && c.id === id ? 'conversacion activa' : 'conversacion'}
                  onClick={() =>
                    c.id
                      ? navegar(`/centro/mensajes/${c.id}`)
                      : void abrir({ equipoId: c.equipoId! })
                  }
                >
                  <span className="titulo-conversacion">
                    {c.tipo === 'EQUIPO' ? '👥 ' : ''}
                    {c.titulo}
                  </span>
                  {c.noLeidos > 0 && (
                    <span className="contador" aria-label={`${c.noLeidos} sin leer`}>
                      {c.noLeidos}
                    </span>
                  )}
                  <small>
                    {c.ultimoMensajeEn ? formatearFechaHora(c.ultimoMensajeEn) : 'Sin mensajes'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <section className="conversacion-abierta">
          {id && (
            <p className="volver-movil">
              <Link to="/centro/mensajes">← Conversaciones</Link>
            </p>
          )}
          {id ? (
            <Conversacion key={id} id={id} escribe={escribe} alLeer={() => void cargarLista()} />
          ) : (
            <p className="vacio">Elegí una conversación o escribile a alguien.</p>
          )}
        </section>
      </div>
    </>
  );
}

function Conversacion({
  id,
  escribe,
  alLeer,
}: {
  id: string;
  escribe: boolean;
  alLeer: () => void;
}) {
  const [c, setC] = useState<ConversacionDetalle | null>(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const idTexto = useId();

  const cargar = useCallback(async () => {
    try {
      const nueva = await api<ConversacionDetalle>('GET', `/mensajes/conversaciones/${id}`);
      setC((vieja) => {
        if (vieja?.mensajes.at(-1)?.id !== nueva.mensajes.at(-1)?.id)
          setTimeout(() => fin.current?.scrollIntoView({ block: 'end' }), 0);
        return nueva;
      });
      window.dispatchEvent(new Event(EVENTO));
      alLeer();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo abrir la conversación'));
    }
    // alLeer cambia en cada render del padre; la conversación se recarga por su id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    const i = setInterval(() => void cargar(), CADA_MS);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [cargar]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setEnviando(true);
    setError(null);
    try {
      await api('POST', `/mensajes/conversaciones/${id}/mensajes`, { texto });
      setTexto('');
      await cargar();
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo enviar el mensaje'));
    } finally {
      setEnviando(false);
    }
  }

  if (error && !c) return <Alerta>{error}</Alerta>;
  if (!c) return <Cargando />;
  return (
    <>
      <h2>{c.titulo}</h2>
      <div className="hilo" aria-live="polite">
        {c.hayMas && <p className="sub">Se muestran los últimos 50 mensajes.</p>}
        {c.mensajes.length === 0 && <p className="vacio">Todavía no hay mensajes.</p>}
        {c.mensajes.map((m) => (
          <article key={m.id} className={m.propio ? 'burbuja propia' : 'burbuja'}>
            <header>
              <strong>{m.propio ? 'Vos' : m.autor}</strong>{' '}
              <time dateTime={m.creadoEn}>{formatearFechaHora(m.creadoEn)}</time>
            </header>
            <p className="texto-libre">{m.texto}</p>
          </article>
        ))}
        <div ref={fin} />
      </div>
      {error && <Alerta>{error}</Alerta>}
      {escribe && (
        <form className="redactar" onSubmit={enviar}>
          <label htmlFor={idTexto} className="solo-lectores">
            Mensaje
          </label>
          <textarea
            id={idTexto}
            value={texto}
            maxLength={4000}
            rows={3}
            placeholder="Escribí un mensaje"
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void enviar(e);
            }}
          />
          <div className="acciones-fila">
            <small className="ayuda">
              Se guarda cifrado. Sobre pacientes, lo mínimo: lo clínico va en el historial.
            </small>
            <button className="boton primario" disabled={enviando || !texto.trim()}>
              {enviando ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}
