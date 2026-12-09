import { ApiProperty } from '@nestjs/swagger';
import type { Local } from '../../../generated/prisma/client.js';

export class ZonaLocalDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  codigo!: string;

  @ApiProperty()
  nombre!: string;
}

export class LocalDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Sucursal Centro' })
  nombre!: string;

  @ApiProperty()
  direccion!: string;

  @ApiProperty()
  latitud!: number;

  @ApiProperty()
  longitud!: number;

  @ApiProperty({
    description:
      'El local principal es el que se propone por defecto y coincide con el domicilio del perfil del vendedor.',
  })
  esPrincipal!: boolean;

  @ApiProperty({
    type: ZonaLocalDto,
    nullable: true,
    description:
      'Zona de cobertura que contiene al local. null si hoy queda fuera de cobertura (no se pueden crear pedidos desde él).',
  })
  zona!: ZonaLocalDto | null;

  @ApiProperty({ type: Date })
  creadoEn!: Date;

  @ApiProperty({ type: Date })
  actualizadoEn!: Date;

  static desde(local: Local, zona: ZonaLocalDto | null): LocalDto {
    const dto = new LocalDto();
    dto.id = local.id;
    dto.nombre = local.nombre;
    dto.direccion = local.direccion;
    dto.latitud = local.latitud;
    dto.longitud = local.longitud;
    dto.esPrincipal = local.esPrincipal;
    dto.zona = zona
      ? { id: zona.id, codigo: zona.codigo, nombre: zona.nombre }
      : null;
    dto.creadoEn = local.creadoEn;
    dto.actualizadoEn = local.actualizadoEn;
    return dto;
  }
}
