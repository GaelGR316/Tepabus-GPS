/* =====================================================
   Tepabus – cálculos sobre el mapa
   Mide distancias a lo largo del recorrido de una ruta para saber
   cuánto le falta a un camión para llegar a una parada.
   No depende del mapa: se puede probar desde la consola.
   ===================================================== */
(function () {
  'use strict';

  const RADIO_TIERRA = 6371000;
  const RAD = Math.PI / 180;

  // Distancia en metros entre dos puntos [lat, lng].
  function distancia(a, b) {
    const dLat = (b[0] - a[0]) * RAD;
    const dLng = (b[1] - a[1]) * RAD;
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLng / 2) ** 2;
    return 2 * RADIO_TIERRA * Math.asin(Math.sqrt(h));
  }

  // Proyecta p sobre el segmento a-b. Devuelve qué tan avanzado (0 a 1)
  // y a cuántos metros quedó p del segmento.
  function proyectarEnSegmento(p, a, b) {
    const k = Math.cos(p[0] * RAD);
    const ax = a[1] * k, ay = a[0];
    const dx = b[1] * k - ax, dy = b[0] - ay;
    const largo2 = dx * dx + dy * dy;
    const t = largo2 ? Math.max(0, Math.min(1, ((p[1] * k - ax) * dx + (p[0] - ay) * dy) / largo2)) : 0;
    return { t, metros: distancia(p, [ay + dy * t, (ax + dx * t) / k]) };
  }

  // Prepara una ruta para los cálculos. Devuelve null si no tiene trazo.
  //   total     -> largo del recorrido en metros
  //   circular  -> true si termina donde empieza
  //   paradas[] -> cada parada con "d": metros desde el inicio del trazo
  function preparar(ruta) {
    const puntos = (ruta.trazo || []).filter(p => Array.isArray(p) && p.length >= 2);
    if (puntos.length < 2) return null;
    const acumulado = [0];
    for (let i = 1; i < puntos.length; i++) {
      acumulado.push(acumulado[i - 1] + distancia(puntos[i - 1], puntos[i]));
    }
    const total = acumulado[acumulado.length - 1];
    const circular = ruta.circular != null
      ? !!ruta.circular
      : distancia(puntos[0], puntos[puntos.length - 1]) < 60;
    const geo = { puntos, acumulado, total, circular, paradas: [] };

    // Las paradas están en orden: cada una se busca después de la anterior.
    // Así funciona aunque el camión pase dos veces por la misma calle.
    let desde = 0;
    (ruta.paradas || []).forEach(parada => {
      const p = [parada.lat, parada.lng];
      const r = buscarDespuesDe(geo, p, desde);
      geo.paradas.push({ nombre: parada.nombre, d: r.d, metrosAlTrazo: r.metros });
      desde = r.d;
    });
    return geo;
  }

  // Primera proyección cercana (< 40 m) después de "desde"; si no hay, la más cercana.
  function buscarDespuesDe(geo, p, desde) {
    let mejor = null;
    for (let i = 0; i < geo.puntos.length - 1; i++) {
      if (geo.acumulado[i + 1] < desde) continue;
      const r = proyectarEnSegmento(p, geo.puntos[i], geo.puntos[i + 1]);
      const d = geo.acumulado[i] + r.t * (geo.acumulado[i + 1] - geo.acumulado[i]);
      if (d < desde) continue;
      if (r.metros < 40) return { d, metros: r.metros };
      if (!mejor || r.metros < mejor.metros) mejor = { d, metros: r.metros };
    }
    return mejor || { d: desde, metros: Infinity };
  }

  // Ubica un punto (ej. el GPS de un camión) sobre el recorrido.
  // "pista" es la última posición conocida en metros: ayuda cuando el
  // recorrido pasa dos veces por la misma calle.
  function ubicar(geo, p, pista) {
    let mejor = null, mejorCerca = null;
    for (let i = 0; i < geo.puntos.length - 1; i++) {
      const r = proyectarEnSegmento(p, geo.puntos[i], geo.puntos[i + 1]);
      const d = geo.acumulado[i] + r.t * (geo.acumulado[i + 1] - geo.acumulado[i]);
      if (!mejor || r.metros < mejor.metros) mejor = { d, metros: r.metros };
      if (pista != null) {
        const adelante = avance(geo, pista, d);
        const cerca = adelante != null && (adelante < 3000 || adelante > geo.total - 150);
        if (cerca && r.metros < 60 && (!mejorCerca || r.metros < mejorCerca.metros)) {
          mejorCerca = { d, metros: r.metros };
        }
      }
    }
    return mejorCerca || mejor;
  }

  // Punto [lat, lng] que está a "d" metros del inicio del recorrido.
  function puntoEn(geo, d) {
    d = geo.circular ? ((d % geo.total) + geo.total) % geo.total : Math.max(0, Math.min(geo.total, d));
    let i = 1;
    while (i < geo.acumulado.length - 1 && geo.acumulado[i] < d) i++;
    const a = geo.puntos[i - 1], b = geo.puntos[i];
    const largo = geo.acumulado[i] - geo.acumulado[i - 1];
    const t = largo ? (d - geo.acumulado[i - 1]) / largo : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  // Metros que hay que recorrer para ir de "desde" a "hasta" siguiendo la ruta.
  // En rutas de ida (no circulares) devuelve null si "hasta" ya quedó atrás.
  // Si "hasta" quedó atrás por menos de 20 m se cuenta como 0 (está llegando).
  function avance(geo, desde, hasta) {
    const diferencia = hasta - desde;
    if (geo.circular) {
      const vuelta = ((diferencia % geo.total) + geo.total) % geo.total;
      return vuelta > geo.total - 20 ? 0 : vuelta;
    }
    if (diferencia >= 0) return diferencia;
    return diferencia > -20 ? 0 : null;
  }

  // Puntos del recorrido entre "desde" y "hasta" (en metros), para dibujar
  // por dónde va a pasar el camión. En un circuito puede dar la vuelta.
  function tramo(geo, desde, hasta) {
    const metros = avance(geo, desde, hasta);
    if (metros == null) return [];
    const puntos = [puntoEn(geo, desde)];
    const fin = desde + metros;
    // Si da la vuelta, los vértices después del inicio se cuentan con un "total" extra.
    for (let vuelta = 0; vuelta <= (geo.circular ? 1 : 0); vuelta++) {
      geo.acumulado.forEach((d, i) => {
        const dReal = d + vuelta * geo.total;
        if (dReal > desde && dReal < fin) puntos.push(geo.puntos[i]);
      });
    }
    puntos.push(puntoEn(geo, fin));
    return puntos;
  }

  window.TepaGeo = { distancia, preparar, ubicar, puntoEn, avance, tramo };
})();
