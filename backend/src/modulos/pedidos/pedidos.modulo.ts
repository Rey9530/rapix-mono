import { Module } from '@nestjs/common';
import { BilleteraModulo } from '../billetera/billetera.modulo.js';
import { LocalesModulo } from '../locales/locales.modulo.js';
import { PaquetesRecargadosModulo } from '../paquetes-recargados/paquetes-recargados.modulo.js';
import { ZonasModulo } from '../zonas/zonas.modulo.js';
import { AsignacionServicio } from './asignacion.servicio.js';
import { CodigoSeguimientoServicio } from './codigo-seguimiento.servicio.js';
import { EscaneoVinetaServicio } from './escaneo-vineta/escaneo-vineta.servicio.js';
import { LectorVinetaServicio } from './escaneo-vineta/lector-vineta.servicio.js';
import { GoogleMapsServicio } from './google-maps.servicio.js';
import { PedidosControlador } from './pedidos.controlador.js';
import { PedidosServicio } from './pedidos.servicio.js';

@Module({
  imports: [
    ZonasModulo,
    PaquetesRecargadosModulo,
    BilleteraModulo,
    LocalesModulo,
  ],
  controllers: [PedidosControlador],
  providers: [
    PedidosServicio,
    AsignacionServicio,
    CodigoSeguimientoServicio,
    GoogleMapsServicio,
    LectorVinetaServicio,
    EscaneoVinetaServicio,
  ],
  exports: [PedidosServicio, GoogleMapsServicio],
})
export class PedidosModulo {}
