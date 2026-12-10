import { timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  type RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Publico } from '../../../comun/decoradores/publico.decorador.js';
import { CoordinacionEntregaServicio } from '../coordinacion-entrega.servicio.js';
import { firmaValida } from './webhook-whatsapp.js';

/**
 * Webhook de WhatsApp Cloud API. Es público porque lo llama Meta: la
 * autenticidad se comprueba con la firma del cuerpo (`X-Hub-Signature-256`).
 */
@ApiTags('WhatsApp Cloud API')
@Publico()
@SkipThrottle()
@Controller('whatsapp-cloud/webhook')
export class WebhookWhatsappControlador {
  private readonly tokenVerificacion: string;
  private readonly secreto: string;

  constructor(
    config: ConfigService,
    private readonly coordinacion: CoordinacionEntregaServicio,
  ) {
    this.tokenVerificacion =
      config.get<string>('WHATSAPP_WEBHOOK_VERIFY_TOKEN') ?? '';
    this.secreto = config.get<string>('WHATSAPP_APP_SECRET') ?? '';
  }

  @ApiOperation({
    summary: 'Verificación del webhook que hace Meta al registrarlo',
  })
  @Get()
  verificar(
    @Query('hub.mode') modo?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') reto?: string,
  ): string {
    if (
      modo !== 'subscribe' ||
      typeof token !== 'string' ||
      typeof reto !== 'string' ||
      !iguales(token, this.tokenVerificacion)
    ) {
      throw new ForbiddenException({ codigo: 'WEBHOOK_VERIFICACION_INVALIDA' });
    }
    return reto;
  }

  @ApiExcludeEndpoint()
  @Post()
  @HttpCode(HttpStatus.OK)
  async recibir(
    @Req() peticion: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') firma: string | undefined,
    @Body() cuerpo: unknown,
  ): Promise<{ recibido: true }> {
    if (!firmaValida(peticion.rawBody, firma, this.secreto)) {
      throw new ForbiddenException({ codigo: 'WEBHOOK_FIRMA_INVALIDA' });
    }
    await this.coordinacion.recibirWebhook(cuerpo);
    return { recibido: true };
  }
}

/** Comparación en tiempo constante; un token vacío nunca coincide. */
function iguales(recibido: string, esperado: string): boolean {
  if (!esperado) return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}
