import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsOptional, IsUUID } from 'class-validator';

export class AsignarRepartidoresAZonaDto {
  @ApiProperty({
    type: [String],
    description:
      'IDs de PerfilRepartidor que quedan en la zona. Es la lista completa: los que ya estaban y no vienen aquí se quitan de la zona.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  repartidorIds!: string[];

  @ApiProperty({
    required: false,
    format: 'uuid',
    description:
      'Si se proporciona, ese repartidor queda como primario; los demás de la zona pierden esPrimaria.',
  })
  @IsOptional()
  @IsUUID()
  repartidorPrimarioId?: string;

  @ApiProperty({
    required: false,
    type: [String],
    description:
      'IDs (incluidos en repartidorIds) que quedan deshabilitados en la zona: siguen vinculados pero la asignación automática no los toma en cuenta. Si se omite, cada repartidor conserva su estado actual.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  repartidorInactivoIds?: string[];
}
