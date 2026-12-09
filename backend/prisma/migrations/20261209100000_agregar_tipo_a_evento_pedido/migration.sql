-- Avisos del repartidor en el historial del pedido («voy en camino», «ya llegué»).
-- No son cambios de estado: se distinguen con `tipo`. Los eventos existentes
-- quedan con `tipo` nulo (transición de estado normal); no se toca ningún dato.
CREATE TYPE "TipoEventoPedido" AS ENUM ('AVISO_EN_CAMINO', 'AVISO_LLEGADA');

ALTER TABLE "eventos_pedido" ADD COLUMN "tipo" "TipoEventoPedido";

-- Para el límite contra repeticiones: avisos de un repartidor por tipo y fecha.
CREATE INDEX "eventos_pedido_actorId_tipo_creadoEn_idx" ON "eventos_pedido"("actorId", "tipo", "creadoEn");
