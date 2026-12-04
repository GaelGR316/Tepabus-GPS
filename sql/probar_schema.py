# -*- coding: utf-8 -*-
"""
Prueba schema_v1.0.sql en una base NUEVA (en memoria) y comprueba las reglas
de negocio del DDS. Solo usa la biblioteca estandar de Python (sqlite3).

Uso:   python probar_schema.py            (desde la carpeta sql/)
Salida: una linea PASA/FALLA por prueba y el total. Codigo de salida 0 si todo pasa.
Cada prueba lleva el ID TEST-xx de la matriz de trazabilidad (DDS seccion 6).
"""
import pathlib
import sqlite3
import sys
import time

AQUI = pathlib.Path(__file__).resolve().parent
SQL = (AQUI / "schema_v1.0.sql").read_text(encoding="utf-8")

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript(SQL)

resultados = []


def prueba(test_id, nombre, sql, params=(), falla_con=None, espera=None):
    """Ejecuta sql. Si falla_con, debe abortar con ese texto; si espera, compara el resultado."""
    db.execute("SAVEPOINT p")
    try:
        filas = db.execute(sql, params).fetchall()
        if falla_con:
            ok, detalle = False, "se aceptó y debía rechazarse"
        elif espera is not None:
            ok, detalle = filas == espera, f"obtenido {filas}"
        else:
            ok, detalle = True, ""
    except sqlite3.DatabaseError as e:
        ok = bool(falla_con) and falla_con in str(e)
        detalle = str(e)
    db.execute("ROLLBACK TO p")
    db.execute("RELEASE p")
    resultados.append((test_id, nombre, ok, detalle))


ahora = int(time.time())

# --- Integridad general ---
prueba("TEST-00", "integrity_check sin errores", "PRAGMA integrity_check", espera=[("ok",)])
prueba("TEST-00", "foreign_key_check sin filas", "PRAGMA foreign_key_check", espera=[])
prueba("TEST-00", "se crean las 10 tablas TB-01 a TB-10",
       "SELECT count(*) FROM sqlite_master WHERE type='table'", espera=[(10,)])

# --- RF-01 rutas y paradas ordenadas ---
prueba("TEST-01", "paradas de C01/01 en orden de recorrido",
       "SELECT group_concat(idParada) FROM (SELECT idParada FROM RutaParada WHERE idRuta=1 ORDER BY orden)",
       espera=[("10,11,12,13,14,15,16",)])
prueba("TEST-01", "una ruta no se crea activa",
       "INSERT INTO Ruta VALUES(2,'T01/01','Central – IMSS','x','ida',1)", falla_con="borrador")
db.execute("INSERT INTO Ruta VALUES(3,'RT/01','Centro – Tecnológico','x','ida',0)")
db.execute("INSERT INTO RutaParada VALUES(3,10,1)")
prueba("TEST-01", "activar ruta con 1 parada se rechaza",
       "UPDATE Ruta SET activa=1 WHERE idRuta=3", falla_con="dos paradas")
db.execute("INSERT INTO Parada VALUES(99,'Parada fuera de ruta',20.80,-102.70)")
prueba("TEST-01", "orden repetido dentro de la ruta se rechaza",
       "INSERT INTO RutaParada VALUES(1,99,3)", falla_con="RutaParada.idRuta, RutaParada.orden")

# --- RF-02 posicion con vigencia de 60 s ---
prueba("TEST-02", "muestra de hace 20 s queda vigente",
       "INSERT INTO PosicionGPS VALUES(900,101,?,20.82,-102.76,5,18) RETURNING idPosicion", (ahora - 20,),
       espera=[(900,)])
db.execute("INSERT INTO PosicionGPS VALUES(901,101,?,20.82,-102.76,5,18)", (ahora - 20,))
prueba("TEST-02", "vista marca 'vigente' con 20 s",
       "SELECT estadoSenal FROM UltimaPosicionEstado WHERE idCamion=101", espera=[("vigente",)])
db.execute("DELETE FROM PosicionGPS WHERE idPosicion=901")
db.execute("INSERT INTO PosicionGPS VALUES(902,101,?,20.82,-102.76,5,18)", (ahora - 75,))
prueba("TEST-02", "vista marca 'desactualizada' con 75 s",
       "SELECT estadoSenal FROM UltimaPosicionEstado WHERE idCamion=101", espera=[("desactualizada",)])
db.execute("DELETE FROM PosicionGPS WHERE idPosicion=902")

# --- RF-03 ETA solo en paradas de la ruta ---
prueba("TEST-03", "ETA de ejemplo = 6 min (06:48 -> 06:54)",
       "SELECT minutosEstimados FROM EstimacionConsulta WHERE idCamion=101 AND idParada=11", espera=[(6,)])
prueba("TEST-03", "ETA a una parada ajena a la ruta se rechaza",
       "INSERT INTO EstimacionLlegada VALUES(101,99,100,200,NULL)", falla_con="ajena")
prueba("TEST-03", "llegada anterior al cálculo se rechaza",
       "INSERT INTO EstimacionLlegada VALUES(101,12,200,100,NULL)", falla_con="CHECK")

# --- RF-04 reporte con folio ---
prueba("TEST-04", "folio con formato REP-AAAA-NNNN",
       "SELECT folio FROM Reporte WHERE idReporte=142", espera=[("REP-2026-0142",)])
prueba("TEST-04", "mensaje de 5 caracteres se rechaza",
       "INSERT INTO Reporte(tipo,mensaje,creadoEn) VALUES('sugerencia','corto',1)", falla_con="CHECK")
prueba("TEST-04", "sugerencia con motivo se rechaza",
       "INSERT INTO Reporte(tipo,motivo,mensaje,creadoEn) VALUES('sugerencia','retraso','Mensaje de prueba largo',1)",
       falla_con="CHECK")
prueba("TEST-04", "reporte nuevo queda 'recibido'",
       "INSERT INTO Reporte(tipo,mensaje,creadoEn) VALUES('sugerencia','Pongan mas camiones en la tarde',?) RETURNING estado",
       (ahora,), espera=[("recibido",)])
prueba("TEST-04", "cerrar sin respuesta se rechaza",
       "UPDATE Reporte SET estado='cerrado' WHERE idReporte=142", falla_con="CHECK")
db.execute("UPDATE Reporte SET estado='en_revision' WHERE idReporte=142")
prueba("TEST-04", "el estado no retrocede a 'recibido'",
       "UPDATE Reporte SET estado='recibido' WHERE idReporte=142", falla_con="retroceder")

# --- RF-05 tarifa con vigencia ---
prueba("TEST-05", "tarifa con vigencia traslapada se rechaza",
       "INSERT INTO TarifaEstudiantil VALUES(2,1,600,'MXN','Credencial','Ejemplo',1796000000,NULL)",
       falla_con="superpuestas")
prueba("TEST-05", "tarifa vigente el 30/11/2026 = $5.00",
       "SELECT montoCentavos FROM TarifaEstudiantil WHERE idRuta=1 AND 1796042880 >= vigenteDesde "
       "AND 1796042880 < COALESCE(vigenteHasta, 9223372036854775807)", espera=[(500,)])
prueba("TEST-05", "el 02/01/2027 no hay tarifa vigente (UI: «Tarifa por confirmar»)",
       "SELECT count(*) FROM TarifaEstudiantil WHERE idRuta=1 AND 1798848000 >= vigenteDesde "
       "AND 1798848000 < COALESCE(vigenteHasta, 9223372036854775807)", espera=[(0,)])

# --- RF-06 horario y retraso ---
prueba("TEST-06", "hora inválida 25:00 se rechaza",
       "INSERT INTO Horario VALUES(600,1,11,'lunes','25:00:00')", falla_con="CHECK")
prueba("TEST-06", "horario en parada ajena a la ruta se rechaza",
       "INSERT INTO Horario VALUES(601,1,99,'lunes','07:00:00')", falla_con="FOREIGN KEY")
prueba("TEST-06", "retraso negativo se rechaza",
       "UPDATE EstimacionLlegada SET minutosRetraso=-1 WHERE idCamion=101", falla_con="CHECK")

# --- RF-08 ingesta GPS ---
prueba("TEST-08", "muestra duplicada (misma unidad e instante) se rechaza",
       "INSERT INTO PosicionGPS VALUES(903,101,1796042880,20.8,-102.7,5,10)", falla_con="UNIQUE")
db.execute("INSERT INTO Camion VALUES(102,'102',1)")
prueba("TEST-08", "unidad sin emisor activo no puede enviar muestras",
       "INSERT INTO PosicionGPS VALUES(904,102,?,20.8,-102.7,5,10)", (ahora,), falla_con="sin emisor")
prueba("TEST-08", "latitud fuera de rango se rechaza",
       "INSERT INTO PosicionGPS VALUES(905,101,?,120,-102.7,5,10)", (ahora,), falla_con="CHECK")
prueba("TEST-08", "tokenHash que no es SHA-256 se rechaza",
       "INSERT INTO EmisorGPS(idEmisor,idCamion,tokenHash,altaEn) VALUES(2,102,'abc',1)", falla_con="CHECK")

# --- Reasignar un camion borra sus ETA viejas ---
db.execute("INSERT INTO Ruta VALUES(4,'T01/02','IMSS – Central','x','regreso',0)")
db.execute("INSERT INTO RutaParada VALUES(4,10,1),(4,15,2)")
db.execute("UPDATE Ruta SET activa=1 WHERE idRuta=4")
db.execute("UPDATE Camion SET idRuta=4 WHERE idCamion=101")
prueba("TEST-03", "al reasignar la unidad se borran sus ETA anteriores",
       "SELECT count(*) FROM EstimacionLlegada WHERE idCamion=101", espera=[(0,)])

pasan = sum(1 for r in resultados if r[2])
print(f"schema_v1.0.sql · SQLite {sqlite3.sqlite_version} · {time.strftime('%Y-%m-%d %H:%M')}")
for test_id, nombre, ok, detalle in resultados:
    print(f"{'PASA ' if ok else 'FALLA'} {test_id}  {nombre}" + ("" if ok else f"  -> {detalle}"))
print(f"Resultado: {pasan}/{len(resultados)} pruebas pasan")
sys.exit(0 if pasan == len(resultados) else 1)
