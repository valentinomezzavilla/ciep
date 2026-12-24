/*
 * Fase 2 · D4 · RNF-D02 y RNF-D03 (plan §6.4, D-058): service worker que guarda SOLO los archivos de la
 * aplicación (index.html, /assets, imágenes) para que la app abra sin señal. Nunca guarda respuestas de
 * la API (/api, /health): ningún dato de pacientes queda en la caché del celular.
 */
const CACHE = 'ciep-app-v1';
const esDeLaApi = (url) => url.pathname.startsWith('/api/') || url.pathname === '/health';
const esArchivo = (url) =>
  url.pathname.startsWith('/assets/') || /\.(png|svg|ico|woff2?|webmanifest)$/.test(url.pathname);

/**
 * La primera visita carga la app antes de que exista el service worker: al instalarse, se guardan
 * index.html, los archivos que nombra y las imágenes, para que abra sin señal aunque no se recargue.
 */
async function precargar() {
  const cache = await caches.open(CACHE);
  const respuesta = await fetch('/index.html', { cache: 'no-cache' });
  if (!respuesta.ok) return;
  const html = await respuesta.clone().text();
  await cache.put('/index.html', respuesta);
  const archivos = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  // Las fuentes las nombra la hoja de estilos.
  for (const css of archivos.filter((a) => a.endsWith('.css'))) {
    const texto = await (await fetch(css)).text();
    for (const m of texto.matchAll(/url\((\/assets\/[^)]+)\)/g)) archivos.push(m[1]);
  }
  await cache.addAll([...new Set(archivos), '/logo-ciep.png', '/marca-ciep.png']);
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    precargar()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

/** Con un index.html nuevo, se borran los archivos de versiones anteriores que ya no usa. */
async function limpiarViejos(html) {
  const cache = await caches.open(CACHE);
  for (const pedido of await cache.keys()) {
    const ruta = new URL(pedido.url).pathname;
    if (ruta.startsWith('/assets/') && !html.includes(ruta)) await cache.delete(pedido);
  }
}

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  if (pedido.method !== 'GET' || url.origin !== self.location.origin || esDeLaApi(url)) return;

  // Pantallas: primero la red (versión nueva); sin señal, la última copia de index.html.
  if (pedido.mode === 'navigate') {
    evento.respondWith(
      fetch(pedido)
        .then(async (respuesta) => {
          if (respuesta.ok) {
            const copia = respuesta.clone();
            const cache = await caches.open(CACHE);
            await cache.put('/index.html', copia.clone());
            evento.waitUntil(copia.text().then(limpiarViejos));
          }
          return respuesta;
        })
        .catch(
          async () => (await caches.match('/index.html', { ignoreVary: true })) ?? Response.error(),
        ),
    );
    return;
  }

  // Archivos con hash en el nombre: de la caché si están; si no, de la red y se guardan.
  if (esArchivo(url)) {
    evento.respondWith(
      // ignoreVary: la precarga no manda Origin ni Accept-Encoding como el navegador.
      caches.match(pedido, { ignoreVary: true }).then(
        (guardado) =>
          guardado ??
          fetch(pedido).then(async (respuesta) => {
            if (respuesta.ok) (await caches.open(CACHE)).put(pedido, respuesta.clone());
            return respuesta;
          }),
      ),
    );
  }
});
