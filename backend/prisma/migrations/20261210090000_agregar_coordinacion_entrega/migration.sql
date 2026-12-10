-- Coordinación de entrega por WhatsApp Cloud API (W1).
-- Solo añade: tablas nuevas, tres columnas opcionales en `pedidos`, una en
-- `perfiles_vendedor` y un valor al enum de eventos. No modifica datos.
--   · pedidos.entregaReprogramadaPara / franjaEntrega / notasCambioEntrega:
--     reprogramación acordada con el destinatario.
--   · perfiles_vendedor.contactoWhatsappAutorizadoEn: declaración del vendedor
--     de que sus clientes aceptan ser contactados. Nulo = no se les escribe.

-- CreateEnum
CREATE TYPE "FranjaEntrega" AS ENUM ('MANANA', 'TARDE');

-- CreateEnum
CREATE TYPE "EstadoCoordinacionEntrega" AS ENUM ('SALUDO_ENVIADO', 'ESPERANDO_UBICACION', 'ESPERANDO_DISPONIBILIDAD', 'ESPERANDO_NUEVA_FECHA', 'CONFIRMANDO_FECHA', 'CONFIRMADA', 'REPROGRAMADA', 'SIN_RESPUESTA', 'NO_CONTACTABLE', 'ESCALADA', 'BAJA');

-- CreateEnum
CREATE TYPE "AutorMensajeCoordinacion" AS ENUM ('BOT', 'DESTINATARIO', 'AGENTE');

-- CreateEnum
CREATE TYPE "TipoMensajeCoordinacion" AS ENUM ('PLANTILLA', 'TEXTO', 'BOTONES', 'SOLICITUD_UBICACION', 'UBICACION', 'OTRO');

-- CreateEnum
CREATE TYPE "EstadoEnvioCoordinacion" AS ENUM ('SIMULADO', 'ENVIADO', 'ENTREGADO', 'LEIDO', 'FALLIDO');

-- AlterEnum
ALTER TYPE "TipoEventoPedido" ADD VALUE 'ENTREGA_REPROGRAMADA';

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "entregaReprogramadaPara" DATE,
ADD COLUMN     "franjaEntrega" "FranjaEntrega",
ADD COLUMN     "notasCambioEntrega" TEXT;

-- AlterTable
ALTER TABLE "perfiles_vendedor" ADD COLUMN     "contactoWhatsappAutorizadoEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "coordinacion_entrega_hilos" (
    "id" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "nombreDestinatario" TEXT NOT NULL,
    "idUsuarioWa" TEXT,
    "estado" "EstadoCoordinacionEntrega" NOT NULL DEFAULT 'SALUDO_ENVIADO',
    "cerradoEn" TIMESTAMP(3),
    "ventanaHasta" TIMESTAMP(3),
    "recordatorioEn" TIMESTAMP(3),
    "recordatorioEnviadoEn" TIMESTAMP(3),
    "cierreEn" TIMESTAMP(3),
    "disponibilidadConfirmada" BOOLEAN NOT NULL DEFAULT false,
    "repreguntas" INTEGER NOT NULL DEFAULT 0,
    "fechaPropuesta" DATE,
    "franjaPropuesta" "FranjaEntrega",
    "resumenCambio" TEXT,
    "motivoEscalada" TEXT,
    "bloqueadoHasta" TIMESTAMP(3),
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "coordinacion_entrega_hilos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coordinacion_entrega_paquetes" (
    "id" TEXT NOT NULL,
    "hiloId" TEXT NOT NULL,
    "pedidoId" TEXT NOT NULL,
    "estado" "EstadoCoordinacionEntrega" NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coordinacion_entrega_paquetes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coordinacion_entrega_mensajes" (
    "id" TEXT NOT NULL,
    "hiloId" TEXT NOT NULL,
    "direccion" "DireccionMensajeWhatsapp" NOT NULL,
    "autor" "AutorMensajeCoordinacion" NOT NULL,
    "tipo" "TipoMensajeCoordinacion" NOT NULL,
    "texto" TEXT NOT NULL,
    "plantilla" TEXT,
    "latitud" DOUBLE PRECISION,
    "longitud" DOUBLE PRECISION,
    "waId" TEXT,
    "claveIdempotencia" TEXT,
    "estadoEnvio" "EstadoEnvioCoordinacion",
    "errorEnvio" TEXT,
    "intencion" TEXT,
    "procesadoEn" TIMESTAMP(3),
    "agenteId" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coordinacion_entrega_mensajes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bajas_whatsapp" (
    "id" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "registradaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revertidaEn" TIMESTAMP(3),
    "revertidaPorId" TEXT,

    CONSTRAINT "bajas_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "coordinacion_entrega_hilos_telefono_cerradoEn_idx" ON "coordinacion_entrega_hilos"("telefono", "cerradoEn");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_hilos_idUsuarioWa_idx" ON "coordinacion_entrega_hilos"("idUsuarioWa");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_hilos_estado_actualizadoEn_idx" ON "coordinacion_entrega_hilos"("estado", "actualizadoEn");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_hilos_cerradoEn_recordatorioEn_idx" ON "coordinacion_entrega_hilos"("cerradoEn", "recordatorioEn");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_hilos_cerradoEn_cierreEn_idx" ON "coordinacion_entrega_hilos"("cerradoEn", "cierreEn");

-- CreateIndex
CREATE UNIQUE INDEX "coordinacion_entrega_paquetes_pedidoId_key" ON "coordinacion_entrega_paquetes"("pedidoId");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_paquetes_hiloId_idx" ON "coordinacion_entrega_paquetes"("hiloId");

-- CreateIndex
CREATE UNIQUE INDEX "coordinacion_entrega_mensajes_waId_key" ON "coordinacion_entrega_mensajes"("waId");

-- CreateIndex
CREATE UNIQUE INDEX "coordinacion_entrega_mensajes_claveIdempotencia_key" ON "coordinacion_entrega_mensajes"("claveIdempotencia");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_mensajes_hiloId_creadoEn_idx" ON "coordinacion_entrega_mensajes"("hiloId", "creadoEn");

-- CreateIndex
CREATE INDEX "coordinacion_entrega_mensajes_hiloId_direccion_procesadoEn_idx" ON "coordinacion_entrega_mensajes"("hiloId", "direccion", "procesadoEn");

-- CreateIndex
CREATE UNIQUE INDEX "bajas_whatsapp_telefono_key" ON "bajas_whatsapp"("telefono");

-- AddForeignKey
ALTER TABLE "coordinacion_entrega_paquetes" ADD CONSTRAINT "coordinacion_entrega_paquetes_hiloId_fkey" FOREIGN KEY ("hiloId") REFERENCES "coordinacion_entrega_hilos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coordinacion_entrega_paquetes" ADD CONSTRAINT "coordinacion_entrega_paquetes_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coordinacion_entrega_mensajes" ADD CONSTRAINT "coordinacion_entrega_mensajes_hiloId_fkey" FOREIGN KEY ("hiloId") REFERENCES "coordinacion_entrega_hilos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

