# Evaluación heurística y de accesibilidad · Prototipo Tepabus v3

Equipo 9 · Gael Gómez Rivera y Jesús González de la Torre · 18/11/2026
Prototipo evaluado: archivo de Figma «Tepabus – Prototipo navegable v1», página del prototipo (84 pantallas y ventanas).

## Método

- **Evaluación heurística** con las 10 heurísticas de Nielsen, recorriendo las pantallas del flujo crítico (1 Inicio → 2 Elegir parada → 3 Llegadas → 4 Seguir camión → 5 Parada guardada), el planificador (6, 6b, 6c) y Quejas (8, 8b).
- **Revisión de accesibilidad**: contraste de texto contra WCAG 2.1 nivel AA (4.5:1 para texto normal) calculado con la fórmula de luminancia relativa, y tamaño de zonas táctiles.
- **Severidad** con la fórmula de la plantilla P06F (frecuencia × impacto × persistencia, 1–3 cada uno). Como aquí no hay personas, la **frecuencia** es el alcance: 1 = una pantalla, 2 = varias pantallas, 3 = todo el prototipo.
- **Limitación**: la hacen los mismos diseñadores, así que puede pasar por alto problemas que un usuario sí tendría; por eso se complementa con la prueba con 3 usuarios.

## Hallazgos

| # | Heurística / criterio | Dónde | Observación | F | I | P | Sev. | Nivel | Cambio propuesto |
|---|---|---|---|---|---|---|---|---|---|
| E1 | Accesibilidad · contraste | Botones primarios y chips C01/01 (todas las pantallas) | Texto blanco sobre verde #1B9E4B: 3.48:1, por debajo de 4.5:1. | 3 | 1 | 3 | 9 | Alta | Usar verde fuerte #15803A (5.02:1) como fondo de botones y chips. |
| E2 | 2 · Coincidencia con el mundo real | 1 Inicio, 2 Elegir parada | «Elige tu parada…» no aclara si es la parada donde se sube o el destino. | 2 | 2 | 2 | 8 | Media | Cambiar a «¿Dónde tomas el camión?». |
| E3 | 8 · Diseño minimalista | 3 Llegadas, 5 Parada guardada | El dato que decide la salida («Sal en 3 min») va en letra chica en la tercera línea; el número grande es el de minutos del camión. | 2 | 2 | 2 | 8 | Media | Destacar «Sal en…» junto al tiempo de llegada. |
| E4 | 9 · Recuperarse de errores | 4 Seguir camión (paradas lejanas) | «No alcanzas este camión desde tu casa» aparece en rojo sin ofrecer alternativa. | 2 | 2 | 2 | 8 | Media | Mostrar la distancia en tono neutro y sugerir el siguiente camión o la parada más cercana. |
| E5 | 2 · Coincidencia con el mundo real | Chips de ruta (todas las pantallas) | El identificador principal es un código técnico (C01/01, T01/02); la gente conoce las rutas por su destino. | 3 | 1 | 2 | 6 | Media | Mostrar el nombre corto junto al código («C01/01 · CUAltos»). |
| E6 | Accesibilidad · contraste | Chip RT/01 | Texto blanco sobre naranja #D9661A: 3.58:1. | 2 | 1 | 3 | 6 | Media | Naranja oscuro #B4520F (5.05:1). |
| E7 | Accesibilidad · contraste | 3 Llegadas, 4 Seguir camión | «Retrasado 4 min» en rojo #D94040 sobre la tarjeta #F3F6F4: 4.06:1. | 2 | 1 | 3 | 6 | Media | Rojo #B42318 (6.04:1). |
| E8 | 5 · Prevención de errores | 8 Quejas | Se puede tocar «Enviar» sin escribir el mensaje y aparece el folio igual. | 1 | 2 | 2 | 4 | Media | Deshabilitar «Enviar» hasta que haya mensaje. |
| E9 | Accesibilidad · contraste | Botones secundarios | Verde fuerte #15803A sobre verde suave #E3F5E9: 4.43:1 (casi pasa). | 3 | 1 | 1 | 3 | Baja | Texto #116530 (6.32:1). |
| E10 | 1 · Visibilidad del estado | 1 Inicio → 3 Llegadas | «Usar mi ubicación» salta directo a las llegadas, sin pedir permiso ni mostrar «Buscando tu ubicación…». | 1 | 1 | 2 | 2 | Baja | Agregar el aviso de permiso y un estado de carga. |
| E11 | 4 · Consistencia | Estrella de las paradas | En Preparatoria Regional la estrella lleva a otra pantalla con el aviso «Guardada»; en las demás paradas solo se marca, sin aviso. | 2 | 1 | 1 | 2 | Baja | Mismo comportamiento y aviso en todas las paradas. |
| E12 | 10 · Ayuda | 3 Llegadas | No se explica qué significan «Sal en…» ni «Actualizado hace…». | 1 | 1 | 2 | 2 | Baja | Texto de ayuda breve la primera vez. |

## Fortalezas observadas

- **Visibilidad del estado (1):** cada camión dice hace cuánto se actualizó («Actualizado hace 8 s»).
- **Control y libertad (3):** todas las pantallas secundarias tienen «Regresar» o «Volver», y las ventanas se cierran con «Cerrar» o tocando el fondo.
- **Reconocer antes que recordar (6):** «Cerca de ti» y «Mi parada» evitan que la persona tenga que recordar el nombre de su parada.
- **Flexibilidad (7):** hay varios caminos para la misma tarea: ubicación, lista, mapa o planificador.
- **Zonas táctiles:** los botones miden 44 px o más; las zonas de las paradas en el mapa miden 36 px (WCAG 2.2 AA pide 24 px como mínimo).

## Estado de los cambios

- **Aplicados (18/11/2026):** E1, E6, E7 y E9. El plugin del prototipo usa ahora verde #15803A, verde de texto #116530, rojo #B42318 y naranja #B4520F; todos los textos pasan 4.5:1.
- **Pendientes:** E2, E3, E4 y E8 se deciden con lo que salga de la prueba con usuarios. E5, E10, E11 y E12 quedan para la siguiente versión.
