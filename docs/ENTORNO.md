# Entorno y credenciales de demo

| Variable | Valor de ejemplo | Para qué |
|---|---|---|
| PORT | 3000 | Puerto de Express (detrás de Caddy en 443) |
| DB_PATH | /data/tepabus.db | Archivo SQLite (permisos 600, LT-01) |
| CORS_ORIGIN | https://tepabus.ejemplo.mx | Origen permitido para la web |
| GPS_RETENCION_DIAS | 7 | Purga de PosicionGPS (DEP-05) |
| SENAL_VIGENTE_SEG | 60 | Umbral de «Sin señal» (RF-02, RF-03) |

**Token de demo (solo local):** unidad 101, token `token-demo-unidad-101`. En la base solo se guarda su hash SHA-256
(`fb7ce0a1…75ac`, ver `sql/schema_v1.0.sql`). En producción cada teléfono emisor recibe un token propio y se da de alta con:

```sql
INSERT INTO EmisorGPS (idCamion, tokenHash, activo, altaEn) VALUES (101, '<sha256 del token>', 1, strftime('%s','now'));
```

**Emisor:** abrir `web/emisor.html` en el teléfono de la unidad; sin servidor configurado trabaja en modo DEMO.
**Versiones:** Node 20 LTS, Python 3.11, SQLite ≥ 3.37.
