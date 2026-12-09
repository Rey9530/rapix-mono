import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsLatitude,
  IsLongitude,
  IsNumber,
  ValidateNested,
} from 'class-validator';

/** Punto de partida más un máximo de 49 paradas por cálculo. */
export const MAXIMO_PUNTOS_RUTA = 50;

export class PuntoRutaDto {
  @ApiProperty({ example: 13.6929 })
  @Type(() => Number)
  @IsNumber()
  @IsLatitude()
  latitud!: number;

  @ApiProperty({ example: -89.2182 })
  @Type(() => Number)
  @IsNumber()
  @IsLongitude()
  longitud!: number;
}

export class OptimizarRutaDto {
  @ApiProperty({
    type: [PuntoRutaDto],
    description:
      'Punto de partida (la ubicación del repartidor) seguido de las paradas, en cualquier orden. ' +
      'El backend decide el orden de visita; el final de la ruta es libre.',
    minItems: 2,
    maxItems: MAXIMO_PUNTOS_RUTA,
  })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAXIMO_PUNTOS_RUTA)
  @ValidateNested({ each: true })
  @Type(() => PuntoRutaDto)
  puntos!: PuntoRutaDto[];
}
