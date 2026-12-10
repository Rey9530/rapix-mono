import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../comun/decoradores/roles.decorador.js';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorador.js';
import type { Usuario } from '../../generated/prisma/client.js';
import { CoordinacionEntregaAdminServicio } from './coordinacion-entrega-admin.servicio.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';
import {
  ConsentimientoWhatsappDto,
  FiltrosCoordinacionDto,
  ReprogramarEntregaDto,
  ResolverCoordinacionDto,
  ResponderCoordinacionDto,
} from './dto/coordinacion-entrega.dto.js';

@ApiTags('Coordinación de entrega')
@ApiBearerAuth('autenticacion-jwt')
@Roles('ADMIN')
@Controller('coordinacion-entrega')
export class CoordinacionEntregaControlador {
  constructor(
    private readonly admin: CoordinacionEntregaAdminServicio,
    private readonly coordinacion: CoordinacionEntregaServicio,
  ) {}

  @ApiOperation({ summary: 'Conversaciones de coordinación, por estado' })
  @Get()
  listar(@Query() filtros: FiltrosCoordinacionDto) {
    return this.admin.listar(filtros);
  }

  @ApiOperation({ summary: 'Teléfonos que pidieron no recibir mensajes' })
  @Get('bajas')
  listarBajas() {
    return this.admin.listarBajas();
  }

  @ApiOperation({
    summary: 'Revertir una baja (solo a petición expresa del destinatario)',
  })
  @Delete('bajas/:bajaId')
  revertirBaja(
    @Param('bajaId', ParseUUIDPipe) bajaId: string,
    @UsuarioActual() usuario: Usuario,
  ) {
    return this.admin.revertirBaja(bajaId, usuario.id);
  }

  @ApiOperation({
    summary:
      'Enviar ahora los recordatorios y cierres que tocan (lo mismo que hace la tarea programada cada minuto)',
  })
  @Post('vencimientos/procesar')
  @HttpCode(HttpStatus.OK)
  procesarVencimientos() {
    return this.coordinacion.procesarVencimientos();
  }

  @ApiOperation({ summary: 'Conversación de coordinación de un pedido' })
  @Get('pedidos/:pedidoId')
  porPedido(@Param('pedidoId', ParseUUIDPipe) pedidoId: string) {
    return this.admin.porPedido(pedidoId);
  }

  @ApiOperation({
    summary: 'Iniciar a mano la coordinación de un pedido que aún no la tiene',
  })
  @Post('pedidos/:pedidoId/iniciar')
  @HttpCode(HttpStatus.OK)
  async iniciar(@Param('pedidoId', ParseUUIDPipe) pedidoId: string) {
    return { resultado: await this.coordinacion.iniciarParaPedido(pedidoId) };
  }

  @ApiOperation({ summary: 'Reprogramar a mano la entrega de un pedido' })
  @Put('pedidos/:pedidoId/reprogramacion')
  reprogramar(
    @Param('pedidoId', ParseUUIDPipe) pedidoId: string,
    @Body() dto: ReprogramarEntregaDto,
    @UsuarioActual() usuario: Usuario,
  ) {
    return this.admin.reprogramarPedido(pedidoId, dto, usuario.id);
  }

  @ApiOperation({ summary: 'Quitar la reprogramación de un pedido' })
  @Delete('pedidos/:pedidoId/reprogramacion')
  quitarReprogramacion(
    @Param('pedidoId', ParseUUIDPipe) pedidoId: string,
    @UsuarioActual() usuario: Usuario,
  ) {
    return this.admin.quitarReprogramacion(pedidoId, usuario.id);
  }

  @ApiOperation({ summary: 'Detalle de una conversación, con sus mensajes' })
  @Get(':hiloId')
  detalle(@Param('hiloId', ParseUUIDPipe) hiloId: string) {
    return this.admin.detalle(hiloId);
  }

  @ApiOperation({
    summary:
      'Escribir al destinatario como agente (solo dentro de la ventana de 24 h)',
  })
  @Post(':hiloId/mensajes')
  responder(
    @Param('hiloId', ParseUUIDPipe) hiloId: string,
    @Body() dto: ResponderCoordinacionDto,
    @UsuarioActual() usuario: Usuario,
  ) {
    return this.admin.responder(hiloId, dto.texto, usuario.id);
  }

  @ApiOperation({ summary: 'Cerrar una conversación abierta con su resultado' })
  @Post(':hiloId/resolver')
  @HttpCode(HttpStatus.OK)
  resolver(
    @Param('hiloId', ParseUUIDPipe) hiloId: string,
    @Body() dto: ResolverCoordinacionDto,
    @UsuarioActual() usuario: Usuario,
  ) {
    return this.admin.resolver(hiloId, dto, usuario.id);
  }
}

/**
 * Declaración del vendedor de que sus clientes aceptan que Rapix les escriba
 * por WhatsApp. Sin ella no se abre ninguna coordinación para sus pedidos.
 */
@ApiTags('Vendedores')
@ApiBearerAuth('autenticacion-jwt')
@Roles('VENDEDOR')
@Controller('vendedores/yo/consentimiento-whatsapp')
export class ConsentimientoWhatsappControlador {
  constructor(private readonly admin: CoordinacionEntregaAdminServicio) {}

  @ApiOperation({ summary: 'Estado de la declaración del vendedor' })
  @Get()
  consultar(@UsuarioActual() usuario: Usuario) {
    return this.admin.consentimientoDeVendedor(usuario.id);
  }

  @ApiOperation({ summary: 'Declarar o retirar el consentimiento' })
  @Put()
  declarar(
    @UsuarioActual() usuario: Usuario,
    @Body() dto: ConsentimientoWhatsappDto,
  ) {
    return this.admin.declararConsentimiento(usuario.id, dto.autorizado);
  }
}
