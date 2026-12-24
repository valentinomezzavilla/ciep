import type { ItemSincronizacion } from '@ciep/shared';

/**
 * Fase 2 · D4 · RNF-D02 y RNF-D03 (plan §6.4, D-058): lo que el DAI registra sin señal.
 *
 * - Se guarda **solo** el id de la jornada, las horas y "realizado": ni nombres, ni motivos, ni novedades.
 * - Va cifrado con AES-GCM en IndexedDB. La clave es de WebCrypto y **no exportable**: el código de la
 *   página la usa, pero nadie puede leerla ni copiarla. Se crea al entrar al portal y queda atada al usuario.
 * - Se borra al sincronizar, al salir de la sesión, al entrar otra persona y a las N horas (12 por defecto).
 */

const BASE = 'ciep-sin-conexion';
const META = 'meta';
const REGISTROS = 'registros';

interface Meta {
  id: 'clave';
  usuarioId: string;
  clave: CryptoKey;
}

/** Lo que queda en el disco: nada legible salvo cuándo vence. */
interface RegistroCifrado {
  ref: string;
  vence: number;
  iv: Uint8Array<ArrayBuffer>;
  datos: ArrayBuffer;
}

export type CambioSinConexion = Pick<ItemSincronizacion, 'llegadaEn' | 'salidaEn' | 'resultado'>;

interface Contenido extends ItemSincronizacion {
  ref: string;
  vence: number;
}

const disponible = () => typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolver, rechazar) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore(META, { keyPath: 'id' });
      pedido.result.createObjectStore(REGISTROS, { keyPath: 'ref' });
    };
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => rechazar(pedido.error);
  });
}

function operar<T>(
  db: IDBDatabase,
  almacen: string,
  modo: IDBTransactionMode,
  accion: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(almacen, modo);
    const pedido = accion(tx.objectStore(almacen));
    tx.oncomplete = () => resolver(pedido.result);
    tx.onerror = () => rechazar(tx.error);
    tx.onabort = () => rechazar(tx.error);
  });
}

/** Avisa a la pantalla que cambió lo guardado (contador, botones). */
const avisarCambio = () => window.dispatchEvent(new Event('ciep-cola-cambio'));

let usuarioActual: string | null = null;

/**
 * Prepara la cola para el usuario que entró. Si lo guardado era de otra persona (o no se puede leer),
 * se borra todo y se crea una clave nueva.
 */
export async function prepararCola(usuarioId: string): Promise<void> {
  if (!disponible()) return;
  const db = await abrir();
  try {
    const meta = await operar<Meta | undefined>(db, META, 'readonly', (s) => s.get('clave'));
    if (meta?.usuarioId === usuarioId && meta.clave) {
      usuarioActual = usuarioId;
      return;
    }
    await operar(db, REGISTROS, 'readwrite', (s) => s.clear());
    const clave = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    await operar(db, META, 'readwrite', (s) => s.put({ id: 'clave', usuarioId, clave } as Meta));
    usuarioActual = usuarioId;
  } finally {
    db.close();
  }
  avisarCambio();
}

async function claveDe(db: IDBDatabase): Promise<CryptoKey | null> {
  const meta = await operar<Meta | undefined>(db, META, 'readonly', (s) => s.get('clave'));
  if (!meta || meta.usuarioId !== usuarioActual) return null;
  return meta.clave;
}

const aad = () => new TextEncoder().encode(`ciep-sin-conexion:${usuarioActual}`);

async function leerTodo(db: IDBDatabase): Promise<Contenido[]> {
  const clave = await claveDe(db);
  if (!clave) return [];
  const registros = await operar<RegistroCifrado[]>(db, REGISTROS, 'readonly', (s) => s.getAll());
  const vigentes: Contenido[] = [];
  const descartar: string[] = [];
  for (const r of registros) {
    if (r.vence <= Date.now()) {
      descartar.push(r.ref);
      continue;
    }
    try {
      const plano = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: r.iv, additionalData: aad() },
        clave,
        r.datos,
      );
      vigentes.push(JSON.parse(new TextDecoder().decode(plano)) as Contenido);
    } catch {
      descartar.push(r.ref);
    }
  }
  for (const ref of descartar) await operar(db, REGISTROS, 'readwrite', (s) => s.delete(ref));
  return vigentes;
}

async function escribir(db: IDBDatabase, c: Contenido) {
  const clave = await claveDe(db);
  if (!clave) throw new Error('La cola sin conexión no está lista');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad() },
    clave,
    new TextEncoder().encode(JSON.stringify(c)),
  );
  const registro: RegistroCifrado = { ref: c.ref, vence: c.vence, iv, datos };
  await operar(db, REGISTROS, 'readwrite', (s) => s.put(registro));
}

/**
 * Suma un cambio de una jornada. Si ya había algo guardado de esa jornada se combina; el vencimiento
 * cuenta desde lo primero que se guardó.
 */
export async function guardarSinConexion(
  acompanamientoId: string,
  cambio: CambioSinConexion,
  horasVencimiento: number,
): Promise<void> {
  if (!disponible() || !usuarioActual) throw new Error('Este navegador no puede guardar sin señal');
  const db = await abrir();
  try {
    const previo = (await leerTodo(db)).find((c) => c.acompanamientoId === acompanamientoId);
    const ahora = new Date().toISOString();
    const nuevo: Contenido = {
      ref: previo?.ref ?? crypto.randomUUID(),
      vence: previo?.vence ?? Date.now() + horasVencimiento * 3_600_000,
      acompanamientoId,
      llegadaEn: previo?.llegadaEn ?? cambio.llegadaEn ?? null,
      salidaEn: previo?.salidaEn ?? cambio.salidaEn ?? null,
      resultado: previo?.resultado ?? cambio.resultado ?? null,
      horaDispositivo: ahora,
    };
    await escribir(db, nuevo);
  } finally {
    db.close();
  }
  avisarCambio();
}

/** Lo guardado y vigente, listo para enviar (sin `ref` ni `vence`). */
export async function pendientesSinConexion(): Promise<ItemSincronizacion[]> {
  if (!disponible() || !usuarioActual) return [];
  const db = await abrir();
  try {
    return (await leerTodo(db)).map(({ ref: _r, vence: _v, ...item }) => item);
  } finally {
    db.close();
  }
}

/** Quita de la cola las jornadas que el servidor ya respondió (aceptadas o rechazadas). */
export async function quitarSinConexion(acompanamientoIds: string[]): Promise<void> {
  if (!disponible() || !usuarioActual || !acompanamientoIds.length) return;
  const db = await abrir();
  try {
    const ids = new Set(acompanamientoIds);
    for (const c of await leerTodo(db))
      if (ids.has(c.acompanamientoId))
        await operar(db, REGISTROS, 'readwrite', (s) => s.delete(c.ref));
  } finally {
    db.close();
  }
  avisarCambio();
}

/** RNF-D03: al salir de la sesión no queda nada en el celular, ni la clave. */
export async function borrarSinConexion(): Promise<void> {
  usuarioActual = null;
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolver) => {
    const pedido = indexedDB.deleteDatabase(BASE);
    pedido.onsuccess = pedido.onerror = pedido.onblocked = () => resolver();
  });
  avisarCambio();
}
