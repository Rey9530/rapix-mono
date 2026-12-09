import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../comun/decoradores/roles.decorador.js';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorador.js';
import type { Usuario } from '../../generated/prisma/client.js';
import { ActualizarLocalDto } from './dto/actualizar-local.dto.js';
import { CrearLocalDto } from './dto/crear-local.dto.js';
import { LocalDto } from './dto/local.dto.js';
import { LocalesServicio } from './locales.servicio.js';

@ApiTags('Locales')
@ApiBearerAuth('autenticacion-jwt')
@Roles('VENDEDOR')
@Controller('usuarios/yo/locales')
export class LocalesControlador {
  constructor(private readonly servicio: LocalesServicio) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista los locales (sucursales) del vendedor autenticado; el principal primero',
  })
  listar(@UsuarioActual() usuario: Usuario): Promise<LocalDto[]> {
    return this.servicio.listar(usuario);
  }

  @Post()
  @ApiOperation({
    summary:
      'Registra un local. La ubicación debe estar dentro de una zona de cobertura activa.',
  })
  crear(
    @UsuarioActual() usuario: Usuario,
    @Body() dto: CrearLocalDto,
  ): Promise<LocalDto> {
    return this.servicio.crear(usuario, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Edita nombre, dirección, ubicación o el flag esPrincipal. Si cambia la ubicación se vuelve a validar la cobertura.',
  })
  actualizar(
    @UsuarioActual() usuario: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarLocalDto,
  ): Promise<LocalDto> {
    return this.servicio.actualizar(usuario, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Elimina (borrado lógico) un local. No se puede eliminar el único local, el principal ni uno con pedidos en curso.',
  })
  eliminar(
    @UsuarioActual() usuario: Usuario,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.servicio.eliminar(usuario, id);
  }
}
