import {
  ETIQUETA_ESTADO_DAI,
  ETIQUETA_TIPO_INSTITUCION,
  PORTALES,
  RECURSOS,
  separarSuperpuestos,
  type MapaDai,
  type PuntoMapa,
  type ResultadoUbicar,
} from '@ciep/shared';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, ErrorDeApi } from '../../../shared/api/cliente';
import { useAuth } from '../../../shared/auth/AuthContext';
import { Alerta, Cargando } from '../../../shared/ui/componentes';

const CENTRO_CORDOBA: L.LatLngTuple = [-31.4167, -64.1833];
const mensaje = (err: unknown, otro: string) => (err instanceof ErrorDeApi ? err.message : otro);
const claseDe = (p: PuntoMapa) => (p.tipo === 'dai' ? p.estado.toLowerCase() : 'institucion');
const fichaDe = (p: PuntoMapa) =>
  p.tipo === 'dai' ? `/dai/directorio/${p.id}` : `/dai/instituciones/${p.id}`;

type Ubicado = PuntoMapa & { lat: number; lng: number };
const estaUbicado = (p: PuntoMapa): p is Ubicado => p.lat !== null && p.lng !== null;

function icono(p: PuntoMapa) {
  const pin = document.createElement('div');
  pin.className = `pin-mapa pin-${claseDe(p)}${p.precision === 'APROXIMADA' ? ' pin-aprox' : ''}`;
  const letra = document.createElement('span');
  letra.textContent = p.nombre.trim().charAt(0).toUpperCase();
  pin.append(letra);
  return L.divIcon({
    className: '',
    html: pin,
    iconSize: [32, 32],
    iconAnchor: [16, 38],
    popupAnchor: [0, -36],
  });
}

/** Mapa de DAI e instituciones, para Dirección (D-060). */
export function MapaPage() {
  const editable = useAuth().puede(PORTALES.DAI, RECURSOS.DAI_MAPA, 'editar');
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<L.Map | null>(null);
  const [datos, setDatos] = useState<MapaDai | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<{ punto: Ubicado; nodo: HTMLElement } | null>(null);
  const [marcando, setMarcando] = useState<PuntoMapa | null>(null);
  const [elegido, setElegido] = useState<L.LatLng | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const m = L.map(contenedor.current!).setView(CENTRO_CORDOBA, 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      // OpenStreetMap exige saber qué sitio pide las imágenes; el resto de la app no manda referente.
      referrerPolicy: 'strict-origin-when-cross-origin',
    }).addTo(m);
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
    };
  }, []);

  // Carga lo guardado y, si hay direcciones nuevas o cambiadas, las busca de a tandas.
  useEffect(() => {
    let vigente = true;
    void (async () => {
      try {
        let actual = await api<MapaDai>('GET', '/dai/mapa');
        while (vigente) {
          setDatos(actual);
          setBuscando(actual.pendientes > 0);
          if (!actual.pendientes) return;
          const r = await api<ResultadoUbicar>('POST', '/dai/mapa/ubicar');
          if (!vigente) return;
          if (!r.disponible) {
            setDatos(r.mapa);
            setBuscando(false);
            setError(
              'El servicio de direcciones no respondió. Las que faltan se buscan la próxima vez que abras el mapa.',
            );
            return;
          }
          actual = r.mapa;
        }
      } catch (err) {
        if (!vigente) return;
        setBuscando(false);
        setError(mensaje(err, 'No se pudo cargar el mapa'));
      }
    })();
    return () => {
      vigente = false;
    };
  }, []);

  useEffect(() => {
    const m = mapa.current;
    const ubicados = datos?.puntos.filter(estaUbicado) ?? [];
    if (!m || !ubicados.length) return;
    const capa = L.layerGroup().addTo(m);
    for (const p of separarSuperpuestos(ubicados)) {
      const nodo = document.createElement('div');
      L.marker([p.latDibujo, p.lngDibujo], { icon: icono(p), title: p.nombre, alt: p.nombre })
        .bindPopup(nodo, { maxWidth: 280, minWidth: 200 })
        .on('popupopen', () => setAbierto({ punto: p, nodo }))
        .on('popupclose', () => setAbierto((a) => (a?.nodo === nodo ? null : a)))
        .addTo(capa);
    }
    m.fitBounds(L.latLngBounds(ubicados.map((p) => [p.lat, p.lng])), {
      padding: [40, 40],
      maxZoom: 15,
    });
    return () => void capa.remove();
  }, [datos]);

  // El contenido del globo lo dibuja React después de abrirlo: se recalcula su tamaño.
  useEffect(() => {
    if (!abierto) return;
    mapa.current?.eachLayer((c) => {
      if (c instanceof L.Popup && c.getContent() === abierto.nodo) c.update();
    });
  }, [abierto]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !marcando) return;
    const elegir = (e: L.LeafletMouseEvent) => setElegido(e.latlng.wrap());
    m.on('click', elegir);
    return () => void m.off('click', elegir);
  }, [marcando]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !marcando || !elegido) return;
    const marca = L.marker(elegido, { icon: icono(marcando), interactive: false }).addTo(m);
    return () => void marca.remove();
  }, [marcando, elegido]);

  const empezar = useCallback((p: PuntoMapa) => {
    mapa.current?.closePopup();
    setError(null);
    setElegido(null);
    setMarcando(p);
    contenedor.current?.scrollIntoView({ block: 'center' });
  }, []);
  const terminar = () => {
    setMarcando(null);
    setElegido(null);
  };

  async function guardar() {
    if (!marcando || !elegido) return;
    setGuardando(true);
    setError(null);
    try {
      setDatos(
        await api<MapaDai>('PUT', `/dai/mapa/${marcando.tipo}/${marcando.id}`, {
          lat: elegido.lat,
          lng: elegido.lng,
        }),
      );
      terminar();
    } catch (err) {
      setError(mensaje(err, 'No se pudo guardar el punto'));
    } finally {
      setGuardando(false);
    }
  }

  const sinUbicar = datos?.puntos.filter((p) => !estaUbicado(p)) ?? [];
  return (
    <>
      <h1>Mapa</h1>
      <p className="ayuda">
        Dónde viven los DAI y dónde están las instituciones. Las direcciones se buscan solas; las
        que no aparecen se marcan a mano.
      </p>
      {error && <Alerta>{error}</Alerta>}
      {!datos && !error && <Cargando />}
      {buscando && (
        <Alerta tipo="info">
          Buscando {datos?.pendientes} {datos?.pendientes === 1 ? 'dirección' : 'direcciones'}…
        </Alerta>
      )}
      <ul className="leyenda-mapa" aria-label="Referencias">
        <li className="ref-institucion">Institución</li>
        <li className="ref-disponible">DAI disponible</li>
        <li className="ref-parcial">DAI parcialmente asignado</li>
        <li className="ref-asignado">DAI asignado</li>
        <li className="ref-aprox">Borde punteado: ubicación aproximada</li>
      </ul>
      {marcando && (
        <div className="marcar-mapa" role="status">
          <span>
            Tocá en el mapa dónde está <strong>{marcando.nombre}</strong>
            {marcando.direccion && ` (${marcando.direccion})`}.
          </span>
          <button
            type="button"
            className="boton"
            onClick={() => setElegido(mapa.current!.getCenter().wrap())}
          >
            Usar el centro del mapa
          </button>
          <button
            type="button"
            className="boton primario"
            disabled={!elegido || guardando}
            onClick={() => void guardar()}
          >
            Guardar punto
          </button>
          <button type="button" className="boton" onClick={terminar}>
            Cancelar
          </button>
        </div>
      )}
      {/* Leaflet agrega sus clases al div del mapa: la que cambia va en el de afuera. */}
      <div className={marcando ? 'eligiendo' : undefined}>
        <div
          ref={contenedor}
          className="mapa-dai"
          role="region"
          aria-label="Mapa de DAI e instituciones"
        />
      </div>
      {abierto &&
        createPortal(
          <Globo punto={abierto.punto} alCorregir={editable ? empezar : undefined} />,
          abierto.nodo,
        )}
      {datos && sinUbicar.length > 0 && (
        <section className="tarjeta-seccion">
          <h2>Sin ubicar ({sinUbicar.length})</h2>
          <ul className="lista-simple">
            {sinUbicar.map((p) => (
              <li key={`${p.tipo}-${p.id}`}>
                <span>
                  <Link to={fichaDe(p)}>{p.nombre}</Link>
                  <br />
                  <small className="ayuda">
                    {p.tipo === 'dai' ? 'DAI' : 'Institución'} ·{' '}
                    {!p.direccion?.trim()
                      ? 'Sin domicilio cargado'
                      : p.precision
                        ? `No se encontró: ${p.direccion}`
                        : `Todavía sin buscar: ${p.direccion}`}
                  </small>
                </span>
                {editable && (
                  <button type="button" className="boton" onClick={() => empezar(p)}>
                    Marcar en el mapa
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Globo({ punto: p, alCorregir }: { punto: Ubicado; alCorregir?: (p: PuntoMapa) => void }) {
  return (
    <div className="globo-mapa">
      <strong>{p.nombre}</strong>
      <span>
        {p.tipo === 'dai'
          ? `DAI · ${ETIQUETA_ESTADO_DAI[p.estado]}`
          : ETIQUETA_TIPO_INSTITUCION[p.tipoInstitucion]}
      </span>
      {p.direccion && <span>{p.direccion}</span>}
      {p.zonas.length > 0 && <span>Zona: {p.zonas.join(', ')}</span>}
      {p.precision === 'APROXIMADA' && <em>Ubicación aproximada: conviene revisarla.</em>}
      {p.precision === 'MANUAL' && <em>Marcado a mano.</em>}
      <Link to={fichaDe(p)}>Ver ficha</Link>
      {/* Solo instituciones: el enlace le pasa el punto a Google, y el de un DAI es su casa. */}
      {p.tipo === 'institucion' && (
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Cómo llegar
        </a>
      )}
      {alCorregir && (
        <button type="button" className="enlace" onClick={() => alCorregir(p)}>
          Corregir ubicación
        </button>
      )}
    </div>
  );
}
