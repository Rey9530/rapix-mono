import { ApiProperty } from '@nestjs/swagger';

export class TramoRutaDto {
  @ApiProperty({ description: 'Distancia del tramo en metros.', example: 1240 })
  distanciaMetros!: number;

  @ApiProperty({
    description: 'Duración estimada del tramo en segundos.',
    example: 210,
  })
  duracionSegundos!: number;
}

export class RespuestaRutaOptimizadaDto {
  @ApiProperty({
    description:
      'Polyline codificado (precision 5) con la geometría completa de la ruta, en el orden de visita.',
    example: 'mfp_C~xshNa@}AbAcA~B}@',
  })
  geometriaPolyline!: string;

  @ApiProperty({
    description: 'Distancia total de la ruta en metros.',
    example: 4521.3,
  })
  distanciaMetros!: number;

  @ApiProperty({
    description: 'Duración estimada de la ruta en segundos.',
    example: 612.5,
  })
  duracionSegundos!: number;

  @ApiProperty({
    description:
      'Orden de visita de los puntos originales (índices base 0). Siempre empieza en 0, el punto de partida. ' +
      'Por ejemplo, [0, 2, 1, 3] indica que la primera parada es la que en la entrada estaba en el índice 2.',
    example: [0, 2, 1, 3],
    type: [Number],
  })
  ordenWaypoints!: number[];

  @ApiProperty({
    description:
      'Distancia y duración de cada tramo, en orden de visita: el tramo i va del punto ordenWaypoints[i] al ordenWaypoints[i+1].',
    type: [TramoRutaDto],
  })
  tramos!: TramoRutaDto[];

  @ApiProperty({
    description:
      'true si no se pudo obtener el trazado por calles (Mapbox no disponible o límite diario alcanzado): ' +
      'la geometría une las paradas en línea recta y las distancias y duraciones son estimadas.',
    example: false,
  })
  aproximada!: boolean;

  @ApiProperty({
    description:
      'Cómo se decidió el orden: MAPBOX (tiempos reales de conducción) o CERCANIA (más cercano primero).',
    enum: ['MAPBOX', 'CERCANIA'],
    example: 'MAPBOX',
  })
  metodoOrden!: 'MAPBOX' | 'CERCANIA';
}
