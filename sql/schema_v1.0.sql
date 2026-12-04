-- =====================================================================
-- TEPABUS · schema_v1.0.sql · Equipo 9 · 30-11-2026
-- Motor: SQLite >= 3.37 (tablas STRICT). Probado con SQLite 3.45.1.
-- Uso en una base NUEVA:   sqlite3 tepabus.db ".read schema_v1.0.sql"
-- La aplicacion debe ejecutar PRAGMA foreign_keys=ON en cada conexion.
-- Cambios contra tepabus_core.sql (B1 v1.0, 27-10-2026), ver DDS 2.3:
--   * Se retiran Universidad y Estudiante: la consulta v1 no pide cuenta
--     (DEC-05, RNF-03). Reporte queda anonimo.
--   * Se retira la ocupacion de Camion: el chofer no usa el celular (DEC-06).
--   * Ruta gana codigo (C01/01...) y el sentido 'circuito'.
--   * Reporte: folio REP-AAAA-NNNN, motivo, mensaje 10..500 (RF-04).
--   * Nueva tabla EmisorGPS: un token (hash SHA-256) por unidad (RF-08).
--   * Vista UltimaPosicionEstado: regla de 60 s (RF-02, RF-03).
-- IDs de tabla: TB-01 Ruta ... TB-10 EmisorGPS (DDS 4.2).
-- Datos de ejemplo sinteticos: paradas reales de Tepatitlan (OpenStreetMap),
-- horarios, unidad y tarifa de ejemplo. No es una tarifa oficial.
-- =====================================================================
PRAGMA foreign_keys = ON;
BEGIN TRANSACTION;

-- TB-01 Ruta: recorrido publicado en un sentido.
CREATE TABLE Ruta (
 idRuta    INTEGER PRIMARY KEY,
 codigo    TEXT NOT NULL UNIQUE CHECK(length(trim(codigo)) BETWEEN 2 AND 10),
 nombre    TEXT NOT NULL CHECK(length(trim(nombre)) BETWEEN 1 AND 100),
 recorrido TEXT NOT NULL CHECK(length(trim(recorrido)) > 0),
 sentido   TEXT NOT NULL CHECK(sentido IN ('ida','regreso','circuito')),
 activa    INTEGER NOT NULL DEFAULT 0 CHECK(activa IN (0,1))
) STRICT;

-- TB-02 Parada: punto fisico autorizado.
CREATE TABLE Parada (
 idParada INTEGER PRIMARY KEY,
 nombre   TEXT NOT NULL CHECK(length(trim(nombre)) BETWEEN 1 AND 100),
 latitud  REAL NOT NULL CHECK(latitud BETWEEN -90 AND 90),
 longitud REAL NOT NULL CHECK(longitud BETWEEN -180 AND 180)
) STRICT;

-- TB-03 RutaParada: orden de cada parada dentro de la ruta.
CREATE TABLE RutaParada (
 idRuta   INTEGER NOT NULL REFERENCES Ruta(idRuta),
 idParada INTEGER NOT NULL REFERENCES Parada(idParada),
 orden    INTEGER NOT NULL CHECK(orden > 0),
 PRIMARY KEY(idRuta,idParada),
 UNIQUE(idRuta,orden)
) STRICT;

-- TB-04 Camion: unidad y su ruta actual. Sin ocupacion (DEC-06).
CREATE TABLE Camion (
 idCamion     INTEGER PRIMARY KEY,
 numeroUnidad TEXT NOT NULL UNIQUE CHECK(length(trim(numeroUnidad)) BETWEEN 1 AND 15),
 idRuta       INTEGER NOT NULL REFERENCES Ruta(idRuta)
) STRICT;

-- TB-05 Horario: paso semanal programado en una parada de la ruta.
CREATE TABLE Horario (
 idHorario    INTEGER PRIMARY KEY,
 idRuta       INTEGER NOT NULL,
 idParada     INTEGER NOT NULL,
 dia          TEXT NOT NULL CHECK(dia IN
  ('lunes','martes','miercoles','jueves','viernes','sabado','domingo')),
 horaPrevista TEXT NOT NULL CHECK(
  length(horaPrevista)=8 AND
  horaPrevista GLOB '[0-2][0-9]:[0-5][0-9]:[0-5][0-9]' AND
  substr(horaPrevista,1,2) BETWEEN '00' AND '23'),
 FOREIGN KEY(idRuta,idParada) REFERENCES RutaParada(idRuta,idParada),
 UNIQUE(idRuta,idParada,dia,horaPrevista)
) STRICT;

-- TB-06 PosicionGPS: muestra enviada por el emisor de la unidad.
CREATE TABLE PosicionGPS (
 idPosicion   INTEGER PRIMARY KEY,
 idCamion     INTEGER NOT NULL REFERENCES Camion(idCamion),
 registradaEn INTEGER NOT NULL CHECK(registradaEn >= 0),
 latitud      REAL NOT NULL CHECK(latitud BETWEEN -90 AND 90),
 longitud     REAL NOT NULL CHECK(longitud BETWEEN -180 AND 180),
 precisionM   REAL NOT NULL CHECK(precisionM >= 0),
 velocidadKmh REAL CHECK(velocidadKmh >= 0),
 UNIQUE(idCamion,registradaEn)
) STRICT;

-- TB-07 EstimacionLlegada: ETA vigente por unidad y parada.
CREATE TABLE EstimacionLlegada (
 idCamion       INTEGER NOT NULL REFERENCES Camion(idCamion),
 idParada       INTEGER NOT NULL REFERENCES Parada(idParada),
 calculadaEn    INTEGER NOT NULL CHECK(calculadaEn >= 0),
 llegadaEn      INTEGER NOT NULL CHECK(llegadaEn >= calculadaEn),
 minutosRetraso INTEGER CHECK(minutosRetraso >= 0),
 PRIMARY KEY(idCamion,idParada)
) STRICT;

-- TB-08 Reporte: queja o sugerencia anonima con folio (RF-04).
CREATE TABLE Reporte (
 idReporte    INTEGER PRIMARY KEY,
 idRuta       INTEGER REFERENCES Ruta(idRuta),
 idCamion     INTEGER REFERENCES Camion(idCamion),
 tipo         TEXT NOT NULL CHECK(tipo IN ('queja','sugerencia')),
 motivo       TEXT CHECK(motivo IN ('no-paso','retraso','no-paro','manejo',
                'trato','cobro','unidad','otro')),
 mensaje      TEXT NOT NULL CHECK(length(trim(mensaje)) BETWEEN 10 AND 500),
 estado       TEXT NOT NULL DEFAULT 'recibido'
                CHECK(estado IN ('recibido','en_revision','cerrado')),
 creadoEn     INTEGER NOT NULL CHECK(creadoEn >= 0),
 respuesta    TEXT CHECK(respuesta IS NULL OR length(trim(respuesta)) > 0),
 respondidoEn INTEGER CHECK(respondidoEn >= creadoEn),
 folio        TEXT GENERATED ALWAYS AS
   ('REP-' || strftime('%Y', creadoEn, 'unixepoch') || '-' || printf('%04d', idReporte)) VIRTUAL,
 CHECK(tipo = 'queja' OR motivo IS NULL),
 CHECK((respuesta IS NULL) = (respondidoEn IS NULL)),
 CHECK(estado <> 'cerrado' OR respuesta IS NOT NULL)
) STRICT;

-- TB-09 TarifaEstudiantil: importe con fuente y vigencia [desde, hasta).
CREATE TABLE TarifaEstudiantil (
 idTarifa      INTEGER PRIMARY KEY,
 idRuta        INTEGER NOT NULL REFERENCES Ruta(idRuta),
 montoCentavos INTEGER NOT NULL CHECK(montoCentavos >= 0),
 moneda        TEXT NOT NULL DEFAULT 'MXN' CHECK(moneda = 'MXN'),
 requisitos    TEXT NOT NULL CHECK(length(trim(requisitos)) > 0),
 fuente        TEXT NOT NULL CHECK(length(trim(fuente)) > 0),
 vigenteDesde  INTEGER NOT NULL CHECK(vigenteDesde >= 0),
 vigenteHasta  INTEGER CHECK(vigenteHasta > vigenteDesde),
 UNIQUE(idRuta,vigenteDesde)
) STRICT;

-- TB-10 EmisorGPS: credencial de cada telefono fijo en una unidad (RF-08).
-- Se guarda solo el hash SHA-256 del token, nunca el token.
CREATE TABLE EmisorGPS (
 idEmisor        INTEGER PRIMARY KEY,
 idCamion        INTEGER NOT NULL UNIQUE REFERENCES Camion(idCamion),
 tokenHash       TEXT NOT NULL UNIQUE
                   CHECK(length(tokenHash) = 64 AND tokenHash NOT GLOB '*[^0-9a-f]*'),
 activo          INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1)),
 altaEn          INTEGER NOT NULL CHECK(altaEn >= 0),
 ultimaMuestraEn INTEGER CHECK(ultimaMuestraEn >= altaEn)
) STRICT;

-- ---------- Reglas de negocio (triggers) ----------
-- Una ruta se crea en borrador y solo se activa con al menos dos paradas.
CREATE TRIGGER ruta_insertar_borrador BEFORE INSERT ON Ruta
WHEN NEW.activa = 1 BEGIN
 SELECT RAISE(ABORT,'Crear ruta en borrador y luego activar'); END;
CREATE TRIGGER ruta_activar BEFORE UPDATE OF activa ON Ruta
WHEN NEW.activa = 1 AND
 (SELECT count(*) FROM RutaParada WHERE idRuta = NEW.idRuta) < 2 BEGIN
 SELECT RAISE(ABORT,'Ruta activa requiere dos paradas'); END;
CREATE TRIGGER ruta_no_cambiar_sentido BEFORE UPDATE OF sentido ON Ruta
WHEN OLD.activa = 1 AND NEW.sentido <> OLD.sentido BEGIN
 SELECT RAISE(ABORT,'Desactivar ruta antes de cambiar sentido'); END;
CREATE TRIGGER ruta_parada_no_borrar BEFORE DELETE ON RutaParada
WHEN (SELECT activa FROM Ruta WHERE idRuta = OLD.idRuta) = 1 AND
 (SELECT count(*) FROM RutaParada WHERE idRuta = OLD.idRuta) <= 2 BEGIN
 SELECT RAISE(ABORT,'Desactivar ruta antes de quitar parada'); END;
CREATE TRIGGER ruta_parada_clave_inmutable BEFORE UPDATE OF idRuta,idParada ON RutaParada
BEGIN
 SELECT RAISE(ABORT,'Reemplazar relacion mediante DELETE e INSERT'); END;

-- Un camion solo se asigna a una ruta publicada.
CREATE TRIGGER camion_ruta_insert BEFORE INSERT ON Camion
WHEN (SELECT activa FROM Ruta WHERE idRuta = NEW.idRuta) = 0 BEGIN
 SELECT RAISE(ABORT,'Asignar una ruta activa'); END;
CREATE TRIGGER camion_ruta_update BEFORE UPDATE OF idRuta ON Camion
WHEN (SELECT activa FROM Ruta WHERE idRuta = NEW.idRuta) = 0 BEGIN
 SELECT RAISE(ABORT,'Asignar una ruta activa'); END;

-- La ETA solo existe para paradas de la ruta actual del camion.
CREATE TRIGGER eta_ruta_insert BEFORE INSERT ON EstimacionLlegada
WHEN NOT EXISTS(SELECT 1 FROM Camion c JOIN RutaParada rp ON rp.idRuta = c.idRuta
 WHERE c.idCamion = NEW.idCamion AND rp.idParada = NEW.idParada) BEGIN
 SELECT RAISE(ABORT,'Parada ajena a ruta del camion'); END;
CREATE TRIGGER eta_ruta_update BEFORE UPDATE ON EstimacionLlegada
WHEN NOT EXISTS(SELECT 1 FROM Camion c JOIN RutaParada rp ON rp.idRuta = c.idRuta
 WHERE c.idCamion = NEW.idCamion AND rp.idParada = NEW.idParada) BEGIN
 SELECT RAISE(ABORT,'Parada ajena a ruta del camion'); END;
CREATE TRIGGER eta_limpiar_reasignacion AFTER UPDATE OF idRuta ON Camion
WHEN NEW.idRuta <> OLD.idRuta BEGIN
 DELETE FROM EstimacionLlegada WHERE idCamion = NEW.idCamion; END;
CREATE TRIGGER eta_limpiar_parada AFTER DELETE ON RutaParada BEGIN
 DELETE FROM EstimacionLlegada WHERE idParada = OLD.idParada AND
  idCamion IN (SELECT idCamion FROM Camion WHERE idRuta = OLD.idRuta); END;

-- Una sola tarifa vigente por ruta: intervalos [desde,hasta) sin traslape.
CREATE TRIGGER tarifa_no_solapar_insert BEFORE INSERT ON TarifaEstudiantil
WHEN EXISTS(SELECT 1 FROM TarifaEstudiantil t WHERE t.idRuta = NEW.idRuta
 AND NEW.vigenteDesde < COALESCE(t.vigenteHasta, 9223372036854775807)
 AND t.vigenteDesde < COALESCE(NEW.vigenteHasta, 9223372036854775807)) BEGIN
 SELECT RAISE(ABORT,'Vigencias de tarifa superpuestas'); END;
CREATE TRIGGER tarifa_no_solapar_update BEFORE UPDATE ON TarifaEstudiantil
WHEN EXISTS(SELECT 1 FROM TarifaEstudiantil t
 WHERE t.idTarifa <> OLD.idTarifa AND t.idRuta = NEW.idRuta
 AND NEW.vigenteDesde < COALESCE(t.vigenteHasta, 9223372036854775807)
 AND t.vigenteDesde < COALESCE(NEW.vigenteHasta, 9223372036854775807)) BEGIN
 SELECT RAISE(ABORT,'Vigencias de tarifa superpuestas'); END;

-- La muestra GPS solo se acepta de un emisor activo de esa unidad.
CREATE TRIGGER gps_requiere_emisor BEFORE INSERT ON PosicionGPS
WHEN NOT EXISTS(SELECT 1 FROM EmisorGPS e
 WHERE e.idCamion = NEW.idCamion AND e.activo = 1) BEGIN
 SELECT RAISE(ABORT,'Unidad sin emisor GPS activo'); END;
CREATE TRIGGER gps_marcar_emisor AFTER INSERT ON PosicionGPS BEGIN
 UPDATE EmisorGPS SET ultimaMuestraEn = max(COALESCE(ultimaMuestraEn,0), NEW.registradaEn)
 WHERE idCamion = NEW.idCamion AND NEW.registradaEn >= altaEn; END;

-- Un reporte solo avanza: recibido -> en_revision -> cerrado.
CREATE TRIGGER reporte_no_retroceder BEFORE UPDATE OF estado ON Reporte
WHEN (OLD.estado = 'cerrado' AND NEW.estado <> 'cerrado')
  OR (OLD.estado = 'en_revision' AND NEW.estado = 'recibido') BEGIN
 SELECT RAISE(ABORT,'El estado del reporte no puede retroceder'); END;

-- ---------- Indices ----------
CREATE INDEX idx_posicion_camion_fecha ON PosicionGPS(idCamion, registradaEn DESC);
CREATE INDEX idx_horario_consulta ON Horario(idRuta, idParada, dia);
CREATE INDEX idx_reporte_estado ON Reporte(estado, creadoEn);

-- ---------- Vistas ----------
CREATE VIEW UltimaPosicion AS
SELECT p.* FROM PosicionGPS p
WHERE p.registradaEn = (SELECT max(p2.registradaEn) FROM PosicionGPS p2
                        WHERE p2.idCamion = p.idCamion);

-- RF-02 / RF-03: con mas de 60 s la posicion se marca desactualizada y no se publica ETA.
CREATE VIEW UltimaPosicionEstado AS
SELECT u.*,
 CAST(strftime('%s','now') AS INTEGER) - u.registradaEn AS antiguedadSeg,
 CASE WHEN CAST(strftime('%s','now') AS INTEGER) - u.registradaEn <= 60
      THEN 'vigente' ELSE 'desactualizada' END AS estadoSenal
FROM UltimaPosicion u;

CREATE VIEW EstimacionConsulta AS
SELECT e.*, CAST((e.llegadaEn - e.calculadaEn + 59) / 60 AS INTEGER) AS minutosEstimados
FROM EstimacionLlegada e;

-- ---------- Datos de ejemplo (sinteticos) ----------
-- Ruta C01/01 Centro - CUAltos (circuito) con paradas reales de OpenStreetMap.
INSERT INTO Ruta VALUES (1,'C01/01','Centro – CUAltos',
 'Centro - Preparatoria Regional - CUAltos - Hospital Regional - Centro','circuito',0);
INSERT INTO Parada VALUES
 (10,'Centro (Plaza de Armas)',20.81493,-102.75882),
 (11,'Preparatoria Regional',20.81977,-102.76729),
 (12,'Perpetuo Socorro',20.83038,-102.76791),
 (13,'CUAltos',20.84272,-102.78570),
 (14,'Hacienda Popotes',20.82632,-102.78918),
 (15,'Hospital Regional',20.81133,-102.78038),
 (16,'Unidad Deportiva Hidalgo',20.81636,-102.76728);
INSERT INTO RutaParada VALUES
 (1,10,1),(1,11,2),(1,12,3),(1,13,4),(1,14,5),(1,15,6),(1,16,7);
UPDATE Ruta SET activa = 1 WHERE idRuta = 1;
INSERT INTO Camion VALUES (101,'101',1);
-- Token de ejemplo: 'token-demo-unidad-101' (solo para pruebas locales).
INSERT INTO EmisorGPS (idEmisor,idCamion,tokenHash,activo,altaEn) VALUES
 (1,101,'fb7ce0a15c3e062d814e279c3e013ad89804f6b2a9a7977e22c1eebd5ac075ac',1,1793491200);
INSERT INTO Horario VALUES
 (500,1,11,'lunes','06:54:00'),(501,1,11,'lunes','07:06:00'),(502,1,13,'lunes','07:05:00');
-- 30-11-2026 06:48 hora local (12:48 UTC): la unidad 101 llega a Preparatoria Regional a las 06:54.
INSERT INTO PosicionGPS VALUES (1,101,1796042880,20.81530,-102.76010,8.0,18.0);
INSERT INTO EstimacionLlegada VALUES (101,11,1796042880,1796043240,0);
INSERT INTO TarifaEstudiantil VALUES
 (1,1,500,'MXN','Credencial de estudiante vigente',
  'Dato de ejemplo del prototipo; confirmar con la empresa',1793491200,1798761600);
INSERT INTO Reporte (idReporte,idRuta,idCamion,tipo,motivo,mensaje,creadoEn) VALUES
 (142,1,101,'queja','no-paro','El camion no se detuvo en la parada de la Prepa.',1796042880);
COMMIT;

PRAGMA foreign_key_check;
PRAGMA integrity_check;
SELECT folio, estado FROM Reporte;
SELECT idCamion, idParada, minutosEstimados FROM EstimacionConsulta;
