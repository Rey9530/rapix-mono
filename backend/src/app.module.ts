import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { esquemaValidacionEnv } from './config/esquema-validacion.js';
import { CompuertaSalienteModulo } from './comun/compuerta-saliente/compuerta-saliente.modulo.js';
import { JwtAutenticacionGuardia } from './comun/guardias/jwt-autenticacion.guardia.js';
import { RolesGuardia } from './comun/guardias/roles.guardia.js';
import { PrismaModulo } from './prisma/prisma.modulo.js';
import { RedisModulo } from './redis/redis.modulo.js';
import { SaludModulo } from './modulos/salud/salud.modulo.js';
import { AutenticacionModulo } from './modulos/autenticacion/autenticacion.modulo.js';
import { UsuariosModulo } from './modulos/usuarios/usuarios.modulo.js';
import { ZonasModulo } from './modulos/zonas/zonas.modulo.js';
import { RepartidoresModulo } from './modulos/repartidores/repartidores.modulo.js';
import { ArchivosModulo } from './modulos/archivos/archivos.modulo.js';
import { BilleteraModulo } from './modulos/billetera/billetera.modulo.js';
import { PedidosModulo } from './modulos/pedidos/pedidos.modulo.js';
import { VendedoresModulo } from './modulos/vendedores/vendedores.modulo.js';
import { CuentasBancariasModulo } from './modulos/cuentas-bancarias/cuentas-bancarias.modulo.js';
import { LocalesModulo } from './modulos/locales/locales.modulo.js';
import { PaquetesRecargadosModulo } from './modulos/paquetes-recargados/paquetes-recargados.modulo.js';
import { ReglasTarifaModulo } from './modulos/reglas-tarifa/reglas-tarifa.modulo.js';
import { ReportesModulo } from './modulos/reportes/reportes.modulo.js';
import { AuditoriaModulo } from './modulos/auditoria/auditoria.modulo.js';
import { CierresFinancierosModulo } from './modulos/cierres-financieros/cierres-financieros.modulo.js';
import { NotificacionesModulo } from './modulos/notificaciones/notificaciones.modulo.js';
import { MapasModulo } from './modulos/mapas/mapas.modulo.js';
import { WhatsappModulo } from './modulos/whatsapp/whatsapp.modulo.js';
import { ConfirmacionEntregaModulo } from './modulos/confirmacion-entrega/confirmacion-entrega.modulo.js';
import { ConfiguracionModulo } from './modulos/configuracion/configuracion.modulo.js';
import { CoordinacionEntregaModulo } from './modulos/coordinacion-entrega/coordinacion-entrega.modulo.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: esquemaValidacionEnv,
      validationOptions: { allowUnknown: true, abortEarly: false },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: Number(process.env.THROTTLE_TTL ?? 60) * 1000,
        limit: Number(process.env.THROTTLE_LIMIT ?? 100),
      },
    ]),
    EventEmitterModule.forRoot({ wildcard: true, maxListeners: 20 }),
    ScheduleModule.forRoot(),
    CompuertaSalienteModulo,
    PrismaModulo,
    RedisModulo,
    ArchivosModulo,
    AuditoriaModulo,
    SaludModulo,
    AutenticacionModulo,
    RepartidoresModulo,
    UsuariosModulo,
    ZonasModulo,
    CuentasBancariasModulo,
    LocalesModulo,
    PaquetesRecargadosModulo,
    ReglasTarifaModulo,
    PedidosModulo,
    VendedoresModulo,
    BilleteraModulo,
    CierresFinancierosModulo,
    NotificacionesModulo,
    MapasModulo,
    ReportesModulo,
    WhatsappModulo,
    ConfirmacionEntregaModulo,
    CoordinacionEntregaModulo,
    ConfiguracionModulo,
  ],
  providers: [
    // Orden: Throttler primero, JWT, luego Roles.
    // @Publico() evita la autenticación; Throttler corre para todos los endpoints.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAutenticacionGuardia },
    { provide: APP_GUARD, useClass: RolesGuardia },
  ],
})
export class AppModule {}
