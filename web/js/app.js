/* =====================================================
   Tepabus – lógica de la página
   Secciones: utilidades, horarios, camiones y llegadas, tema,
   navegación, mapa, panel "¿Cuándo llega?", planificador de viaje,
   rutas, pasaje, quejas y arranque.
   ===================================================== */
(function () {
  'use strict';

  // Mueve los camiones de ejemplo por el mapa para que se vea "vivo".
  // Ponlo en false cuando conectes los datos GPS reales.
  const SIMULAR_MOVIMIENTO = true;
  // En la demo los camiones circulan a cualquier hora para poder probarla de noche.
  // Ponlo en false para que se detengan fuera de su horario, como pasaría de verdad.
  const SIMULAR_TODO_EL_DIA = true;

  // Si un camión no manda su posición en este tiempo se marca "sin señal"
  // y ya no se usa para calcular llegadas. Pasado OCULTAR_SEG se quita del mapa.
  // 60 s es el umbral del paquete de arquitectura B1 (posición desactualizada → se oculta la ETA).
  const SIN_SENAL_SEG = 60;
  const OCULTAR_SEG = 30 * 60;

  // Planificador de viaje: cuánto está dispuesta a caminar una persona.
  const CAMINATA_MAX_M = 700;
  const CAMINATA_M_POR_MIN = 75;
  const METROS_POR_MIN = VELOCIDAD_PROMEDIO_KMH * 1000 / 60;

  // ---------- Utilidades ----------
  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));
  const html = document.documentElement;

  // Evita que texto capturado por usuarios rompa el HTML.
  function escapar(texto) {
    return String(texto).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // localStorage puede fallar (modo privado, archivo local): nunca rompe la página.
  const almacen = {
    leer(clave) {
      try { return localStorage.getItem(clave); } catch (e) { return null; }
    },
    guardar(clave, valor) {
      try {
        if (valor == null || valor === '') localStorage.removeItem(clave);
        else localStorage.setItem(clave, valor);
      } catch (e) { /* sin almacenamiento */ }
    }
  };

  const ICONO_CAMION = '<svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 15h.01M16 15h.01M7 18v2M17 18v2"/></svg>';


  const OCUPACION = {
    baja:  { texto: 'Vacío',       clase: 'baja' },
    media: { texto: 'Medio lleno', clase: 'media' },
    alta:  { texto: 'Lleno',       clase: 'alta' }
  };
  // Si el GPS no manda ocupación (el chofer no la reporta) NO se supone "Vacío":
  // se muestra "sin dato" para no dar información falsa.
  const OCUPACION_SIN_DATO = { texto: 'Ocupación sin dato', clase: 'sin-dato', desconocida: true };

  function infoOcupacion(nivel) { return OCUPACION[nivel] || OCUPACION_SIN_DATO; }
  function textoOcupacion(camion) {
    const o = infoOcupacion(camion.ocupacion);
    return '<i class="punto ' + o.clase + '"></i>' + o.texto;
  }
  function buscarRuta(id) { return RUTAS.find(r => r.id === id); }
  function colorRuta(ruta) {
    const tipo = TIPOS_RUTA[ruta.tipo];
    return ruta.color || (tipo && tipo.color) || '#1b9e4b';
  }
  function etiquetaRuta(ruta) {
    return '<span class="etiqueta-ruta" style="background:' + colorRuta(ruta) + '">' + escapar(ruta.id) + '</span>';
  }
  function textoRetraso(minutos) {
    if (minutos == null) return '<span class="estado">Sin dato de horario</span>';
    if (minutos <= 0) return '<span class="estado ok">A tiempo</span>';
    return '<span class="estado tarde">Retrasado ' + minutos + ' min</span>';
  }
  function textoMinutos(minutos) {
    if (minutos < 1) return 'Llegando';
    const m = Math.round(minutos);
    if (m < 60) return m + ' min';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function textoMetros(metros) {
    return metros < 1000 ? Math.round(metros / 10) * 10 + ' m' : (metros / 1000).toFixed(1) + ' km';
  }

  let toastTimer;
  function avisar(mensaje) {
    const t = $('#toast');
    t.textContent = mensaje;
    t.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('visible'), 2600);
  }

  // ---------- Datos derivados ----------
  // Prepara cada ruta para medir distancias sobre su recorrido (ver geo.js).
  RUTAS.forEach(ruta => { ruta._geo = TepaGeo.preparar(ruta); });

  // Catálogo de paradas sin repetir: nombre -> { nombre, lat, lng, rutas[] }
  const PARADAS = new Map();
  RUTAS.forEach(ruta => (ruta.paradas || []).forEach(p => {
    if (!PARADAS.has(p.nombre)) PARADAS.set(p.nombre, { nombre: p.nombre, lat: p.lat, lng: p.lng, rutas: [] });
    const info = PARADAS.get(p.nombre);
    if (!info.rutas.includes(ruta)) info.rutas.push(ruta);
  }));
  const paradasOrdenadas = () => [...PARADAS.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  // ---------- Horarios ----------
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

  function aMinutos(hora) {
    const [h, m] = String(hora).split(':').map(Number);
    return h * 60 + (m || 0);
  }
  function aHora(minutos) {
    return String(Math.floor(minutos / 60) % 24).padStart(2, '0') + ':' + String(minutos % 60).padStart(2, '0');
  }
  function operaElDia(horario, dia) { return !horario.dias || horario.dias.includes(dia); }

  function textoDias(horario) {
    const d = (horario.dias || []).slice().sort().join(',');
    if (!horario.dias || d === '0,1,2,3,4,5,6') return 'Todos los días';
    if (d === '1,2,3,4,5,6') return 'Lunes a sábado';
    if (d === '1,2,3,4,5') return 'Lunes a viernes';
    return horario.dias.map(n => DIAS[n]).join(', ');
  }

  // ¿La ruta está funcionando ahora? Si no, dice cuándo vuelve.
  function estadoServicio(ruta, ahora = new Date()) {
    const h = ruta.horario;
    if (!h) return { enServicio: true, texto: 'Horario por definir' };
    const minuto = ahora.getHours() * 60 + ahora.getMinutes();
    const inicio = aMinutos(h.inicio), fin = aMinutos(h.fin);
    if (operaElDia(h, ahora.getDay()) && minuto >= inicio && minuto <= fin) {
      return { enServicio: true, texto: 'En servicio hasta las ' + h.fin };
    }
    for (let i = 0; i < 8; i++) {
      const dia = (ahora.getDay() + i) % 7;
      if (!operaElDia(h, dia) || (i === 0 && minuto >= inicio)) continue;
      const cuando = i === 0 ? 'hoy' : i === 1 ? 'mañana' : 'el ' + DIAS[dia];
      return { enServicio: false, texto: 'Fuera de servicio · inicia ' + cuando + ' a las ' + h.inicio };
    }
    return { enServicio: false, texto: 'Fuera de servicio' };
  }

  // Próximas horas de salida desde la primera parada.
  function proximasSalidas(ruta, cantidad, ahora = new Date()) {
    const h = ruta.horario;
    if (!h || !h.cadaMinutos || !operaElDia(h, ahora.getDay())) return [];
    const minuto = ahora.getHours() * 60 + ahora.getMinutes();
    const inicio = aMinutos(h.inicio), fin = aMinutos(h.fin);
    let t = minuto <= inicio ? inicio : inicio + Math.ceil((minuto - inicio) / h.cadaMinutos) * h.cadaMinutos;
    const lista = [];
    while (t <= fin && lista.length < cantidad) { lista.push(aHora(t)); t += h.cadaMinutos; }
    return lista;
  }

  // ---------- Camiones y llegadas ----------
  function edadSegundos(camion) { return (Date.now() - (camion.actualizado || 0)) / 1000; }

  // "vivo": manda señal · "sin-senal": se ve gris · "oculto": no se muestra
  function estadoCamion(camion) {
    const edad = edadSegundos(camion);
    if (edad < SIN_SENAL_SEG) return 'vivo';
    return edad < OCULTAR_SEG ? 'sin-senal' : 'oculto';
  }

  function textoEdad(camion) {
    const s = Math.max(0, Math.round(edadSegundos(camion)));
    if (s < 60) return s + ' s';
    if (s < 3600) return Math.round(s / 60) + ' min';
    return Math.round(s / 3600) + ' h';
  }

  // "Actualizado hace 8 s": el pasajero ve qué tan nuevo es el dato (paquete B1).
  function textoActualizado(camion) {
    return edadSegundos(camion) < 5 ? 'Actualizado ahora' : 'Actualizado hace ' + textoEdad(camion);
  }

  // En el panel la edad se escribe aparte (actualizarEdades) para no redibujar
  // el panel cada segundo, lo que haría que se pierdan toques y el foco.
  function spanEdad(camion) {
    return '<span class="edad" data-edad="' + escapar(camion.unidad) + '"></span>';
  }
  function actualizarEdades() {
    $$('#panel-contenido [data-edad]').forEach(el => {
      const camion = CAMIONES.find(c => c.unidad === el.dataset.edad);
      if (camion) el.textContent = textoActualizado(camion);
    });
  }

  // En la demo los camiones circulan aunque la ruta esté fuera de horario
  // (SIMULAR_TODO_EL_DIA). Se avisa para que no parezca un error.
  function simuladoFueraDeHorario(ruta) {
    return SIMULAR_MOVIMIENTO && SIMULAR_TODO_EL_DIA && !!ruta && !estadoServicio(ruta).enServicio;
  }

  // Retraso del camión, o el aviso de simulación fuera de horario.
  function textoEstado(camion) {
    if (simuladoFueraDeHorario(buscarRuta(camion.ruta))) return '<span class="estado">Simulado fuera de horario</span>';
    return textoRetraso(camion.retraso);
  }

  // Calcula en qué punto del recorrido va el camión (metros desde el inicio).
  function ubicarEnRuta(camion) {
    const ruta = buscarRuta(camion.ruta);
    if (!ruta || !ruta._geo || camion.lat == null) { camion._d = null; return; }
    camion._d = TepaGeo.ubicar(ruta._geo, [camion.lat, camion.lng], camion._d).d;
  }

  // Siguiente parada del camión y cuánto le falta.
  function proximaParada(camion) {
    const ruta = buscarRuta(camion.ruta);
    const geo = ruta && ruta._geo;
    if (!geo || camion._d == null) {
      // Sin trazo: usa lo que mande el GPS, si lo manda.
      return camion.proximaParada ? { nombre: camion.proximaParada, minutos: camion.minutos } : null;
    }
    let mejor = null;
    geo.paradas.forEach(p => {
      const metros = TepaGeo.avance(geo, camion._d, p.d);
      if (metros == null || metros < 30) return;
      if (!mejor || metros < mejor.metros) mejor = { nombre: p.nombre, metros, minutos: metros / METROS_POR_MIN };
    });
    return mejor;
  }

  // Camiones de una ruta que van hacia una parada, del más cercano al más lejano.
  function proximosEnRuta(ruta, nombreParada) {
    const geo = ruta._geo;
    const parada = geo && geo.paradas.find(p => p.nombre === nombreParada);
    const lista = [];
    CAMIONES.filter(c => c.ruta === ruta.id && estadoCamion(c) === 'vivo').forEach(camion => {
      if (parada && camion._d != null) {
        const metros = TepaGeo.avance(geo, camion._d, parada.d);
        if (metros != null) lista.push({ camion, metros, minutos: metros / METROS_POR_MIN });
      } else if (camion.proximaParada === nombreParada && camion.minutos != null) {
        lista.push({ camion, metros: null, minutos: camion.minutos });
      }
    });
    return lista.sort((a, b) => a.minutos - b.minutos);
  }

  // Todas las llegadas a una parada, agrupadas por ruta (respeta el filtro del mapa).
  function llegadasA(nombreParada) {
    const parada = PARADAS.get(nombreParada);
    if (!parada) return [];
    return parada.rutas
      .filter(r => filtroRuta === 'todas' || r.id === filtroRuta)
      .map(ruta => ({ ruta, proximos: proximosEnRuta(ruta, nombreParada), servicio: estadoServicio(ruta) }))
      .sort((a, b) => (a.proximos.length ? a.proximos[0].minutos : Infinity) - (b.proximos.length ? b.proximos[0].minutos : Infinity));
  }

  // ---------- Tema claro / oscuro ----------
  const btnTema = $('#btn-tema');

  function aplicarTema(tema) {
    html.setAttribute('data-tema', tema);
    btnTema.setAttribute('aria-label', tema === 'oscuro' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = tema === 'oscuro' ? '#1a211c' : '#1b9e4b';
    cambiarMosaico(tema);
  }

  btnTema.addEventListener('click', () => {
    const nuevo = html.getAttribute('data-tema') === 'oscuro' ? 'claro' : 'oscuro';
    aplicarTema(nuevo);
    almacen.guardar('tepabus-tema', nuevo);
  });

  // ---------- Navegación entre secciones ----------
  const VISTAS = ['mapa', 'rutas', 'pasaje', 'quejas'];

  function mostrarVista(nombre) {
    if (!VISTAS.includes(nombre)) nombre = 'mapa';
    VISTAS.forEach(v => $('#' + v).classList.toggle('activa', v === nombre));
    $$('a[data-vista]').forEach(a => {
      if (a.dataset.vista === nombre) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (nombre === 'mapa' && mapa) setTimeout(() => mapa.invalidateSize(), 50);
    if (nombre === 'rutas') dibujarListaRutas();
  }

  function vistaDesdeHash() { return (location.hash || '#mapa').slice(1); }
  window.addEventListener('hashchange', () => mostrarVista(vistaDesdeHash()));

  function irA(vista) {
    if (vistaDesdeHash() === vista) mostrarVista(vista);
    else location.hash = '#' + vista;
  }

  // ---------- Mapa ----------
  let mapa = null;
  let mosaico = null;
  let filtroRuta = 'todas';
  const capas = { camiones: L.layerGroup(), paradas: L.layerGroup(), trazos: L.layerGroup() };
  const capaResaltado = L.layerGroup();
  const capaCaminata = L.layerGroup();   // línea punteada de tu punto a la parada
  const capaTramo = L.layerGroup();      // por dónde va a pasar el camión que sigues
  const marcadoresCamion = {}; // unidad -> marcador en el mapa

  // ---------- Mapa base (las imágenes del mapa) ----------
  // Proveedores gratuitos y sin llave, en orden de preferencia.
  // Si el primero falla, la página pasa sola al siguiente.
  // Nota: OpenStreetMap "normal" (tile.openstreetmap.org) bloquea las páginas
  // abiertas con doble clic desde el archivo, por eso no está en la lista.
  const PROVEEDORES = [
    {
      nombre: 'Esri',
      atribucion: 'Mapa &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>',
      claro:  { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 19 },
      oscuro: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 16 }
    },
    {
      nombre: 'OpenStreetMap France',
      atribucion: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> France',
      claro:  { url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', maxNativeZoom: 19 },
      // Mismo mapa con un filtro de color para el modo oscuro (ver estilos.css)
      oscuro: { url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', maxNativeZoom: 19, filtro: true }
    }
  ];
  let proveedorActual = 0;
  let mosaicoUrl = null;
  let erroresMosaico = 0;
  // Deja espacio para que los globos no queden tapados por los controles.
  const POPUP_OPCIONES = { autoPanPaddingTopLeft: [12, 120], autoPanPaddingBottomRight: [60, 70] };

  function crearMapa() {
    mapa = L.map('mapa-leaflet', {
      center: CENTRO_TEPA,
      zoom: 14,
      minZoom: 12,
      maxZoom: 18,
      zoomControl: false,
      attributionControl: false
    });
    // Limita el mapa a la zona de Tepatitlán para que nadie "se pierda".
    mapa.setMaxBounds([[20.72, -102.88], [20.91, -102.64]]);
    mapa.options.maxBoundsViscosity = 1.0;

    L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(mapa);
    crearLeyenda().addTo(mapa);
    L.control.zoom({ position: 'bottomright' }).addTo(mapa);

    Object.values(capas).forEach(capa => capa.addTo(mapa));
    capaResaltado.addTo(mapa);
    capaCaminata.addTo(mapa);
    capaTramo.addTo(mapa);
    mapa.on('click', e => {
      if (!eligiendoEnMapa) return;
      modoElegir(false);
      fijarMiPunto([e.latlng.lat, e.latlng.lng]);
    });
    cambiarMosaico(html.getAttribute('data-tema'));
    dibujarRutas();
    sincronizarCamiones();
  }

  function cambiarMosaico(tema) {
    if (!mapa) return;
    const proveedor = PROVEEDORES[proveedorActual];
    const config = proveedor[tema] || proveedor.claro;
    if (mosaico && mosaicoUrl === config.url) return;
    if (mosaico) mapa.removeLayer(mosaico);
    mosaico = L.tileLayer(config.url, {
      maxZoom: 18,
      maxNativeZoom: config.maxNativeZoom || 18,
      subdomains: 'abc',
      attribution: proveedor.atribucion
    }).addTo(mapa);
    mosaicoUrl = config.url;
    erroresMosaico = 0;
    // Si varias imágenes no cargan, se cambia al siguiente proveedor.
    mosaico.on('tileerror', () => {
      erroresMosaico++;
      if (erroresMosaico >= 4 && proveedorActual < PROVEEDORES.length - 1) {
        proveedorActual++;
        mosaicoUrl = null;
        cambiarMosaico(html.getAttribute('data-tema'));
      }
    });
    $('#mapa-leaflet').classList.toggle('filtro-oscuro', !!config.filtro);
  }

  function crearLeyenda() {
    const control = L.control({ position: 'bottomleft' });
    control.onAdd = function () {
      const div = L.DomUtil.create('div', 'leyenda');
      // La ocupación solo aparece en la leyenda si algún camión la manda (en v1 no: DEC-06).
      const conOcupacion = CAMIONES.some(c => OCUPACION[c.ocupacion]);
      div.innerHTML = (conOcupacion
        ? Object.values(OCUPACION).map(o => '<span><i class="punto ' + o.clase + '"></i>' + o.texto + '</span>').join('') +
          '<span><i class="punto sin-dato"></i>Sin dato</span>'
        : '<span><i class="punto sin-dato"></i>Con señal (≤ 60 s)</span>') +
        '<span><i class="punto sin-senal"></i>Sin señal</span>';
      return div;
    };
    return control;
  }

  // Pide la ubicación del dispositivo. Devuelve una promesa con [lat, lng].
  function obtenerUbicacion() {
    return new Promise((resolver, rechazar) => {
      if (!navigator.geolocation) { rechazar(new Error('Tu dispositivo no permite ver tu ubicación')); return; }
      navigator.geolocation.getCurrentPosition(
        pos => resolver([pos.coords.latitude, pos.coords.longitude]),
        () => rechazar(new Error('No pudimos obtener tu ubicación. Revisa el permiso de ubicación.')),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    });
  }

  // ---------- Tu punto: dónde vas a tomar el camión ----------
  // Se fija con "Mi ubicación" (GPS) o tocando el mapa con "Marcar en el mapa".
  // El alfiler se puede arrastrar para ajustarlo.
  let miPunto = null;          // [lat, lng]
  let marcadorPunto = null;
  let eligiendoEnMapa = false;

  function iconoPunto() {
    return L.divIcon({ className: 'pin-wrap', html: '<div class="pin-usuario"><span>Tú</span></div>', iconSize: [36, 44], iconAnchor: [18, 44] });
  }

  function fijarMiPunto(punto, opciones = {}) {
    miPunto = punto;
    if (!marcadorPunto) {
      marcadorPunto = L.marker(punto, { icon: iconoPunto(), draggable: true, zIndexOffset: 2000, title: 'Tu punto (arrástralo para moverlo)' })
        .addTo(mapa);
      marcadorPunto.on('dragend', () => {
        const p = marcadorPunto.getLatLng();
        fijarMiPunto([p.lat, p.lng], { encuadrar: false });
      });
    } else {
      marcadorPunto.setLatLng(punto);
    }
    const cercana = paradaMasCercana(punto);
    if (!cercana) { avisar('No hay paradas registradas'); return; }
    elegirParada(cercana.parada.nombre);
    if (opciones.encuadrar !== false) {
      mapa.fitBounds([punto, [cercana.parada.lat, cercana.parada.lng]], { paddingTopLeft: [margenPanel(), 90], paddingBottomRight: [70, 70], maxZoom: 17 });
    }
  }

  function quitarMiPunto() {
    miPunto = null;
    if (marcadorPunto) { mapa.removeLayer(marcadorPunto); marcadorPunto = null; }
    capaCaminata.clearLayers();
    dibujarInfoPunto();
    dibujarLlegadas();
  }

  // Línea punteada de tu punto a la parada elegida, y el texto con la caminata.
  function dibujarInfoPunto() {
    capaCaminata.clearLayers();
    const info = $('#info-punto');
    const parada = PARADAS.get(paradaElegida);
    if (!miPunto) { info.hidden = true; info.innerHTML = ''; return; }
    let texto = '';
    if (parada) {
      const metros = TepaGeo.distancia(miPunto, [parada.lat, parada.lng]);
      L.polyline([miPunto, [parada.lat, parada.lng]], { color: '#1f78d1', weight: 4, dashArray: '2 9', lineCap: 'round', interactive: false })
        .addTo(capaCaminata);
      texto += '<p>Caminas <strong>' + textoMetros(metros) + '</strong> (unos ' + Math.max(1, Math.round(metros / CAMINATA_M_POR_MIN)) + ' min) a esta parada.</p>';
    }
    const cerca = paradasCerca(miPunto)
      .filter(x => filtroRuta === 'todas' || x.parada.rutas.some(r => r.id === filtroRuta))
      .sort((a, b) => a.metros - b.metros)
      .slice(0, 4);
    if (cerca.length) {
      texto += '<p class="cerca-titulo">Paradas cerca de tu punto:</p><div class="cerca">' +
        cerca.map(x => '<button type="button" class="chip-parada' + (x.parada.nombre === paradaElegida ? ' activa' : '') +
          '" data-elegir-parada="' + escapar(x.parada.nombre) + '">' + escapar(x.parada.nombre) +
          ' <small>' + textoMetros(x.metros) + ' · ' + x.parada.rutas.map(r => escapar(r.id)).join(', ') + '</small></button>').join('') +
        '</div>';
    } else if (!parada) {
      texto += '<p class="estado tarde">No hay paradas a menos de ' + CAMINATA_MAX_M + ' m de tu punto.</p>';
    }
    texto += '<button type="button" class="enlace enlace-chico" data-quitar-punto>Quitar mi punto</button>';
    info.innerHTML = texto;
    info.hidden = false;
  }

  function minutosCaminando() {
    const parada = PARADAS.get(paradaElegida);
    if (!miPunto || !parada) return null;
    return TepaGeo.distancia(miPunto, [parada.lat, parada.lng]) / CAMINATA_M_POR_MIN;
  }

  function modoElegir(activar) {
    eligiendoEnMapa = activar;
    $('#mapa-leaflet').classList.toggle('eligiendo', activar);
    $('#btn-en-mapa').setAttribute('aria-pressed', String(activar));
    $('#aviso-elegir').hidden = !activar;
  }

  function paradaMasCercana(punto) {
    let mejor = null;
    PARADAS.forEach(parada => {
      if (filtroRuta !== 'todas' && !parada.rutas.some(r => r.id === filtroRuta)) return;
      const metros = TepaGeo.distancia(punto, [parada.lat, parada.lng]);
      if (!mejor || metros < mejor.metros) mejor = { parada, metros };
    });
    return mejor;
  }

  // Ubica al usuario con el GPS del celular y elige la parada más cercana.
  function usarParadaCercana() {
    modoElegir(false);
    avisar('Buscando tu ubicación…');
    obtenerUbicacion().then(punto => {
      fijarMiPunto(punto);
      if (paradaElegida) avisar('Parada más cercana: ' + paradaElegida);
    }).catch(err => avisar(err.message));
  }

  // En PC el panel de llegadas flota sobre la izquierda del mapa.
  // Estas funciones evitan que tape lo que se quiere mostrar.
  function anchoPanelFlotante() {
    const panel = $('#panel-llegadas');
    const flotante = window.matchMedia('(min-width: 768px)').matches && !panel.classList.contains('plegado');
    return flotante ? panel.offsetWidth + 12 : 0;
  }
  function margenPanel() { return anchoPanelFlotante() + 60; }

  function centrarEn(punto, zoom) {
    const z = zoom == null ? mapa.getZoom() : zoom;
    const corrido = mapa.project(punto, z).subtract([anchoPanelFlotante() / 2, 0]);
    mapa.setView(mapa.unproject(corrido, z), z);
  }

  function rutasVisibles() {
    return filtroRuta === 'todas' ? RUTAS : RUTAS.filter(r => r.id === filtroRuta);
  }

  function popupParada(parada) {
    return '<strong>' + escapar(parada.nombre) + '</strong>' +
      '<p class="popup-rutas">' + parada.rutas.map(etiquetaRuta).join(' ') + '</p>' +
      '<button class="btn btn-secundario btn-popup" type="button" data-ver-parada="' + escapar(parada.nombre) + '">¿Cuándo llega?</button>';
  }

  function dibujarRutas() {
    capas.paradas.clearLayers();
    capas.trazos.clearLayers();
    const visibles = rutasVisibles();
    visibles.forEach(ruta => {
      if (ruta.trazo && ruta.trazo.length > 1) {
        L.polyline(ruta.trazo, { color: colorRuta(ruta), weight: 5, opacity: .75, className: 'trazo-ruta' }).addTo(capas.trazos);
      }
    });
    // Cada parada se dibuja una sola vez, aunque la usen varias rutas.
    PARADAS.forEach(parada => {
      const rutas = parada.rutas.filter(r => visibles.includes(r));
      if (!rutas.length) return;
      // Si la usan varias rutas se pinta del color del texto (ver .parada-compartida en estilos.css).
      const compartida = rutas.length > 1;
      L.circleMarker([parada.lat, parada.lng], {
        radius: compartida ? 8 : 7, color: compartida ? '#1b221e' : colorRuta(rutas[0]), weight: 3,
        fillColor: '#fff', fillOpacity: 1, className: compartida ? 'parada-compartida' : ''
      })
        .bindPopup(popupParada(parada), POPUP_OPCIONES)
        .bindTooltip(escapar(parada.nombre), { direction: 'top', offset: [0, -8] })
        .addTo(capas.paradas);
    });
  }

  function enfocarRuta() {
    if (filtroRuta === 'todas') { mapa.setView(CENTRO_TEPA, 14); return; }
    const ruta = buscarRuta(filtroRuta);
    if (!ruta) return;
    const puntos = (ruta.trazo && ruta.trazo.length ? ruta.trazo : (ruta.paradas || []).map(p => [p.lat, p.lng]));
    if (puntos.length) mapa.fitBounds(puntos, { paddingTopLeft: [margenPanel(), 80], paddingBottomRight: [60, 60] });
  }

  function iconoCamion(camion) {
    const o = infoOcupacion(camion.ocupacion);
    const sinSenal = estadoCamion(camion) !== 'vivo' ? ' sin-senal' : '';
    return L.divIcon({
      className: 'marcador-wrap',
      html: '<div class="marcador-camion ' + o.clase + sinSenal + '">' + ICONO_CAMION + '<span>' + escapar(camion.ruta) + '</span></div>',
      iconSize: [0, 0]
    });
  }

  function popupCamion(camion) {
    const ruta = buscarRuta(camion.ruta);
    let texto = '<strong>Ruta ' + escapar(camion.ruta) + '</strong> · Unidad ' + escapar(camion.unidad) +
      (ruta ? '<p class="popup-sub">' + escapar(ruta.nombre) + '</p>' : '') +
      (infoOcupacion(camion.ocupacion).desconocida ? '' : '<p>' + textoOcupacion(camion) + '</p>');
    if (estadoCamion(camion) === 'vivo') {
      const prox = proximaParada(camion);
      texto += '<p>Próxima parada: <strong>' + (prox ? escapar(prox.nombre) : 'Sin dato') + '</strong></p>' +
        '<p>Llega en: <strong>' + (prox && prox.minutos != null ? textoMinutos(prox.minutos) : 'Sin dato') + '</strong></p>' +
        '<p>' + textoEstado(camion) + '</p>' +
        '<button class="btn btn-secundario btn-popup" type="button" data-ver-camion="' + escapar(camion.unidad) + '">Ver por dónde va</button>';
    } else {
      texto += '<p><span class="estado tarde">Sin señal</span>: esta es su última posición conocida.</p>';
    }
    return texto + '<p class="popup-nota">' + textoActualizado(camion) + '</p>';
  }

  // Pone en el mapa los camiones visibles, mueve los que cambiaron y quita los que ya no.
  function sincronizarCamiones() {
    CAMIONES.forEach(camion => {
      const estado = estadoCamion(camion);
      const visible = camion.lat != null && estado !== 'oculto' &&
        (filtroRuta === 'todas' || camion.ruta === filtroRuta);
      let marcador = marcadoresCamion[camion.unidad];
      if (!visible) {
        if (marcador) { capas.camiones.removeLayer(marcador); delete marcadoresCamion[camion.unidad]; }
        return;
      }
      const clave = camion.ruta + '|' + camion.ocupacion + '|' + estado;
      if (!marcador) {
        marcador = L.marker([camion.lat, camion.lng], { icon: iconoCamion(camion), zIndexOffset: 1000, title: 'Unidad ' + camion.unidad })
          .bindPopup(() => popupCamion(camion), POPUP_OPCIONES);
        marcador._clave = clave;
        marcador.addTo(capas.camiones);
        marcadoresCamion[camion.unidad] = marcador;
        return;
      }
      marcador.setLatLng([camion.lat, camion.lng]);
      if (marcador._clave !== clave) { marcador.setIcon(iconoCamion(camion)); marcador._clave = clave; }
      if (marcador.isPopupOpen()) marcador.getPopup().update();
    });
  }

  // Llama a esta función cada vez que llegue un dato nuevo del GPS.
  // Ejemplo: Tepabus.actualizarCamion('101', { lat: 20.82, lng: -102.76, ocupacion: 'media' })
  // Si la unidad no existe y mandas "ruta", se agrega sola.
  function actualizarCamion(unidad, datos) {
    unidad = String(unidad);
    let camion = CAMIONES.find(c => c.unidad === unidad);
    if (!camion) {
      if (!datos.ruta) return;
      camion = { unidad };
      CAMIONES.push(camion);
    }
    if (datos.ruta && datos.ruta !== camion.ruta) camion._d = null;
    Object.assign(camion, datos);
    camion.actualizado = datos.actualizado || Date.now();
    if (datos.lat != null) ubicarEnRuta(camion);
    sincronizarCamiones();
  }

  // Controles del mapa: selector de ruta y chips de capas.
  $('#filtro-ruta').addEventListener('change', e => {
    filtroRuta = e.target.value;
    dibujarRutas();
    sincronizarCamiones();
    enfocarRuta();
    dibujarInfoPunto();
    dibujarLlegadas();
  });

  $$('.chip[data-capa]').forEach(chip => {
    chip.addEventListener('click', () => {
      const capa = capas[chip.dataset.capa];
      const activo = chip.classList.toggle('activo');
      chip.setAttribute('aria-pressed', String(activo));
      if (activo) capa.addTo(mapa); else mapa.removeLayer(capa);
    });
  });

  // ---------- Panel "¿Cuándo llega mi camión?" ----------
  let paradaElegida = '';
  let paradaFavorita = almacen.leer('tepabus-parada') || '';
  if (!PARADAS.has(paradaFavorita)) paradaFavorita = '';
  let ultimoPanel = '';

  let camionSeguido = null;   // unidad que se está siguiendo en el panel

  function elegirParada(nombre, opciones = {}) {
    paradaElegida = PARADAS.has(nombre) ? nombre : '';
    $('#sel-parada').value = paradaElegida;
    capaResaltado.clearLayers();
    const parada = PARADAS.get(paradaElegida);
    if (parada) {
      L.circleMarker([parada.lat, parada.lng], { radius: 15, color: '#1b9e4b', weight: 3, fill: false, interactive: false, className: 'parada-resaltada' })
        .addTo(capaResaltado);
      if (opciones.centrar && mapa) centrarEn([parada.lat, parada.lng], Math.max(mapa.getZoom(), 15));
      plegarPanel(false);
    }
    dejarDeSeguir();
    dibujarInfoPunto();
  }

  // Hora del reloj dentro de "minutos" minutos, ej. "14:32".
  function horaDentroDe(minutos) {
    const d = new Date(Date.now() + minutos * 60000);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function dibujarLlegadas() {
    const favorita = paradaElegida && paradaElegida === paradaFavorita;
    const btnFav = $('#btn-favorita');
    btnFav.setAttribute('aria-pressed', String(!!favorita));
    btnFav.setAttribute('aria-label', favorita ? 'Quitar de mi parada' : 'Guardar como mi parada');
    btnFav.disabled = !paradaElegida;

    let contenido, resumen = '';
    const seguido = camionSeguido && CAMIONES.find(c => c.unidad === camionSeguido);
    if (seguido) {
      contenido = detalleCamion(seguido);
      resumen = 'Siguiendo la unidad ' + seguido.unidad;
      actualizarTramo(false);
    } else if (!paradaElegida) {
      contenido = '<p class="llegada-vacia">¿Dónde vas a tomar el camión? Elige la parada en la lista, ' +
        'toca una en el mapa, márcala con <strong>Marcar en el mapa</strong> o usa <strong>Mi ubicación</strong>.</p>';
    } else {
      const filas = llegadasA(paradaElegida);
      if (!filas.length) {
        contenido = '<p class="llegada-vacia">La ruta elegida en el mapa no pasa por esta parada. Elige "Todas las rutas".</p>';
        resumen = 'Sin rutas';
      } else {
        contenido = '<ul class="llegadas">' + filas.map(filaLlegada).join('') + '</ul>' +
          (filas.some(f => f.proximos.length) ? '<p class="pista">Toca un camión para ver por dónde viene.</p>' : '');
        const primera = filas.find(f => f.proximos.length);
        resumen = primera ? primera.ruta.id + ' en ' + textoMinutos(primera.proximos[0].minutos) : 'Sin información ahora';
      }
      resumen = paradaElegida + ' · ' + resumen;
    }
    // Solo toca el HTML si algo cambió (evita parpadeos y no pierde el foco).
    if (contenido !== ultimoPanel) {
      $('#panel-contenido').innerHTML = contenido;
      ultimoPanel = contenido;
    }
    actualizarEdades();
    $('#panel-resumen').textContent = resumen;
  }

  // Cuándo salir para alcanzar el camión, si sabemos dónde estás.
  function textoSalida(minutosCamion) {
    const camina = minutosCaminando();
    if (camina == null) return '';
    const margen = minutosCamion - camina;
    // HAL-04: sin rojo ni callejón sin salida; se sugiere el siguiente camión.
    if (margen < 0) return ' · <span class="estado">Ya no lo alcanzas: toma el siguiente</span>';
    if (margen < 1) return ' · <span class="estado ya">¡Sal de casa ya!</span>';
    // HAL-02: "Sal de casa en…" deja claro que es tu tiempo, no el del camión.
    return ' · <strong class="salida">Sal de casa en ' + Math.floor(margen) + ' min</strong>';
  }

  function filaLlegada(fila) {
    const etiqueta = etiquetaRuta(fila.ruta);
    if (!fila.proximos.length) {
      const h = fila.ruta.horario;
      const detalle = !fila.servicio.enServicio
        ? escapar(fila.servicio.texto)
        : 'Sin camiones con GPS en este momento' + (h && h.cadaMinutos ? ' · suele pasar cada ' + h.cadaMinutos + ' min' : '');
      return '<li class="llegada llegada-sin-dato">' + etiqueta + '<span class="llegada-info"><span>' + detalle + '</span></span></li>';
    }
    return fila.proximos.slice(0, 2).map(p => {
      const tiempo = p.minutos < 1
        ? '<strong>Llegando</strong>'
        : '<strong>' + Math.round(p.minutos) + '</strong><small>min</small>';
      // La ocupación solo se muestra si el camión la manda.
      const estado = (infoOcupacion(p.camion.ocupacion).desconocida ? '' : textoOcupacion(p.camion) + ' · ') + textoEstado(p.camion);
      return '<li><button class="llegada" type="button" data-ver-camion="' + escapar(p.camion.unidad) + '">' + etiqueta +
        '<span class="llegada-info"><strong>Unidad ' + escapar(p.camion.unidad) + '</strong>' +
        '<span>' + estado + '</span>' +
        '<span>Pasa a las ' + horaDentroDe(p.minutos) + textoSalida(p.minutos) + '</span>' +
        spanEdad(p.camion) + '</span>' +
        '<span class="llegada-tiempo">' + tiempo + '</span></button></li>';
    }).join('');
  }

  // ---------- Seguir un camión: por dónde va a pasar y a qué hora ----------
  // Hasta dónde se dibuja el recorrido: tu parada si la ruta pasa por ahí;
  // si no, hasta el final de la ruta (o una vuelta completa si es circuito).
  function metaDelCamion(camion) {
    const ruta = buscarRuta(camion.ruta);
    const geo = ruta && ruta._geo;
    if (!geo || camion._d == null) return null;
    const destino = paradaElegida && geo.paradas.find(p => p.nombre === paradaElegida);
    if (destino) {
      const metros = TepaGeo.avance(geo, camion._d, destino.d);
      return { geo, destino, metros, yaPaso: metros == null };
    }
    return { geo, destino: null, metros: geo.circular ? geo.total - 1 : geo.total - camion._d, yaPaso: false };
  }

  function detalleCamion(camion) {
    const ruta = buscarRuta(camion.ruta);
    let texto = '<div class="detalle">' +
      '<button type="button" class="enlace btn-volver" data-volver>← Volver a las llegadas</button>' +
      '<p class="detalle-cabeza">' + etiquetaRuta(ruta || { id: camion.ruta }) + ' <strong>Unidad ' + escapar(camion.unidad) + '</strong></p>' +
      '<p class="detalle-sub">' + (infoOcupacion(camion.ocupacion).desconocida ? '' : textoOcupacion(camion) + ' · ') + textoEstado(camion) + '</p>' +
      '<p class="detalle-sub">' + spanEdad(camion) + '</p>';
    const meta = estadoCamion(camion) === 'vivo' ? metaDelCamion(camion) : null;
    if (!meta) {
      return texto + '<p class="aviso aviso-alerta">No tenemos la posición actual de este camión.</p></div>';
    }
    if (meta.yaPaso) {
      return texto + '<p class="aviso aviso-alerta">Este camión ya pasó por ' + escapar(paradaElegida) + '. Espera el siguiente.</p></div>';
    }
    if (meta.destino) {
      const min = meta.metros / METROS_POR_MIN;
      texto += '<p class="detalle-resumen">Llega a <strong>' + escapar(meta.destino.nombre) + '</strong> en <strong>' +
        textoMinutos(min) + '</strong>' + (min >= 1 ? ' (' + horaDentroDe(min) + ')' : '') + textoSalida(min) + '</p>';
    } else {
      texto += '<p class="detalle-resumen">Su recorrido de aquí en adelante:</p>';
    }
    // Paradas que le faltan, en orden, hasta la meta.
    const siguientes = meta.geo.paradas
      .map(p => ({ nombre: p.nombre, metros: TepaGeo.avance(meta.geo, camion._d, p.d) }))
      .filter(x => x.metros != null && x.metros <= meta.metros + 1)
      .sort((a, b) => a.metros - b.metros);
    texto += '<ol class="linea-tiempo">' +
      '<li class="lt-camion"><span class="lt-nombre">Va aquí ahora</span><span class="lt-hora">' + horaDentroDe(0) + '</span></li>' +
      siguientes.map(x => {
        const min = x.metros / METROS_POR_MIN;
        const esMeta = meta.destino && x.nombre === meta.destino.nombre;
        return '<li class="' + (esMeta ? 'lt-meta' : '') + '"><span class="lt-nombre">' + escapar(x.nombre) + (esMeta ? ' <small>(tu parada)</small>' : '') + '</span>' +
          '<span class="lt-hora">' + (min < 1 ? 'Llegando' : horaDentroDe(min) + ' · ' + textoMinutos(min)) + '</span></li>';
      }).join('') +
      '</ol></div>';
    return texto;
  }

  // Dibuja en el mapa el tramo que le falta recorrer al camión seguido.
  function actualizarTramo(encuadrar) {
    const camion = camionSeguido && CAMIONES.find(c => c.unidad === camionSeguido);
    const meta = camion && estadoCamion(camion) === 'vivo' ? metaDelCamion(camion) : null;
    if (!meta || meta.yaPaso) { capaTramo.clearLayers(); return; }
    const puntos = TepaGeo.tramo(meta.geo, camion._d, camion._d + meta.metros);
    const [borde, linea] = capaTramo.getLayers();
    if (linea) {
      borde.setLatLngs(puntos);
      linea.setLatLngs(puntos);
    } else {
      const color = colorRuta(buscarRuta(camion.ruta));
      L.polyline(puntos, { color: '#fff', weight: 11, opacity: .9, interactive: false }).addTo(capaTramo);
      L.polyline(puntos, { color, weight: 6, opacity: 1, interactive: false }).addTo(capaTramo);
    }
    if (encuadrar && puntos.length > 1) {
      mapa.fitBounds(puntos.concat(miPunto ? [miPunto] : []), { paddingTopLeft: [margenPanel(), 90], paddingBottomRight: [70, 70], maxZoom: 16 });
    }
  }

  function seguirCamion(unidad) {
    camionSeguido = unidad;
    capaTramo.clearLayers();
    $('#mapa-leaflet').classList.add('siguiendo');
    $('#panel-llegadas').classList.add('siguiendo');
    plegarPanel(false);
    dibujarLlegadas();
    actualizarTramo(true);
  }

  function dejarDeSeguir() {
    camionSeguido = null;
    capaTramo.clearLayers();
    $('#mapa-leaflet').classList.remove('siguiendo');
    $('#panel-llegadas').classList.remove('siguiendo');
    dibujarLlegadas();
  }

  function plegarPanel(plegar) {
    const panel = $('#panel-llegadas');
    if (panel.classList.contains('plegado') === plegar) return;
    panel.classList.toggle('plegado', plegar);
    $('#panel-asa').setAttribute('aria-expanded', String(!plegar));
    if (mapa) setTimeout(() => mapa.invalidateSize(), 50);
  }

  $('#panel-asa').addEventListener('click', () => plegarPanel(!$('#panel-llegadas').classList.contains('plegado')));
  $('#sel-parada').addEventListener('change', e => elegirParada(e.target.value, { centrar: true }));
  $('#btn-cercana').addEventListener('click', usarParadaCercana);
  $('#btn-en-mapa').addEventListener('click', () => {
    modoElegir(!eligiendoEnMapa);
    if (eligiendoEnMapa && window.matchMedia('(max-width: 767px)').matches) plegarPanel(true);
  });
  $('#btn-cancelar-elegir').addEventListener('click', () => modoElegir(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && eligiendoEnMapa) modoElegir(false); });

  // Solo para la demo: la tecla S simula que el teléfono del próximo camión deja de mandar
  // su ubicación. Su última señal queda con más de 60 s, así que se pone gris («Sin señal»)
  // y deja de usarse para la hora de llegada (regla de la diapositiva 5). S otra vez la restablece.
  document.addEventListener('keydown', e => {
    if (!SIMULAR_MOVIMIENTO || e.ctrlKey || e.altKey || e.metaKey || (e.key !== 's' && e.key !== 'S')) return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const cortados = CAMIONES.filter(c => c._sinSenal);
    if (cortados.length) {
      cortados.forEach(c => { c._sinSenal = false; c.actualizado = Date.now(); });
      avisar('Señal restablecida');
      return;
    }
    let objetivo = null;
    if (paradaElegida) {
      RUTAS.forEach(r => {
        const prox = proximosEnRuta(r, paradaElegida)[0];
        if (prox && (!objetivo || prox.minutos < objetivo.minutos)) objetivo = prox;
      });
    }
    const camion = objetivo ? objetivo.camion : CAMIONES.find(c => estadoCamion(c) === 'vivo');
    if (!camion) return;
    camion._sinSenal = true;
    camion.actualizado = Date.now() - (SIN_SENAL_SEG + 5) * 1000;
    avisar('Unidad ' + camion.unidad + ': su última señal tiene más de 1 minuto');
  });
  $('#btn-favorita').addEventListener('click', () => {
    if (!paradaElegida) return;
    if (paradaFavorita === paradaElegida) {
      paradaFavorita = '';
      avisar('Ya no es tu parada guardada');
    } else {
      paradaFavorita = paradaElegida;
      avisar('Guardada: se mostrará al abrir Tepabus');
    }
    almacen.guardar('tepabus-parada', paradaFavorita);
    dibujarLlegadas();
  });

  // ---------- Planificador: ¿qué camión me lleva? ----------
  function paradasCerca(punto) {
    return [...PARADAS.values()]
      .map(parada => ({ parada, metros: TepaGeo.distancia(punto, [parada.lat, parada.lng]) }))
      .filter(x => x.metros <= CAMINATA_MAX_M);
  }

  // Busca rutas directas (sin transbordo) entre dos puntos.
  function planearViaje(origen, destino) {
    const desde = paradasCerca(origen);
    const hasta = paradasCerca(destino);
    const opciones = [];
    RUTAS.forEach(ruta => {
      const geo = ruta._geo;
      if (!geo) return;
      let mejor = null;
      geo.paradas.forEach(sube => {
        const a = desde.find(x => x.parada.nombre === sube.nombre);
        if (!a) return;
        geo.paradas.forEach(baja => {
          if (baja.nombre === sube.nombre) return;
          const b = hasta.find(x => x.parada.nombre === baja.nombre);
          if (!b) return;
          const metros = TepaGeo.avance(geo, sube.d, baja.d);
          if (metros == null || metros < 50) return;
          const viaje = metros / METROS_POR_MIN;
          const minutos = a.metros / CAMINATA_M_POR_MIN + viaje + b.metros / CAMINATA_M_POR_MIN;
          if (!mejor || minutos < mejor.minutos) {
            mejor = { ruta, sube: sube.nombre, baja: baja.nombre, caminaA: a.metros, caminaB: b.metros, viaje, minutos };
          }
        });
      });
      if (mejor) opciones.push(mejor);
    });
    opciones.forEach(o => {
      o.servicio = estadoServicio(o.ruta);
      // El primer camión que llega cuando ya alcanzaste a caminar a la parada.
      const caminando = o.caminaA / CAMINATA_M_POR_MIN;
      const alcanzable = proximosEnRuta(o.ruta, o.sube).find(p => p.minutos >= caminando);
      o.espera = alcanzable ? alcanzable.minutos : null;
      const h = o.ruta.horario;
      const salida = o.espera != null ? o.espera
        : caminando + (o.servicio.enServicio && h && h.cadaMinutos ? h.cadaMinutos / 2 : 24 * 60);
      o.total = salida + o.viaje + o.caminaB / CAMINATA_M_POR_MIN;
    });
    return opciones.sort((a, b) => a.total - b.total);
  }

  function puntoDeOpcion(valor) {
    // Si ya marcaste tu punto en el mapa, «Mi ubicación» usa ese punto y no vuelve a pedir el GPS.
    if (valor === '__ubicacion') return miPunto ? Promise.resolve(miPunto) : obtenerUbicacion();
    const parada = PARADAS.get(valor);
    return parada ? Promise.resolve([parada.lat, parada.lng]) : Promise.reject(new Error('Elige una parada'));
  }

  function dibujarOpcionViaje(o) {
    const pasos = [];
    pasos.push(o.caminaA < 30
      ? 'Espera en <strong>' + escapar(o.sube) + '</strong>'
      : 'Camina ' + textoMetros(o.caminaA) + ' a <strong>' + escapar(o.sube) + '</strong>');
    let espera;
    if (o.espera != null) {
      espera = 'el próximo llega en <strong>' + textoMinutos(o.espera) + '</strong>' +
        (simuladoFueraDeHorario(o.ruta) ? ' <span class="estado">(simulado fuera de horario)</span>' : '');
    }
    else if (!o.servicio.enServicio) espera = '<span class="estado tarde">' + escapar(o.servicio.texto.toLowerCase()) + '</span>';
    else espera = 'sin camiones con GPS ahora' + (o.ruta.horario && o.ruta.horario.cadaMinutos ? ', suele pasar cada ' + o.ruta.horario.cadaMinutos + ' min' : '');
    pasos.push('Toma la ' + escapar(o.ruta.id) + ': ' + espera);
    pasos.push('Bájate en <strong>' + escapar(o.baja) + '</strong> (unos ' + textoMinutos(o.viaje) + ' de viaje)');
    if (o.caminaB >= 30) pasos.push('Camina ' + textoMetros(o.caminaB) + ' a tu destino');
    return '<article class="opcion">' +
      '<div class="opcion-cabeza">' + etiquetaRuta(o.ruta) + '<strong>' + escapar(o.ruta.nombre) + '</strong>' +
      '<span class="opcion-total">' + (o.espera != null ? 'Llegas en ~' + textoMinutos(o.total) : '') + '</span></div>' +
      '<ol class="pasos">' + pasos.map(p => '<li>' + p + '</li>').join('') + '</ol>' +
      '<button class="btn btn-secundario" type="button" data-ver-ruta="' + escapar(o.ruta.id) + '" data-parada="' + escapar(o.sube) + '">Ver en el mapa</button>' +
      '</article>';
  }

  $('#form-viaje').addEventListener('submit', e => {
    e.preventDefault();
    const origen = $('#viaje-origen').value;
    const destino = $('#viaje-destino').value;
    const resultados = $('#viaje-resultados');
    if (!destino) { avisar('Elige a dónde vas'); return; }
    if (origen === destino) { resultados.innerHTML = '<p class="aviso">Ya estás en esa parada.</p>'; return; }
    almacen.guardar('tepabus-viaje', JSON.stringify({ origen, destino }));
    resultados.innerHTML = '<p class="subtitulo">Buscando…</p>';
    Promise.all([puntoDeOpcion(origen), puntoDeOpcion(destino)]).then(([a, b]) => {
      const opciones = planearViaje(a, b);
      const directo = TepaGeo.distancia(a, b);
      let texto = '';
      if (directo < 600) {
        texto += '<p class="aviso">Está a ' + textoMetros(directo) + ': caminando llegas en unos ' + Math.ceil(directo / CAMINATA_M_POR_MIN) + ' min.</p>';
      }
      if (!opciones.length) {
        texto += '<p class="aviso aviso-alerta">' + (paradasCerca(a).length
          ? 'Ninguna ruta te lleva directo. Prueba con otra parada cercana a tu destino.'
          : 'No hay paradas a menos de ' + CAMINATA_MAX_M + ' m de ' + (origen === '__ubicacion' ? 'tu ubicación' : 'ese punto') + '.') + '</p>';
      } else {
        texto += opciones.map(dibujarOpcionViaje).join('');
      }
      resultados.innerHTML = texto;
    }).catch(err => {
      resultados.innerHTML = '<p class="aviso aviso-alerta">' + escapar(err.message) + '</p>';
    });
  });

  $('#btn-invertir').addEventListener('click', () => {
    const origen = $('#viaje-origen'), destino = $('#viaje-destino');
    const a = origen.value, b = destino.value;
    if (b) origen.value = b;
    destino.value = a === '__ubicacion' ? '' : a;
  });

  // ---------- Selectores de ruta y parada ----------
  function llenarSelectores() {
    const rutas = RUTAS
      .map(r => '<option value="' + escapar(r.id) + '">' + escapar(r.id) + ' · ' + escapar(r.nombre) + '</option>')
      .join('');
    $('#filtro-ruta').innerHTML = '<option value="todas">Todas las rutas</option>' + rutas;
    $('#queja-ruta').innerHTML = '<option value="">No sé / no aplica</option>' + rutas;

    const paradas = paradasOrdenadas()
      .map(p => '<option value="' + escapar(p.nombre) + '">' + escapar(p.nombre) + '</option>')
      .join('');
    $('#sel-parada').innerHTML = '<option value="">¿Dónde tomas el camión?</option>' + paradas;
    $('#viaje-origen').innerHTML = '<option value="__ubicacion">Mi ubicación</option>' + paradas;
    $('#viaje-destino').innerHTML = '<option value="">Elige a dónde vas…</option>' + paradas;

    try {
      const viaje = JSON.parse(almacen.leer('tepabus-viaje') || 'null');
      if (viaje) {
        if (viaje.origen === '__ubicacion' || PARADAS.has(viaje.origen)) $('#viaje-origen').value = viaje.origen;
        if (PARADAS.has(viaje.destino)) $('#viaje-destino').value = viaje.destino;
      }
    } catch (e) { /* dato viejo o dañado */ }
  }

  // ---------- Sección Rutas ----------
  function dibujarListaRutas() {
    const contenedor = $('#lista-rutas');
    if (!RUTAS.length) {
      contenedor.innerHTML = '<p class="subtitulo">Aún no hay rutas registradas.</p>';
      return;
    }
    const abiertos = $$('details[open]', contenedor).map(d => d.dataset.ruta);
    const ahora = new Date();
    contenedor.innerHTML = RUTAS.map(ruta => {
      const activos = CAMIONES.filter(c => c.ruta === ruta.id && estadoCamion(c) === 'vivo').length;
      const tipo = TIPOS_RUTA[ruta.tipo];
      const h = ruta.horario;
      const servicio = estadoServicio(ruta, ahora);
      const salidas = servicio.enServicio ? proximasSalidas(ruta, 4, ahora) : [];
      const paradas = ruta.paradas || [];
      const horario = h
        ? escapar(h.inicio) + ' a ' + escapar(h.fin) + (h.cadaMinutos ? ' · cada ' + h.cadaMinutos + ' min' : '') + ' · ' + textoDias(h)
        : 'Por definir';
      return '<article class="tarjeta tarjeta-ruta">' +
        '<h3>' + etiquetaRuta(ruta) + ' ' + escapar(ruta.nombre) + '</h3>' +
        '<p><span class="servicio ' + (servicio.enServicio ? 'si' : 'no') + '">' + escapar(servicio.texto) + '</span></p>' +
        '<p>' + (tipo ? escapar(tipo.nombre) + ' · ' : '') + paradas.length + ' paradas · ' + activos + (activos === 1 ? ' camión' : ' camiones') +
          (activos && simuladoFueraDeHorario(ruta) ? (activos === 1 ? ' simulado' : ' simulados') + ' fuera de horario (demo)' : ' en ruta') + '</p>' +
        '<p>Horario: ' + horario + '</p>' +
        (salidas.length && paradas.length ? '<p>Próximas salidas de ' + escapar(paradas[0].nombre) + ': <strong>' + salidas.join(' · ') + '</strong></p>' : '') +
        (paradas.length
          ? '<details class="lista-paradas" data-ruta="' + escapar(ruta.id) + '"><summary>Ver paradas</summary><ol>' +
            paradas.map(p => '<li><button type="button" class="enlace" data-ver-parada="' + escapar(p.nombre) + '">' + escapar(p.nombre) + '</button></li>').join('') +
            '</ol></details>'
          : '') +
        '<button class="btn btn-secundario" type="button" data-ver-ruta="' + escapar(ruta.id) + '">Ver en el mapa</button>' +
        '</article>';
    }).join('');
    abiertos.forEach(id => {
      const d = $$('details[data-ruta]', contenedor).find(x => x.dataset.ruta === id);
      if (d) d.open = true;
    });
  }

  // Botones que llevan al mapa (tarjetas de ruta, planificador, globos de parada, panel).
  document.addEventListener('click', e => {
    const verRuta = e.target.closest('[data-ver-ruta]');
    if (verRuta) {
      const selector = $('#filtro-ruta');
      selector.value = verRuta.dataset.verRuta;
      selector.dispatchEvent(new Event('change'));
      if (verRuta.dataset.parada) elegirParada(verRuta.dataset.parada);
      irA('mapa');
      return;
    }
    const verParada = e.target.closest('[data-ver-parada]');
    if (verParada) {
      if (mapa) mapa.closePopup();
      irA('mapa');
      elegirParada(verParada.dataset.verParada, { centrar: true });
      return;
    }
    const verCamion = e.target.closest('[data-ver-camion]');
    if (verCamion) {
      if (mapa) mapa.closePopup();
      irA('mapa');
      seguirCamion(verCamion.dataset.verCamion);
      return;
    }
    if (e.target.closest('[data-volver]')) { dejarDeSeguir(); return; }
    if (e.target.closest('[data-quitar-punto]')) { quitarMiPunto(); return; }
    const cercana = e.target.closest('[data-elegir-parada]');
    if (cercana) elegirParada(cercana.dataset.elegirParada);
  });

  // ---------- Sección Pasaje ----------
  function dibujarPasaje() {
    const precio = v => {
      if (v == null) return 'Por definir';
      return Number.isInteger(v) ? '$' + v : '$' + Number(v).toFixed(2);
    };
    $('#precio-general').textContent = precio(PASAJE.general);
    $('#precio-preferencial').textContent = precio(PASAJE.preferencial);
    $('#preferencial-para').textContent = PASAJE.preferencialPara || '';
    $('#requisitos').innerHTML = (PASAJE.requisitos || []).map(r => '<li>' + escapar(r) + '</li>').join('');
  }

  // ---------- Quejas y sugerencias ----------
  // Por ahora los mensajes se guardan en el navegador.
  // Cuando exista el backend, cambia esta función para enviarlos al servidor
  // y en index.html quita #nota-prueba y cambia el texto de #aviso-enviado
  // RF-04 (DDS v1.0): cada reporte recibe un folio REP-AAAA-NNNN, igual que la
  // columna generada Reporte.folio de schema_v1.0.sql. Devuelve el folio.
  function enviarReporte(reporte) {
    let lista = [];
    try { lista = JSON.parse(localStorage.getItem('tepabus-reportes') || '[]'); } catch (e) { /* sin almacenamiento */ }
    const folio = 'REP-' + new Date().getFullYear() + '-' + String(lista.length + 1).padStart(4, '0');
    reporte.folio = folio;
    reporte.estado = 'recibido';
    lista.push(reporte);
    try { localStorage.setItem('tepabus-reportes', JSON.stringify(lista)); } catch (e) { /* sin almacenamiento */ }
    return folio;
  }

  const formQuejas = $('#form-quejas');
  const mensaje = $('#queja-mensaje');

  function actualizarFormulario() {
    $('#campo-motivo').hidden = formQuejas.tipo.value !== 'queja';
    $('#queja-contador').textContent = mensaje.value.length + ' / ' + mensaje.maxLength;
  }
  formQuejas.addEventListener('input', actualizarFormulario);
  formQuejas.addEventListener('change', actualizarFormulario);

  formQuejas.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const reporte = {
      tipo: f.tipo.value,
      motivo: f.tipo.value === 'queja' ? f.motivo.value : null,
      ruta: f.ruta.value,
      unidad: f.unidad.value.trim(),
      mensaje: f.mensaje.value.trim(),
      fecha: new Date().toISOString()
    };
    // RF-04: el mensaje debe tener de 10 a 500 caracteres (mismo CHECK que la BD).
    if (reporte.mensaje.length < 10) { avisar('Escribe al menos 10 caracteres'); mensaje.focus(); return; }
    const folio = enviarReporte(reporte);
    f.reset();
    actualizarFormulario();
    $('#folio-reporte').textContent = folio;
    const aviso = $('#aviso-enviado');
    aviso.hidden = false;
    setTimeout(() => { aviso.hidden = true; }, 10000);
  });

  // ---------- Simulación (solo para la demo) ----------
  // Mueve cada camión a lo largo de su recorrido a la velocidad promedio.
  // Con SIMULAR_TODO_EL_DIA en false respeta los horarios: fuera de servicio
  // el camión deja de "mandar señal" y desaparece del mapa.
  function prepararSimulacion() {
    $('#insignia-demo').hidden = false;
    const ahora = Date.now();
    RUTAS.forEach(ruta => {
      const geo = ruta._geo;
      if (!geo) return;
      const propios = CAMIONES.filter(c => c.ruta === ruta.id);
      propios.forEach((camion, i) => {
        // Reparte los camiones de la misma ruta a lo largo del recorrido.
        camion._d = geo.circular
          ? geo.total * i / propios.length
          : geo.total * (0.1 + 0.8 * i / propios.length);
        [camion.lat, camion.lng] = TepaGeo.puntoEn(geo, camion._d);
        camion.actualizado = SIMULAR_TODO_EL_DIA || estadoServicio(ruta).enServicio ? ahora : 0;
        camion._pausa = 0;
      });
    });
  }

  function avanzarSimulacion(segundos) {
    const metros = METROS_POR_MIN / 60 * segundos;
    CAMIONES.forEach(camion => {
      const ruta = buscarRuta(camion.ruta);
      const geo = ruta && ruta._geo;
      if (!geo || camion._d == null) return;
      if (camion._sinSenal) return;   // demo: su teléfono "dejó de mandar" ubicación
      if (!SIMULAR_TODO_EL_DIA && !estadoServicio(ruta).enServicio) return;
      if (camion._pausa > 0) {
        camion._pausa -= segundos;
      } else {
        let d = camion._d + metros;
        // Ruta de ida: al llegar a la terminal espera y vuelve a salir.
        if (!geo.circular && d >= geo.total) { d = 0; camion._pausa = 20; }
        camion._d = geo.circular ? d % geo.total : d;
        [camion.lat, camion.lng] = TepaGeo.puntoEn(geo, camion._d);
      }
      camion.actualizado = Date.now();
    });
  }

  // ---------- App instalable (solo si se sirve por http/https) ----------
  function activarInstalacion() {
    if (!/^https?:$/.test(location.protocol)) return;
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = 'manifest.webmanifest';
    document.head.appendChild(manifest);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ });
    }
  }

  // ---------- Arranque ----------
  CAMIONES.forEach(c => {
    if (c.actualizado == null) c.actualizado = Date.now();
    ubicarEnRuta(c);
  });
  if (SIMULAR_MOVIMIENTO) prepararSimulacion();

  llenarSelectores();
  crearMapa();
  aplicarTema(html.getAttribute('data-tema') || 'claro');
  dibujarPasaje();
  actualizarFormulario();
  elegirParada(paradaFavorita);
  mostrarVista(vistaDesdeHash());
  activarInstalacion();

  // Reloj: cada segundo mueve la demo y refresca el mapa y las llegadas.
  // Ahorro de energía (DDS 7.3): con la pestaña oculta no se redibuja nada;
  // al volver se pone al día con los segundos que pasaron.
  let segundos = 0;
  let ultimoTic = Date.now();
  function tic() {
    const ahora = Date.now();
    const pasados = Math.max(1, Math.round((ahora - ultimoTic) / 1000));
    ultimoTic = ahora;
    segundos += pasados;
    if (SIMULAR_MOVIMIENTO) avanzarSimulacion(pasados);
    sincronizarCamiones();
    dibujarLlegadas();
    if (segundos % 30 < pasados && vistaDesdeHash() === 'rutas') dibujarListaRutas();
  }
  setInterval(() => { if (!document.hidden) tic(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tic(); });

  // HAL-03: "¿A dónde vas?" en el Inicio abre el planificador con el destino listo.
  $('#btn-a-donde').addEventListener('click', () => {
    setTimeout(() => $('#viaje-destino').focus(), 50);
  });

  // Funciones disponibles desde fuera (consola o futuro backend).
  window.Tepabus = { actualizarCamion, avisar, elegirParada, planearViaje };
})();
