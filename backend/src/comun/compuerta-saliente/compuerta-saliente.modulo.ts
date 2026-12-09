import { Global, Module } from '@nestjs/common';
import { CompuertaSalienteServicio } from './compuerta-saliente.servicio.js';

/**
 * Global para que cualquier módulo que envíe mensajes a personas pueda
 * inyectar la compuerta sin importar nada más.
 */
@Global()
@Module({
  providers: [CompuertaSalienteServicio],
  exports: [CompuertaSalienteServicio],
})
export class CompuertaSalienteModulo {}
