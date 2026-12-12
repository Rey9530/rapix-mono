-- Interruptores de la coordinación de entrega (W2).
-- Solo añade: una tabla de una fila y una columna en `perfiles_vendedor`, con
-- todo encendido por defecto, así que nada cambia hasta que un administrador
-- apague algo desde el panel. No modifica datos.
--   · ajustes_coordinacion: fila `global` con whatsappActivo y telegramActivo.
--   · perfiles_vendedor.coordinacionWhatsappActiva: interruptor por vendedor,
--     independiente de contactoWhatsappAutorizadoEn (la declaración del vendedor).

-- CreateTable
CREATE TABLE "ajustes_coordinacion" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "whatsappActivo" BOOLEAN NOT NULL DEFAULT true,
    "telegramActivo" BOOLEAN NOT NULL DEFAULT true,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ajustes_coordinacion_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "perfiles_vendedor" ADD COLUMN     "coordinacionWhatsappActiva" BOOLEAN NOT NULL DEFAULT true;

-- Fila única con todo encendido.
INSERT INTO "ajustes_coordinacion" ("id", "whatsappActivo", "telegramActivo", "actualizadoEn")
VALUES ('global', true, true, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
