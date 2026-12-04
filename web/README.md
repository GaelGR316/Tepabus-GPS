# Tepabus

Página web para ver en tiempo real los camiones urbanos de Tepatitlán de Morelos.
Hecha con HTML, CSS y JavaScript puro. No necesita instalar nada: Leaflet (la
librería del mapa) va incluida en `vendor/leaflet/`, así que la página funciona
aunque no cargue unpkg.com. Solo las imágenes del mapa necesitan internet.

## Qué puede hacer

| Necesidad del estudiante (Previo Sesión 04) | Dónde está |
|---|---|
| Saber cuánto falta para que llegue el camión a su parada | Mapa → panel **¿Cuándo llega mi camión?** |
| Saber qué ruta pasa cerca de su casa y llega a su universidad | Rutas → **¿Qué camión me lleva?** |
| Saber si el camión viene retrasado | Panel de llegadas y globo de cada camión |
| Encontrar la parada más cercana | Panel de llegadas → **Marcar en el mapa** o **Mi ubicación** |
| Consultar los horarios | Rutas → cada tarjeta (en servicio, horario y próximas salidas) |

### Cómo elige uno dónde tomar el camión

En el panel **¿Cuándo llega mi camión?** del mapa, de cualquiera de estas formas:

1. **Marcar en el mapa**: tocas el botón y luego el lugar donde estás (tu casa, la
   escuela…). Aparece un alfiler azul "Tú" que puedes arrastrar para ajustarlo.
2. **Mi ubicación**: usa el GPS del celular.
3. Eliges la parada en la **lista**, o la tocas en el mapa → **¿Cuándo llega?**

Con tu punto marcado se elige sola la parada más cercana, se dibuja el camino a
pie (línea punteada) y se muestran otras **paradas cerca** con las rutas que
pasan por cada una, por si te conviene otra.

Cada camión que viene muestra los minutos, la hora a la que pasa y **cuándo
salir** ("Sal en 6 min", "¡Sal ya!" o "No alcanzas este"), contando lo que
tardas caminando.

**Toca un camión** (en el panel o en su globo del mapa → *Ver por dónde va*) para
seguirlo: en el mapa se resalta el tramo que le falta hasta tu parada y en el
panel aparece una línea de tiempo con cada parada por la que pasará y a qué hora.

Además: nivel de ocupación, parada favorita (la estrella ★ la guarda en el
navegador), modo oscuro, quejas y sugerencias con motivo, info del pasaje, y se
puede instalar en el celular como app cuando se publica en internet.

Si no hay información (ruta fuera de horario, sin camiones con GPS, ninguna ruta
directa) la página lo dice con un mensaje en lugar de dejar el espacio vacío.

## Cómo abrirla

Doble clic en `index.html` (dentro de `Pagina_Web/`). Necesita internet para cargar el mapa.

Para probar también la instalación como app, sírvela con un servidor local
desde esta carpeta:

```bash
cd Pagina_Web
python -m http.server 8123
```

y abre `http://localhost:8123`.

El mapa base viene de Esri (gratis, sin llave). Si falla, la página cambia sola a
OpenStreetMap France. La lista está en `js/app.js`, en `PROVEEDORES`.
No uses `tile.openstreetmap.org` ni CARTO: el primero bloquea páginas abiertas
desde el archivo y el segundo ya pide llave de API.

## Archivos

| Archivo | Para qué sirve |
|---|---|
| `index.html` | Estructura de la página (encabezado, mapa, rutas, pasaje, quejas). |
| `css/estilos.css` | Colores, tamaños y modo oscuro. Los colores están al inicio, en `:root`. |
| `js/datos.js` | **Aquí se capturan las rutas, camiones y tarifas.** Es el archivo que más vas a editar. |
| `js/geo.js` | Cálculos sobre el recorrido: distancia y tiempo de llegada a una parada. |
| `js/app.js` | La lógica: mapa, llegadas, planificador, horarios, formulario. |
| `emisor.html` | Emisor GPS (UI-11 del DDS): va en el teléfono fijo del camión y manda una muestra cada 15 s. Sin servidor configurado trabaja en modo DEMO. |
| `herramientas/trazo.mjs` | Genera el trazo de una ruta siguiendo las calles. |
| `pruebas/geo.test.mjs` | Pruebas automáticas del cálculo de llegadas. |
| `manifest.webmanifest`, `sw.js` | Permiten instalar la página como app (solo por http/https). |
| `vendor/leaflet/` | Leaflet 1.9.4 (mapa), copia oficial verificada con su hash. No la edites. |
| `assets/icono.svg` | Ícono de la pestaña y de la app instalada. |
| `assets/logo.png` | Pon aquí tu logo. Si no existe, se muestra un ícono de camión. |
| `REVISION_2026-11-10.md` | Revisión de la página: qué está bien, qué falla y cambios propuestos. |

Los documentos del curso (Ficha 0, necesidades, arquitectura, etc.) están fuera de
esta carpeta, en `../Practicas/` (ver `Practicas/INDICE.md`).

## Datos de ejemplo

Las paradas son lugares reales de Tepatitlán (tomados de OpenStreetMap), pero
**las rutas, horarios y camiones son inventados** para la demo. Mientras
`SIMULAR_MOVIMIENTO` esté en `true` (en `js/app.js`) aparece la etiqueta **DEMO**
y los camiones se mueven solos. Con `SIMULAR_TODO_EL_DIA = true` también circulan
fuera de su horario (para poder enseñarla de noche) y la página lo avisa con
"Simulado fuera de horario". Con `SIMULAR_TODO_EL_DIA = false` se detienen fuera
de su horario, como pasaría con los camiones reales.

## Agregar una ruta

1. Saca las coordenadas de cada parada (clic derecho en Google Maps → copiar).
2. Genera el recorrido por las calles (necesita Node 18+ e internet):

```bash
node herramientas/trazo.mjs --circular "Centro|20.8152,-102.7588" "CUAltos|20.8428,-102.7858"
```

   Quita `--circular` si la ruta no regresa al inicio (ruta de ida).
   Pon las paradas **en el orden en que pasa el camión**.

3. Pega lo que imprime dentro de una ruta nueva en `RUTAS` (`js/datos.js`):

```js
{
  id: 'C02/01',
  nombre: 'Centro – Hospital',
  tipo: 'C',                                   // C, T o RT
  horario: { inicio: '06:00', fin: '22:00', cadaMinutos: 15, dias: [1, 2, 3, 4, 5, 6] },
  paradas: [ /* lo que imprimió la herramienta */ ],
  trazo:   [ /* lo que imprimió la herramienta */ ]
}
```

   `dias` es opcional (0 = domingo … 6 = sábado). Si dos rutas comparten una
   parada, escribe el nombre exactamente igual en las dos.

4. Corre las pruebas para revisar que las paradas quedaron sobre el recorrido:

```bash
node --test
```

## Tiempo de llegada

Se calcula con la distancia que le falta al camión **siguiendo el recorrido**
hasta la parada, dividida entre `VELOCIDAD_PROMEDIO_KMH` (en `js/datos.js`).
Ajusta esa velocidad cuando tengan datos reales. En un circuito, si el camión
ya pasó la parada, se cuenta la siguiente vuelta; en una ruta de ida, no.

## Conectar el GPS real

1. En `js/app.js` pon `SIMULAR_MOVIMIENTO = false`.
2. Cada vez que llegue una posición nueva llama:

```js
Tepabus.actualizarCamion('101', { lat: 20.82, lng: -102.76, ocupacion: 'media', retraso: 0 });
```

   Si la unidad no existe y mandas `ruta`, se agrega sola. La próxima parada y
   los minutos se calculan solos. Si un camión deja de mandar posición por 60
   segundos (umbral del paquete de arquitectura B1) se ve gris ("sin señal") y
   no se usa para las llegadas; a los 30 minutos desaparece del mapa
   (`SIN_SENAL_SEG` y `OCULTAR_SEG`). Cada llegada muestra "Actualizado hace…".

   `ocupacion` y `retraso` son opcionales. Si no se mandan, el camión se ve
   blanco ("sin dato") y no se supone que va vacío ni a tiempo.

## Quejas y sugerencias

Por ahora se guardan en el navegador del usuario (`localStorage`, clave `tepabus-reportes`),
y la página lo dice claramente para no engañar a quien la pruebe.
Cuando exista el servidor, cambia la función `enviarReporte` en `js/app.js` y, en
`index.html`, quita `#nota-prueba` y cambia el texto de `#aviso-enviado`.
