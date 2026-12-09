-- Reactiva pedidos de la COPIA LOCAL y los asigna al rider de prueba para poder
-- probar las rutas de recogida y de entrega (R2) y la foto de entrega (R1).
--
--   · Entregas: todos los pedidos reales con coordenadas de destino -> EN_REPARTO,
--     más 2 sin coordenadas (la mayoría de los pedidos reales no las tiene)
--     para probar cómo se muestran los que no entran en la ruta.
--   · Recogidas: 6 pedidos de vendedores distintos (con origen distinto) -> ASIGNADO.
--
-- No contiene datos reales: los pedidos se eligen por criterio, no por valor.
-- Solo se puede ejecutar contra la base local `rapix_dic`.
--
-- Uso:
--   docker exec -i rapix-dic-postgres-1 psql -U postgres -d rapix_dic -v ON_ERROR_STOP=1 \
--     < entorno-local/sql/preparar-rutas-prueba.sql
\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_database() <> 'rapix_dic' THEN
    RAISE EXCEPTION 'Este script solo se ejecuta contra la copia local rapix_dic (actual: %)', current_database();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE email = 'rider.prueba@example.com') THEN
    RAISE EXCEPTION 'Falta el rider de prueba (rider.prueba@example.com)';
  END IF;
END $$;

BEGIN;

CREATE TEMP TABLE _rider ON COMMIT DROP AS
SELECT r.id AS perfil_id, u.id AS usuario_id
FROM perfiles_repartidor r
JOIN usuarios u ON u.id = r."usuarioId"
WHERE u.email = 'rider.prueba@example.com';

-- Pedidos de las cuentas de prueba: no se tocan.
CREATE TEMP TABLE _de_prueba ON COMMIT DROP AS
SELECT p.id
FROM pedidos p
JOIN perfiles_vendedor v ON v.id = p."vendedorId"
JOIN usuarios u ON u.id = v."usuarioId"
WHERE u.email LIKE '%.prueba@example.com';

CREATE TEMP TABLE _entregas ON COMMIT DROP AS
SELECT p.id
FROM pedidos p
WHERE p."latitudDestino" IS NOT NULL
  AND p."longitudDestino" IS NOT NULL
  AND p.id NOT IN (SELECT id FROM _de_prueba);

CREATE TEMP TABLE _recogidas ON COMMIT DROP AS
SELECT id
FROM (
  SELECT DISTINCT ON (p."vendedorId") p.id, p."creadoEn"
  FROM pedidos p
  WHERE p.id NOT IN (SELECT id FROM _entregas)
    AND p.id NOT IN (SELECT id FROM _de_prueba)
    AND p.estado IN ('CANCELADO', 'ENTREGADO')
  ORDER BY p."vendedorId", (p.estado = 'CANCELADO') DESC, p."creadoEn" DESC
) candidatos
ORDER BY "creadoEn" DESC
LIMIT 6;

-- Entregas sin coordenadas de destino: no entran en la ruta del mapa.
INSERT INTO _entregas
SELECT p.id
FROM pedidos p
WHERE (p."latitudDestino" IS NULL OR p."longitudDestino" IS NULL)
  AND p.estado = 'ENTREGADO'
  AND p.id NOT IN (SELECT id FROM _de_prueba)
  AND p.id NOT IN (SELECT id FROM _recogidas)
ORDER BY p."creadoEn" DESC
LIMIT 2;

-- Un pedido reactivado no puede conservar su comprobante: la entrega se repetirá.
DELETE FROM comprobantes_entrega
WHERE "pedidoId" IN (SELECT id FROM _entregas UNION SELECT id FROM _recogidas);

UPDATE pedidos p SET
  estado = 'EN_REPARTO',
  "repartidorRecogidaId" = COALESCE(p."repartidorRecogidaId", (SELECT perfil_id FROM _rider)),
  "repartidorEntregaId" = (SELECT perfil_id FROM _rider),
  "programadoPara" = (now() AT TIME ZONE 'utc'),
  "recogidoEn" = (now() AT TIME ZONE 'utc') - interval '3 hours',
  "enIntercambioEn" = (now() AT TIME ZONE 'utc') - interval '2 hours',
  "entregadoEn" = NULL,
  "canceladoEn" = NULL,
  "motivoCancelado" = NULL,
  "motivoFallo" = NULL,
  "depositoId" = NULL,
  "actualizadoEn" = (now() AT TIME ZONE 'utc')
WHERE p.id IN (SELECT id FROM _entregas);

UPDATE pedidos p SET
  estado = 'ASIGNADO',
  "repartidorRecogidaId" = (SELECT perfil_id FROM _rider),
  "repartidorEntregaId" = NULL,
  "programadoPara" = (now() AT TIME ZONE 'utc'),
  "recogidoEn" = NULL,
  "enIntercambioEn" = NULL,
  "entregadoEn" = NULL,
  "canceladoEn" = NULL,
  "motivoCancelado" = NULL,
  "motivoFallo" = NULL,
  "depositoId" = NULL,
  "actualizadoEn" = (now() AT TIME ZONE 'utc')
WHERE p.id IN (SELECT id FROM _recogidas);

INSERT INTO eventos_pedido (id, "pedidoId", estado, "actorId", notas, "creadoEn")
SELECT gen_random_uuid()::text, p.id, p.estado, (SELECT usuario_id FROM _rider),
       'Reactivado para pruebas locales', (now() AT TIME ZONE 'utc')
FROM pedidos p
WHERE p.id IN (SELECT id FROM _entregas UNION SELECT id FROM _recogidas);

COMMIT;

-- Resumen (solo códigos de seguimiento y estados).
SELECT p.estado, count(*) AS pedidos, string_agg(p."codigoSeguimiento", ', ' ORDER BY p."codigoSeguimiento") AS codigos
FROM pedidos p
JOIN perfiles_repartidor r ON r.id IN (p."repartidorRecogidaId", p."repartidorEntregaId")
JOIN usuarios u ON u.id = r."usuarioId"
WHERE u.email = 'rider.prueba@example.com'
  AND p.estado IN ('ASIGNADO', 'EN_REPARTO')
GROUP BY p.estado;
