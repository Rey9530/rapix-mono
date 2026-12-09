-- Locales (sucursales) de un vendedor. Cada pedido sale de un local.

CREATE TABLE "locales" (
    "id" TEXT NOT NULL,
    "vendedorId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "latitud" DOUBLE PRECISION NOT NULL,
    "longitud" DOUBLE PRECISION NOT NULL,
    "esPrincipal" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locales_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "locales_vendedorId_activo_idx" ON "locales"("vendedorId", "activo");

ALTER TABLE "locales" ADD CONSTRAINT "locales_vendedorId_fkey"
    FOREIGN KEY ("vendedorId") REFERENCES "perfiles_vendedor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "pedidos" ADD COLUMN "localId" TEXT;

CREATE INDEX "pedidos_localId_idx" ON "pedidos"("localId");

ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_localId_fkey"
    FOREIGN KEY ("localId") REFERENCES "locales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Datos: el domicilio actual de cada vendedor pasa a ser su primer local
-- (principal). `gen_random_uuid()` (PostgreSQL 13+) genera UUID v4 válidos,
-- igual que los que crea la aplicación.
INSERT INTO "locales" ("id", "vendedorId", "nombre", "direccion", "latitud", "longitud", "esPrincipal", "activo", "creadoEn", "actualizadoEn")
SELECT gen_random_uuid()::text,
       pv."id",
       'Local principal',
       pv."direccion",
       pv."latitud",
       pv."longitud",
       true,
       true,
       CURRENT_TIMESTAMP,
       CURRENT_TIMESTAMP
  FROM "perfiles_vendedor" pv;

-- Los pedidos que salieron de ese mismo punto quedan enlazados al local.
-- Los que salieron de otro punto (el vendedor se mudó después) conservan su
-- dirección de origen y quedan sin local.
UPDATE "pedidos" p
   SET "localId" = l."id"
  FROM "locales" l
 WHERE l."vendedorId" = p."vendedorId"
   AND abs(p."latitudOrigen" - l."latitud") < 0.0001
   AND abs(p."longitudOrigen" - l."longitud") < 0.0001;
