import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const recortar = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;

export class CrearLocalDto {
  @ApiProperty({ example: 'Sucursal Centro', minLength: 2, maxLength: 60 })
  @Transform(recortar)
  @IsString()
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(60, { message: 'El nombre no puede superar los 60 caracteres' })
  nombre!: string;

  @ApiProperty({ minLength: 5, maxLength: 240 })
  @Transform(recortar)
  @IsString()
  @MinLength(5, { message: 'La dirección debe tener al menos 5 caracteres' })
  @MaxLength(240, {
    message: 'La dirección no puede superar los 240 caracteres',
  })
  direccion!: string;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @IsLatitude()
  latitud!: number;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @IsLongitude()
  longitud!: number;

  @ApiProperty({
    required: false,
    description:
      'Marca el local como principal. El primer local siempre es principal.',
  })
  @IsOptional()
  @IsBoolean()
  esPrincipal?: boolean;
}
