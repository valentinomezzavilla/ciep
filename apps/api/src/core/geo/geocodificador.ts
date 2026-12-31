/**
 * Convierte direcciones en coordenadas con OpenStreetMap (Nominatim), desde el servidor (D-060).
 * Sale solo el texto de la dirección: nunca el nombre ni de quién es. El resultado se guarda en la
 * base, así que cada dirección se consulta una vez.
 */
export interface PuntoEncontrado {
  lat: number;
  lng: number;
  precision: 'EXACTA' | 'APROXIMADA';
}
export interface Geocodificador {
  /** `null` = no se encontró. Lanza si el servicio no responde. */
  buscar(direccion: string): Promise<PuntoEncontrado | null>;
}

const URL_NOMINATIM = 'https://nominatim.openstreetmap.org/search';
// Política de uso de Nominatim: hasta 1 pedido por segundo e identificar la aplicación.
const INTERVALO_MS = 1100;
const AGENTE = 'gestion-interna-centro/1.0';
// Primero la capital: el mismo nombre de calle existe en muchos pueblos cercanos.
const CAPITAL = '-64.32,-31.30,-64.05,-31.53';
// shortcut: fuera de este recuadro no busca (se marca a mano); ampliarlo si trabajan en otra zona.
const ALREDEDORES = '-64.9,-30.8,-63.6,-32.0';

export function consultaDe(direccion: string): string {
  const texto = direccion.trim().replace(/\s+/g, ' ');
  return /c[oó]rdoba/i.test(texto) ? `${texto}, Argentina` : `${texto}, Córdoba, Argentina`;
}

export interface ResultadoNominatim {
  lat: string;
  lon: string;
  category?: string;
  address?: { house_number?: string; city?: string; town?: string; village?: string };
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Fuera de la capital, si la dirección no nombra esa localidad puede ser otra calle igual. */
export function nombraLaLocalidad(direccion: string, r: ResultadoNominatim): boolean {
  const localidad = r.address?.city ?? r.address?.town ?? r.address?.village;
  return !!localidad && sinTildes(direccion).includes(sinTildes(localidad));
}

/** Sin altura, una calle, un barrio o una localidad dan un punto aproximado. */
export function interpretar(resultados: ResultadoNominatim[]): PuntoEncontrado | null {
  const r = resultados[0];
  if (!r) return null;
  const lat = Number(r.lat);
  const lng = Number(r.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const amplio = ['highway', 'place', 'boundary', 'landuse'].includes(r.category ?? '');
  return { lat, lng, precision: r.address?.house_number || !amplio ? 'EXACTA' : 'APROXIMADA' };
}

export function crearGeocodificador(): Geocodificador {
  // Una sola fila para todo el proceso: entre dos pedidos pasa al menos INTERVALO_MS.
  let fila: Promise<unknown> = Promise.resolve();
  const pedir = async (direccion: string, recuadro: string) => {
    const params = new URLSearchParams({
      q: consultaDe(direccion),
      format: 'jsonv2',
      addressdetails: '1',
      limit: '1',
      countrycodes: 'ar',
      viewbox: recuadro,
      bounded: '1',
    });
    const res = await fetch(`${URL_NOMINATIM}?${params}`, {
      headers: { 'User-Agent': AGENTE, 'Accept-Language': 'es' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Nominatim respondió ${res.status}`);
    return (await res.json()) as ResultadoNominatim[];
  };
  const enFila = (direccion: string, recuadro: string) => {
    const resultado = fila.then(() => pedir(direccion, recuadro));
    fila = resultado
      .catch(() => undefined)
      .then(() => new Promise((listo) => setTimeout(listo, INTERVALO_MS)));
    return resultado;
  };
  return {
    async buscar(direccion) {
      const enCapital = interpretar(await enFila(direccion, CAPITAL));
      if (enCapital) return enCapital;
      const afuera = await enFila(direccion, ALREDEDORES);
      const punto = interpretar(afuera);
      return punto && !nombraLaLocalidad(direccion, afuera[0]!)
        ? { ...punto, precision: 'APROXIMADA' }
        : punto;
    },
  };
}
