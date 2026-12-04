/* =====================================================
   Tepabus – generador de trazos
   Calcula el recorrido por las calles entre las paradas de una ruta
   (usando el servidor público de OSRM) y lo imprime listo para
   pegarlo en js/datos.js.

   Uso (necesita Node 18 o más nuevo e internet):
     node herramientas/trazo.mjs --circular "Centro|20.8152,-102.7588" "CUAltos|20.8428,-102.7858"

   --circular  la ruta regresa a la primera parada (circuito).
   Cada parada va como "Nombre|lat,lng" (copia lat,lng de Google Maps).
   Las paradas se acomodan sobre la calle más cercana.
   ===================================================== */

const args = process.argv.slice(2);
const circular = args.includes('--circular');
const paradas = args.filter(a => !a.startsWith('--')).map(texto => {
  const [nombre, coords] = texto.split('|');
  const [lat, lng] = (coords || '').split(',').map(Number);
  if (!nombre || Number.isNaN(lat) || Number.isNaN(lng)) {
    console.error('Parada mal escrita: "' + texto + '". Usa "Nombre|lat,lng".');
    process.exit(1);
  }
  return { nombre: nombre.trim(), lat, lng };
});

if (paradas.length < 2) {
  console.error('Escribe al menos dos paradas. Ejemplo:\n  node herramientas/trazo.mjs "Centro|20.8152,-102.7588" "CUAltos|20.8428,-102.7858"');
  process.exit(1);
}

const puntos = circular ? [...paradas, paradas[0]] : paradas;
const url = 'https://router.project-osrm.org/route/v1/driving/' +
  puntos.map(p => p.lng + ',' + p.lat).join(';') +
  '?overview=full&geometries=geojson';

const respuesta = await fetch(url);
const datos = await respuesta.json();
if (datos.code !== 'Ok') {
  console.error('OSRM no pudo calcular la ruta:', datos.message || datos.code);
  process.exit(1);
}

// Distancia en metros entre dos puntos [lat, lng].
function distancia(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Distancia de p al segmento a-b (aproximación plana, suficiente para una ciudad).
function distanciaSegmento(p, a, b) {
  const k = Math.cos(p[0] * Math.PI / 180);
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0], px = p[1] * k, py = p[0];
  const dx = bx - ax, dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return distancia(p, [ay + dy * t, (ax + dx * t) / k]);
}

// Quita puntos que casi no cambian la forma (Douglas-Peucker).
function simplificar(lista, tolerancia) {
  if (lista.length < 3) return lista;
  let max = 0, indice = 0;
  for (let i = 1; i < lista.length - 1; i++) {
    const d = distanciaSegmento(lista[i], lista[0], lista[lista.length - 1]);
    if (d > max) { max = d; indice = i; }
  }
  if (max <= tolerancia) return [lista[0], lista[lista.length - 1]];
  return [...simplificar(lista.slice(0, indice + 1), tolerancia).slice(0, -1), ...simplificar(lista.slice(indice), tolerancia)];
}

const redondear = n => Math.round(n * 1e5) / 1e5;
const trazo = simplificar(datos.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]), 5)
  .map(([lat, lng]) => [redondear(lat), redondear(lng)]);
const sobreCalle = paradas.map((p, i) => {
  const [lng, lat] = datos.waypoints[i].location;
  return { nombre: p.nombre, lat: redondear(lat), lng: redondear(lng) };
});

console.log('// ' + (datos.routes[0].distance / 1000).toFixed(1) + ' km, ' + trazo.length + ' puntos');
console.log('paradas: [');
console.log(sobreCalle.map(p => "  { nombre: '" + p.nombre.replace(/'/g, "\\'") + "', lat: " + p.lat + ', lng: ' + p.lng + ' }').join(',\n'));
console.log('],');
console.log('trazo: [');
for (let i = 0; i < trazo.length; i += 4) {
  console.log('  ' + trazo.slice(i, i + 4).map(p => '[' + p[0] + ', ' + p[1] + ']').join(', ') + (i + 4 < trazo.length ? ',' : ''));
}
console.log(']');
