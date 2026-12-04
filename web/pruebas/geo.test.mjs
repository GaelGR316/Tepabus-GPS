/* =====================================================
   Tepabus – pruebas de js/geo.js
   Correr con:  node --test   (desde la carpeta del proyecto)
   Comprueban que el tiempo de llegada se calcule bien en
   rutas de ida y en circuitos.
   ===================================================== */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Carga geo.js y datos.js como lo haría el navegador.
const contexto = { window: {} };
vm.createContext(contexto);
vm.runInContext(readFileSync(new URL('../js/geo.js', import.meta.url), 'utf8'), contexto);
vm.runInContext(readFileSync(new URL('../js/datos.js', import.meta.url), 'utf8') + ';this.RUTAS = RUTAS;', contexto);
const Geo = contexto.window.TepaGeo;

// Ruta de prueba: una línea recta hacia el norte de unos 2.2 km.
const recta = {
  paradas: [
    { nombre: 'A', lat: 20.80, lng: -102.76 },
    { nombre: 'B', lat: 20.81, lng: -102.76 },
    { nombre: 'C', lat: 20.82, lng: -102.76 }
  ],
  trazo: [[20.80, -102.76], [20.81, -102.76], [20.82, -102.76]]
};

test('mide distancias en metros', () => {
  const metros = Geo.distancia([20.80, -102.76], [20.81, -102.76]);
  assert.ok(Math.abs(metros - 1112) < 5, 'una centésima de grado de latitud son ~1112 m, salió ' + metros);
});

test('ubica las paradas a lo largo del recorrido', () => {
  const geo = Geo.preparar(recta);
  assert.equal(geo.circular, false);
  assert.equal(geo.paradas.map(p => p.nombre).join(','), 'A,B,C');
  assert.ok(geo.paradas[0].d < 1);
  assert.ok(Math.abs(geo.paradas[1].d - 1112) < 5);
  assert.ok(Math.abs(geo.total - 2224) < 10);
});

test('en una ruta de ida, una parada que ya pasó no tiene llegada', () => {
  const geo = Geo.preparar(recta);
  const camion = Geo.ubicar(geo, [20.815, -102.76]).d; // entre B y C
  assert.equal(Geo.avance(geo, camion, geo.paradas[1].d), null);
  assert.ok(Math.abs(Geo.avance(geo, camion, geo.paradas[2].d) - 556) < 5);
});

test('un camión a unos metros de la parada cuenta como "llegando"', () => {
  const geo = Geo.preparar(recta);
  assert.equal(Geo.avance(geo, geo.paradas[1].d + 10, geo.paradas[1].d), 0);
});

test('en un circuito, una parada que ya pasó se cuenta en la siguiente vuelta', () => {
  const circuito = { trazo: [[20.80, -102.76], [20.81, -102.76], [20.81, -102.75], [20.80, -102.76]] };
  const geo = Geo.preparar(circuito);
  assert.equal(geo.circular, true);
  const metros = Geo.avance(geo, 500, 100);
  assert.ok(Math.abs(metros - (geo.total - 400)) < 1);
});

test('puntoEn y ubicar son inversos', () => {
  const geo = Geo.preparar(recta);
  const punto = Geo.puntoEn(geo, 1500);
  assert.ok(Math.abs(Geo.ubicar(geo, punto).d - 1500) < 1);
});

test('el tramo por donde pasará el camión empieza en él y termina en la parada', () => {
  const geo = Geo.preparar(recta);
  const puntos = Geo.tramo(geo, 500, 2000);
  assert.ok(Geo.distancia(puntos[0], Geo.puntoEn(geo, 500)) < 1);
  assert.ok(Geo.distancia(puntos[puntos.length - 1], Geo.puntoEn(geo, 2000)) < 1);
  assert.equal(puntos.length, 3, 'debe incluir el vértice de en medio (parada B)');
  assert.equal(Geo.tramo(geo, 2000, 500).length, 0, 'en ruta de ida no se regresa');
});

test('en un circuito el tramo puede dar la vuelta por el inicio', () => {
  const circuito = { trazo: [[20.80, -102.76], [20.81, -102.76], [20.81, -102.75], [20.80, -102.76]] };
  const geo = Geo.preparar(circuito);
  const puntos = Geo.tramo(geo, geo.total - 100, 1200);
  let largo = 0;
  for (let i = 1; i < puntos.length; i++) largo += Geo.distancia(puntos[i - 1], puntos[i]);
  assert.ok(Math.abs(largo - 1300) < 2, 'debe medir 1300 m, midió ' + largo);
});

test('una ruta sin trazo no se puede preparar', () => {
  assert.equal(Geo.preparar({ paradas: [], trazo: [] }), null);
});

test('todas las paradas de datos.js quedan sobre su recorrido', () => {
  for (const ruta of contexto.RUTAS) {
    const geo = Geo.preparar(ruta);
    if (!geo) continue;
    let anterior = -1;
    for (const p of geo.paradas) {
      assert.ok(p.metrosAlTrazo < 60, ruta.id + ': la parada "' + p.nombre + '" está a ' + Math.round(p.metrosAlTrazo) + ' m del trazo');
      assert.ok(p.d >= anterior, ruta.id + ': la parada "' + p.nombre + '" está fuera de orden');
      anterior = p.d;
    }
  }
});
