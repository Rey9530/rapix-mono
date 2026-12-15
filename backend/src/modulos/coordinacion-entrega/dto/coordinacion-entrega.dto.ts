import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginacionDto } from '../../../comun/dto/paginacion.dto.js';

const ESTADOS = [
  'SALUDO_ENVIADO',
  'ESPERANDO_UBICACION',
  'ESPERANDO_DISPONIBILIDAD',
  'ESPERANDO_NUEVA_FECHA',
  'CONFIRMANDO_FECHA',
  'CONFIRMADA',
  'REPROGRAMADA',
  'SIN_RESPUESTA',
  'NO_CONTACTABLE',
  'ESCALADA',
  'BAJA',
] as const;

const FRANJAS = ['MANANA', 'TARDE'] as const;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

const recortar = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Como `@IsOptional`, pero sin dejar pasar `null`: el campo puede faltar, no
 * venir vacío. `@IsOptional` acepta `null` y el servicio lo intentaría guardar.
 */
const OpcionalSinNulo = () =>
  ValidateIf((_dto: object, valor: unknown) => valor !== undefined);

export class FiltrosCoordinacionDto extends PaginacionDto {
  @ApiPropertyOptional({ enum: ESTADOS })
  @IsOptional()
  @IsIn(ESTADOS)
  estado?: (typeof ESTADOS)[number];
}

export class ResponderCoordinacionDto {
  @ApiProperty({ description: 'Texto que el agente envía al destinatario.' })
  @Transform(recortar)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  texto!: string;
}

export class ReprogramarEntregaDto {
  @ApiProperty({ example: '2026-12-11', description: 'Día de entrega.' })
  @Matches(DIA, { message: 'dia debe tener el formato AAAA-MM-DD' })
  dia!: string;

  @ApiProperty({ enum: FRANJAS })
  @IsIn(FRANJAS)
  franja!: (typeof FRANJAS)[number];

  @ApiPropertyOptional({ description: 'Motivo, para «Notas del cambio».' })
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(200)
  notas?: string;
}

const RESULTADOS = ['CONFIRMADA', 'REPROGRAMADA', 'SIN_RESPUESTA'] as const;

export class ResolverCoordinacionDto {
  @ApiProperty({
    enum: RESULTADOS,
    description:
      'CONFIRMADA: recibe hoy. REPROGRAMADA: recibe otro día (requiere dia y franja). SIN_RESPUESTA: no se logró coordinar.',
  })
  @IsIn(RESULTADOS)
  resultado!: (typeof RESULTADOS)[number];

  @ApiPropertyOptional({ example: '2026-12-11' })
  @ValidateIf(
    (dto: ResolverCoordinacionDto) => dto.resultado === 'REPROGRAMADA',
  )
  @Matches(DIA, { message: 'dia debe tener el formato AAAA-MM-DD' })
  dia?: string;

  @ApiPropertyOptional({ enum: FRANJAS })
  @ValidateIf(
    (dto: ResolverCoordinacionDto) => dto.resultado === 'REPROGRAMADA',
  )
  @IsIn(FRANJAS)
  franja?: (typeof FRANJAS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(200)
  notas?: string;
}

export class ConsentimientoWhatsappDto {
  @ApiProperty({
    description:
      '`true`: el vendedor declara que sus clientes aceptan que Rapix les escriba por WhatsApp para coordinar la entrega. `false`: retira la declaración.',
  })
  @IsBoolean()
  autorizado!: boolean;
}

export class ActualizarAjustesCoordinacionDto {
  @ApiPropertyOptional({
    description:
      'WhatsApp a destinatarios. `false`: no se abren coordinaciones nuevas ni se envían recordatorios.',
  })
  @OpcionalSinNulo()
  @IsBoolean()
  whatsappActivo?: boolean;

  @ApiPropertyOptional({
    description:
      'Avisos al grupo de Telegram cuando una coordinación pasa a una persona.',
  })
  @OpcionalSinNulo()
  @IsBoolean()
  telegramActivo?: boolean;
}

export class ActualizarCoordinacionVendedorDto {
  @ApiProperty({
    description:
      '`false`: no se coordina por WhatsApp la entrega de los paquetes de este vendedor. No cambia su declaración de consentimiento.',
  })
  @IsBoolean()
  activa!: boolean;
}
