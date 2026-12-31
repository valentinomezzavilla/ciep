import { z } from 'zod';
import type { EstadoDai, TipoInstitucion } from './dai';

/** Mapa de DAI e instituciones (D-060). */
export const PRECISIONES_PUNTO = ['EXACTA', 'APROXIMADA', 'MANUAL', 'SIN_RESULTADO'] as const;
export type PrecisionPunto = (typeof PRECISIONES_PUNTO)[number];

export const TIPOS_PUNTO = ['institucion', 'dai'] as const;

interface PuntoBase {
  id: string;
  nombre: string;
  direccion: string | null;
  zonas: string[];
  lat: number | null;
  lng: number | null;
  /** `null`: todavía no se buscó la dirección actual. */
  precision: PrecisionPunto | null;
}
export type PuntoMapa = PuntoBase &
  ({ tipo: 'institucion'; tipoInstitucion: TipoInstitucion } | { tipo: 'dai'; estado: EstadoDai });

export interface MapaDai {
  puntos: PuntoMapa[];
  /** Direcciones que todavía no se buscaron. */
  pendientes: number;
}
export interface ResultadoUbicar {
  /** `false`: el servicio de direcciones no respondió; se puede volver a intentar. */
  disponible: boolean;
  mapa: MapaDai;
}

export const ubicarPuntoSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/**
 * Los puntos que caen en el mismo lugar se reparten en un círculo chico, solo para dibujarlos: así
 * ninguno tapa a otro. `lat` y `lng` no cambian.
 */
export function separarSuperpuestos<T extends { lat: number; lng: number }>(
  puntos: T[],
  radioMetros = 12,
): (T & { latDibujo: number; lngDibujo: number })[] {
  const grupos = new Map<string, T[]>();
  for (const p of puntos) {
    const clave = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), p]);
  }
  return [...grupos.values()].flatMap((grupo) =>
    grupo.map((p, i) => {
      if (grupo.length === 1) return { ...p, latDibujo: p.lat, lngDibujo: p.lng };
      const angulo = (2 * Math.PI * i) / grupo.length;
      const metrosPorGrado = 111_320;
      return {
        ...p,
        latDibujo: p.lat + (radioMetros * Math.cos(angulo)) / metrosPorGrado,
        lngDibujo:
          p.lng +
          (radioMetros * Math.sin(angulo)) / (metrosPorGrado * Math.cos((p.lat * Math.PI) / 180)),
      };
    }),
  );
}
