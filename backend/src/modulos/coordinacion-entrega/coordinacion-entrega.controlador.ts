import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../comun/decoradores/roles.decorador.js';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorador.js';
import type { Usuario } from '../../generated/prisma/client.js';
import { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import { CoordinacionEntregaAdminServicio } from './coordinacion-entrega-admin.servicio.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';
import {
  ActualizarAjustesCoordinacionDto,
  ActualizarCoordinacionVendedorDto,
  ConsentimientoWhatsappDto,
  FiltrosCoordinacionDto,
  ReprogramarEntregaDto,
  ResolverCoordinacionDto,
  ResponderCoordinacionDto,
} from './dto/coordinacion-entrega.dto.js';
import { TelegramServicio } from './telegram/telegram.servicio.js';
import { TEXTO_PRUEBA_TELEGRAM } from './telegram/texto-aviso-escalada.js';

@ApiTags('Coordinación de entrega')
@ApiBearerAuth('autenticacion-jwt')
@Roles('ADMIN')
@Controller('coordinacion-entrega')
export class CoordinacionEntregaControlador {
  constructor(
    private readonly admin: CoordinacionEntregaAdminServicio,
    private readonly coordinacion: CoordinacionEntregaServicio,
    private readonly ajustes: AjustesCoordinacionServicio,
    private readonly telegram: TelegramServicio,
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
    const resultado = await this.coordinacion.iniciarParaPedido(pedidoId);
    if (resultado === 'PAUSADA') {
      throw new ConflictException({
        codigo: 'COORDINACION_PAUSADA',
        mensaje:
          'La coordinación por WhatsApp está apagada desde Configuración.',
      });
    }
    if (resultado === 'VENDEDOR_PAUSADO') {
      throw new ConflictException({
        codigo: 'VENDEDOR_PAUSADO',
        mensaje:
          'La coordinación por WhatsApp está apagada para este vendedor.',
      });
    }
    return { resultado };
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

  // ── Interruptores (W2). Van antes de `:hiloId`: si no, `GET ajustes` lo
  //    capturaría esa ruta y `ParseUUIDPipe` respondería 400.

  @ApiOperation({
    summary:
      'Interruptores generales (WhatsApp a destinatarios y avisos por Telegram), con su último cambio',
  })
  @Get('ajustes')
  verAjustes() {
    return this.ajustes.vista();
  }

  @ApiOperation({ summary: 'Encender o apagar los interruptores generales' })
  @Patch('ajustes')
  actualizarAjustes(
    @Body() dto: ActualizarAjustesCoordinacionDto,
    @UsuarioActual() usuario: Usuario,
  ) {
    if (dto.whatsappActivo === undefined && dto.telegramActivo === undefined) {
      throw new BadRequestException({
        codigo: 'SIN_CAMBIOS',
        mensaje: 'Indica whatsappActivo o telegramActivo.',
      });
    }
    return this.ajustes.actualizarGenerales(dto, usuario.id);
  }

  @ApiOperation({
    summary:
      'Enviar un aviso de prueba al grupo de Telegram (aunque los avisos estén apagados)',
  })
  @Post('ajustes/telegram/prueba')
  @HttpCode(HttpStatus.OK)
  probarTelegram() {
    return this.telegram.enviarAlEquipo(TEXTO_PRUEBA_TELEGRAM, 'prueba');
  }

  @ApiOperation({
    summary:
      'Coordinación por WhatsApp de un vendedor: interruptor y declaración de consentimiento',
  })
  @Get('vendedores/:usuarioId')
  verVendedor(@Param('usuarioId', ParseUUIDPipe) usuarioId: string) {
    return this.ajustes.vendedor(usuarioId);
  }

  @ApiOperation({
    summary: 'Encender o apagar la coordinación por WhatsApp de un vendedor',
  })
  @Patch('vendedores/:usuarioId')
  actualizarVendedor(
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body() dto: ActualizarCoordinacionVendedorDto,
    @UsuarioActual() usuario: Usuario,
  ) {
    return this.ajustes.actualizarVendedor(usuarioId, dto.activa, usuario.id);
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
