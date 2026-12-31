import { formatearFechaHora, type Notificacion } from '@ciep/shared';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { Alerta, Cargando } from '../../../shared/ui/componentes';
import { nombrePersona } from '../agenda/comun';

const CADA_MS = 60_000;
const EVENTO = 'ciep:notificaciones';
/** Avisa a la campanita que cambió la cantidad de no leídas (sin esperar al próximo sondeo). */
const avisarCambio = () => window.dispatchEvent(new Event(EVENTO));

/** RF-66: campanita con la cantidad de notificaciones sin leer. Consulta cada minuto y al navegar. */
export function Campanita({ destino = '/centro/notificaciones' }: { destino?: string }) {
  const { pathname } = useLocation();
  const [cantidad, setCantidad] = useState(0);

  const consultar = useCallback(async () => {
    try {
      setCantidad((await api<{ cantidad: number }>('GET', '/notificaciones/no-leidas')).cantidad);
    } catch {
      // Sin conexión o sesión vencida: la campanita no molesta; lo resuelve el resto de la app.
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void consultar(), 0);
    const i = setInterval(() => void consultar(), CADA_MS);
    window.addEventListener(EVENTO, consultar);
    return () => {
      clearTimeout(t);
      clearInterval(i);
      window.removeEventListener(EVENTO, consultar);
    };
  }, [consultar, pathname]);

  const texto = cantidad === 0 ? 'Notificaciones' : `Notificaciones: ${cantidad} sin leer`;
  return (
    <Link to={destino} className="campanita" aria-label={texto} title={texto}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          d="M12 3a6 6 0 0 0-6 6v3.6l-1.6 2.7A1 1 0 0 0 5.3 17h13.4a1 1 0 0 0 .9-1.7L18 12.6V9a6 6 0 0 0-6-6Zm-2.5 15a2.5 2.5 0 0 0 5 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {cantidad > 0 && <span className="contador">{cantidad > 99 ? '99+' : cantidad}</span>}
    </Link>
  );
}

/** RF-64 y RF-66: cantidad de mensajes sin leer junto a "Mensajes" en la barra. */
export function MensajesSinLeer() {
  const { pathname } = useLocation();
  const [total, setTotal] = useState(0);
  const consultar = useCallback(async () => {
    try {
      setTotal((await api<{ total: number }>('GET', '/mensajes/no-leidos')).total);
    } catch {
      // Igual que la campanita: si falla, no molesta.
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void consultar(), 0);
    const i = setInterval(() => void consultar(), CADA_MS);
    window.addEventListener(EVENTO, consultar);
    return () => {
      clearTimeout(t);
      clearInterval(i);
      window.removeEventListener(EVENTO, consultar);
    };
  }, [consultar, pathname]);
  if (!total) return null;
  return (
    <span className="contador-nav" aria-label={`${total} sin leer`}>
      {total > 99 ? '99+' : total}
    </span>
  );
}

/** RF-66 / A3: bandeja de notificaciones del usuario. Abrir una la marca como leída. */
export function NotificacionesPage() {
  const navegar = useNavigate();
  const [items, setItems] = useState<Notificacion[] | null>(null);
  const [hayMas, setHayMas] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async (antesDe?: string) => {
    try {
      const q = antesDe ? `?${new URLSearchParams({ antesDe })}` : '';
      const r = await api<{ items: Notificacion[]; hayMas: boolean }>('GET', `/notificaciones${q}`);
      setItems((previas) => (antesDe ? [...(previas ?? []), ...r.items] : r.items));
      setHayMas(r.hayMas);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ErrorDeApi ? err.message : 'No se pudieron cargar las notificaciones',
      );
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(t);
  }, [cargar]);

  async function abrir(n: Notificacion) {
    if (!n.leida) {
      await api('POST', `/notificaciones/${n.id}/leida`).catch(() => undefined);
      avisarCambio();
    }
    if (n.enlace) navegar(n.enlace);
    else setItems((xs) => xs?.map((x) => (x.id === n.id ? { ...x, leida: true } : x)) ?? null);
  }

  async function leerTodas() {
    try {
      await api('POST', '/notificaciones/leidas');
      setItems((xs) => xs?.map((x) => ({ ...x, leida: true })) ?? null);
      avisarCambio();
    } catch (err) {
      setError(err instanceof ErrorDeApi ? err.message : 'No se pudieron marcar');
    }
  }

  const sinLeer = items?.some((n) => !n.leida);
  return (
    <>
      <div className="encabezado-pagina">
        <h1>Notificaciones</h1>
        {sinLeer && (
          <button className="boton" onClick={() => void leerTodas()}>
            Marcar todas como leídas
          </button>
        )}
      </div>
      <p className="sub">
        Avisos de la app: alertas de asistencia nuevas y accesos de emergencia a pacientes de tus
        equipos.
      </p>
      {error && <Alerta>{error}</Alerta>}
      {!items && !error && <Cargando />}
      {items && items.length === 0 && <p className="vacio">No tenés notificaciones.</p>}
      {items && items.length > 0 && (
        <ul className="lista-notificaciones">
          {items.map((n) => (
            <li key={n.id} className={n.leida ? undefined : 'no-leida'}>
              <button className="notificacion" onClick={() => void abrir(n)}>
                <span className="notificacion-titulo">
                  {!n.leida && <span className="punto" aria-label="Sin leer" />}
                  {n.titulo}
                  {n.paciente && <> · {nombrePersona(n.paciente)}</>}
                </span>
                {n.cuerpo && <span className="notificacion-cuerpo">{n.cuerpo}</span>}
                <small className="sub">{formatearFechaHora(n.creadaEn)}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hayMas && items && (
        <p className="accesos">
          <button className="boton" onClick={() => void cargar(items.at(-1)!.creadaEn)}>
            Ver anteriores
          </button>
        </p>
      )}
    </>
  );
}
