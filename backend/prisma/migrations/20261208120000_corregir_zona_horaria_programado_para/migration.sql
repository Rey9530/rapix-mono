-- Corrige la fecha programada de los pedidos creados desde las apps.
--
-- Las apps envían la fecha elegida sin zona horaria (medianoche del día) y el
-- backend la convertía con la zona del servidor (UTC), de modo que «16 de
-- noviembre» quedaba guardado como 16-nov 00:00 UTC, es decir, 15-nov 18:00
-- en El Salvador: seis horas antes de lo que eligió el vendedor.
--
-- Desde esta versión el backend interpreta esas fechas como hora de El
-- Salvador (UTC-6). Aquí se alinean las filas ya guardadas: las que caen
-- exactamente en medianoche UTC (la huella de ese defecto) se mueven a la
-- medianoche de El Salvador del mismo día. Solo cambia "programadoPara".
UPDATE "pedidos"
SET "programadoPara" = "programadoPara" + INTERVAL '6 hours'
WHERE "programadoPara" IS NOT NULL
  AND ("programadoPara" AT TIME ZONE 'UTC')::time = TIME '00:00:00';
