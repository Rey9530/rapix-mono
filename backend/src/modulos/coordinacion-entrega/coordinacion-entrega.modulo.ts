import { Module } from '@nestjs/common';
import { NotificacionesModulo } from '../notificaciones/notificaciones.modulo.js';
import { PedidosModulo } from '../pedidos/pedidos.modulo.js';
import { ZonasModulo } from '../zonas/zonas.modulo.js';
import { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import { CoordinacionEntregaAdminServicio } from './coordinacion-entrega-admin.servicio.js';
import { CoordinacionEntregaCronServicio } from './coordinacion-entrega-cron.servicio.js';
import {
  ConsentimientoWhatsappControlador,
  CoordinacionEntregaControlador,
} from './coordinacion-entrega.controlador.js';
import { CoordinacionEntregaListener } from './coordinacion-entrega.listener.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';
import { EfectosCoordinacionServicio } from './efectos-coordinacion.servicio.js';
import { InterpreteCoordinacionServicio } from './interprete-coordinacion.servicio.js';
import { TelegramServicio } from './telegram/telegram.servicio.js';
import { WebhookWhatsappControlador } from './whatsapp-cloud/webhook-whatsapp.controlador.js';
import { WhatsappCloudServicio } from './whatsapp-cloud/whatsapp-cloud.servicio.js';

/**
 * Coordinación de entrega con el destinatario por WhatsApp Cloud API.
 * Ver `README.md` de esta carpeta.
 */
@Module({
  imports: [NotificacionesModulo, PedidosModulo, ZonasModulo],
  controllers: [
    WebhookWhatsappControlador,
    CoordinacionEntregaControlador,
    ConsentimientoWhatsappControlador,
  ],
  providers: [
    WhatsappCloudServicio,
    TelegramServicio,
    AjustesCoordinacionServicio,
    InterpreteCoordinacionServicio,
    EfectosCoordinacionServicio,
    CoordinacionEntregaServicio,
    CoordinacionEntregaAdminServicio,
    CoordinacionEntregaListener,
    CoordinacionEntregaCronServicio,
  ],
})
export class CoordinacionEntregaModulo {}
