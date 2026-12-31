import type { MapaDai, PrecisionPunto, PuntoMapa, ResultadoUbicar } from '@ciep/shared';
import { sql } from 'kysely';
import { auditar, type Actor } from '../../core/audit/auditoria';
import type { Db } from '../../core/db';
import type { Geocodificador } from '../../core/geo/geocodificador';
import { noEncontrado } from '../../core/http/errores';
import { daiParaMapa } from '../dai-directorio/dai-directorio.service';
import { institucionesParaMapa } from '../instituciones/instituciones.service';

/**
 * Mapa de DAI e instituciones (D-060). Las coordenadas de un DAI equivalen a su domicilio (RN-D15):
 * con `conDai` en falso no se leen, no se buscan y no se pueden marcar.
 */

/** Direcciones que se buscan por pedido: a una por segundo, la respuesta no se demora demasiado. */
const POR_TANDA = 5;

const direccionDe = (p: { direccion: string | null }) => p.direccion?.trim() ?? '';
const esPendiente = (p: PuntoMapa) => p.precision === null && direccionDe(p) !== '';

export async function leerMapa(db: Db, conDai: boolean): Promise<MapaDai> {
  const [instituciones, dai, ubicaciones] = await Promise.all([
    institucionesParaMapa(db),
    conDai ? daiParaMapa(db) : [],
    db.selectFrom('ubicacion_mapa').selectAll().execute(),
  ]);
  const guardadas = new Map(ubicaciones.map((u) => [u.institucion_id ?? u.profesional_id, u]));
  const ubicacion = (p: { id: string; direccion: string | null }) => {
    const u = guardadas.get(p.id);
    // Si el domicilio cambió, lo guardado ya no vale.
    if (!u || u.direccion !== direccionDe(p)) return { lat: null, lng: null, precision: null };
    return { lat: u.latitud, lng: u.longitud, precision: u.precision_punto as PrecisionPunto };
  };
  const puntos: PuntoMapa[] = [
    ...instituciones.map((i) => ({ tipo: 'institucion' as const, ...i, ...ubicacion(i) })),
    ...dai.map((d) => ({ tipo: 'dai' as const, ...d, ...ubicacion(d) })),
  ];
  return { puntos, pendientes: puntos.filter(esPendiente).length };
}

async function guardar(
  db: Db,
  p: PuntoMapa,
  valor: { lat: number | null; lng: number | null; precision: PrecisionPunto },
) {
  const datos = {
    direccion: direccionDe(p),
    latitud: valor.lat,
    longitud: valor.lng,
    precision_punto: valor.precision,
    actualizada_en: sql<Date>`now()`,
  };
  const columna = p.tipo === 'dai' ? 'profesional_id' : 'institucion_id';
  await db
    .insertInto('ubicacion_mapa')
    .values({ [columna]: p.id, ...datos })
    .onConflict((oc) => oc.column(columna).doUpdateSet(datos))
    .execute();
}

/** Busca una tanda de direcciones nuevas o cambiadas. Si el servicio falla, corta y no guarda esa. */
export async function ubicarPendientes(
  db: Db,
  geocodificador: Geocodificador,
  conDai: boolean,
  actor: Actor,
): Promise<ResultadoUbicar> {
  const tanda = (await leerMapa(db, conDai)).puntos.filter(esPendiente).slice(0, POR_TANDA);
  let disponible = true;
  let buscadas = 0;
  for (const p of tanda) {
    let punto;
    try {
      punto = await geocodificador.buscar(direccionDe(p));
    } catch {
      disponible = false;
      break;
    }
    await guardar(db, p, punto ?? { lat: null, lng: null, precision: 'SIN_RESULTADO' });
    buscadas++;
  }
  if (buscadas)
    await auditar(db, {
      accion: 'MAPA_DIRECCIONES_BUSCADAS',
      actor,
      recurso: 'dai_mapa',
      detalle: { cantidad: buscadas },
    });
  return { disponible, mapa: await leerMapa(db, conDai) };
}

/** Punto marcado a mano: vale hasta que cambie el domicilio. */
export async function marcarPunto(
  db: Db,
  tipo: PuntoMapa['tipo'],
  id: string,
  donde: { lat: number; lng: number },
  conDai: boolean,
  actor: Actor,
): Promise<MapaDai> {
  const punto = (await leerMapa(db, conDai)).puntos.find((p) => p.tipo === tipo && p.id === id);
  if (!punto) throw noEncontrado('No se encontró en el mapa');
  await db.transaction().execute(async (trx) => {
    await guardar(trx, punto, { ...donde, precision: 'MANUAL' });
    // Sin coordenadas en el detalle: equivalen al domicilio.
    await auditar(trx, {
      accion: 'MAPA_PUNTO_MARCADO',
      actor,
      recurso: 'dai_mapa',
      recursoId: id,
      detalle: { tipo },
    });
  });
  return leerMapa(db, conDai);
}
