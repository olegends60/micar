// Service Worker para "Venta de jabon micar"
// Hace que la app abra SIN internet, SIN datos móviles y RÁPIDO aunque haya poca señal.
//
// IMPORTANTE: este archivo debe estar en la misma carpeta que index.html y manifest.json.

// Cambia este número cada vez que subas una versión nueva de index.html para que los celulares la reciban.
const PREFIJO = 'pos-micar-';
const CACHE_NAME = PREFIJO + 'v9';

// Si el internet no contesta en este tiempo (poca señal), se abre la copia guardada en el celular.
const ESPERA_MAXIMA_MS = 3000;

// Obligatorios: si falta uno, no se activa el modo sin conexión.
const APP_SHELL = [
  './',
  'index.html',
  'manifest.json'
];

// Opcionales: se guardan si se pueden, pero si fallan NO tumban la instalación.
const OPCIONALES = [
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'favicon-32.png',
  'favicon-16.png',
  'icon-maskable-192.png',
  'icon-maskable-512.png',
  // Librería para generar los PDF (se guarda para poder descargar reportes sin internet)
  'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL).then(() =>
        Promise.all(OPCIONALES.map((url) =>
          cache.add(new Request(url, { mode: 'cors' })).catch(() => null)
        ))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(PREFIJO) && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function guardarEnCache(request, response) {
  if (response && response.status === 200) {
    const copia = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copia));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // LA PÁGINA PRINCIPAL:
  // - Con buen internet: abre la versión más nueva (así llegan solos los cambios).
  // - Con poca señal: si el internet no contesta en 3 segundos, abre la copia guardada.
  // - Sin internet ni datos: abre la copia guardada al instante.
  // En los dos últimos casos la versión nueva se sigue bajando por detrás para la próxima vez.
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      const copiaGuardada = await caches.match(event.request, { ignoreSearch: true })
        || await caches.match('index.html')
        || await caches.match('./');

      const desdeInternet = fetch(event.request).then((r) => guardarEnCache(event.request, r));
      event.waitUntil(desdeInternet.catch(() => null));

      if (!copiaGuardada) return desdeInternet; // primera visita: no hay de otra

      const tiempoAgotado = new Promise((resolve) => setTimeout(() => resolve(copiaGuardada), ESPERA_MAXIMA_MS));
      return Promise.race([
        desdeInternet.then((r) => (r && r.ok ? r : copiaGuardada)).catch(() => copiaGuardada),
        tiempoAgotado
      ]);
    })());
    return;
  }

  // LO DEMÁS (íconos, librería de PDF...): primero la copia guardada (al instante) y
  // por detrás se actualiza desde internet para la próxima vez.
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      const desdeInternet = fetch(event.request)
        .then((r) => guardarEnCache(event.request, r))
        .catch(() => cachedResponse || Response.error());
      if (cachedResponse) {
        event.waitUntil(desdeInternet.catch(() => null));
        return cachedResponse;
      }
      return desdeInternet;
    })
  );
});
