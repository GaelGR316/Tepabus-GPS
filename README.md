# Tepabus · Equipo 9 · DDS IEEE 1016 v1.0
Web móvil para que estudiantes de Tepatitlán sepan cuándo pasa su camión urbano y cuándo salir de casa. Piloto con 1 a 3 unidades en Tepatitlán. Equipo: Gael Gómez Rivera y Jesús González de la Torre (IL372, 2026B).
**Probar la base de datos:** `python sql/probar_schema.py` (crea `schema_v1.0.sql` en una base nueva y corre 30 pruebas; solo Python 3).
**Abrir la web:** `python -m http.server 8123 --directory web` y entra a http://localhost:8123 (emisor GPS: /emisor.html).
**Pruebas de la web:** `cd web && node --test` (Node 18+; 10 pruebas del cálculo de llegadas).
**Documentos:** `docs/` (DDS, ERS v1.0, matriz P07, Kanban, paquetes B1 y B2, actas) · variables en `docs/ENTORNO.md`.
**Diagramas:** `uml/` (Mermaid editable + PNG) · **SQL:** `sql/` · **Figma:** `figma-links/README.md`.
**Sprint 1 (por dónde empezar):** DDS §8.1 y §8.2 — API Express sobre `sql/schema_v1.0.sql`, luego HU-09 → HU-01 → HU-05 → HU-04 → HU-03.
Los IDs (RF-, HU-, CL-, TB-, UI-, TEST-) son los mismos en el DDS, la matriz, el SQL y el código.
Licencia MIT (código del equipo); Leaflet BSD-2 en `web/vendor/leaflet/LICENSE`; mapas © Esri y colaboradores de OpenStreetMap.
