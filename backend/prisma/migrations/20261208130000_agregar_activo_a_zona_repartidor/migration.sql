-- Permite deshabilitar a un repartidor en una zona sin quitarlo de ella:
-- con activo = false no recibe pedidos por asignación automática.
ALTER TABLE "zonas_repartidor" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
