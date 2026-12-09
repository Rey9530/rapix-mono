import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { TIPOS_AVISO_RECOGIDA } from '../avisos-recogida.js';
import type { TipoAvisoRecogida } from '../avisos-recogida.js';
import { AvisoLlegadaTiendaDto } from './aviso-llegada-tienda.dto.js';

export class AvisoRecogidaDto extends AvisoLlegadaTiendaDto {
  @ApiProperty({
    enum: TIPOS_AVISO_RECOGIDA,
    description:
      'EN_CAMINO: el repartidor va hacia el local. LLEGUE: ya llegó y espera afuera (suena como alarma en la app del vendedor).',
  })
  @IsIn(TIPOS_AVISO_RECOGIDA)
  tipo!: TipoAvisoRecogida;
}
