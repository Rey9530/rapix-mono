import { Module } from '@nestjs/common';
import { ZonasModulo } from '../zonas/zonas.modulo.js';
import { LocalesControlador } from './locales.controlador.js';
import { LocalesServicio } from './locales.servicio.js';

@Module({
  imports: [ZonasModulo],
  controllers: [LocalesControlador],
  providers: [LocalesServicio],
  exports: [LocalesServicio],
})
export class LocalesModulo {}
