/* =====================================================
   Tepabus – service worker
   Permite instalar la página en el celular y abrirla sin internet
   (el mapa y los camiones sí necesitan conexión).
   Estrategia "primero la red": siempre intenta bajar la versión nueva
   y solo usa la copia guardada si no hay conexión.
   Solo funciona cuando la página se sirve por http(s), no con doble clic.
   ===================================================== */
const CACHE = 'tepabus-v4';
const ARCHIVOS = [
  './', './index.html', './css/estilos.css', './js/datos.js', './js/geo.js', './js/app.js',
  './vendor/leaflet/leaflet.css', './vendor/leaflet/leaflet.js',
  './assets/icono.svg', './manifest.webmanifest'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(claves.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Solo los archivos propios (incluye Leaflet en vendor/); las imágenes del mapa van directo a internet.
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(respuesta => {
        const copia = respuesta.clone();
        caches.open(CACHE).then(c => c.put(e.request, copia));
        return respuesta;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
