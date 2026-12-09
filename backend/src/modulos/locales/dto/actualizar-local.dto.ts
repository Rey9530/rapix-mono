import { PartialType } from '@nestjs/swagger';
import { CrearLocalDto } from './crear-local.dto.js';

/**
 * Todos los campos son opcionales. `latitud` y `longitud` deben enviarse
 * juntas: si cambia la ubicación se vuelve a validar la cobertura.
 */
export class ActualizarLocalDto extends PartialType(CrearLocalDto) {}
