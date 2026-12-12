import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

export type ModoSaliente = 'real' | 'dry-run';

export type CanalSaliente = 'PUSH' | 'EMAIL' | 'WHATSAPP' | 'SMS' | 'TELEGRAM';

export interface EnvioSaliente {
  canal: CanalSaliente;
  /** Qué se iba a hacer: `notificacion`, `texto`, `media`, `conexion`… */
  accion: string;
  /**
   * Identificadores internos para rastrear el envío en el log (ids de usuario,
   * de notificación, de chat, clave de plantilla). Nunca teléfonos ni correos.
   */
  referencia?: Record<string, string | number | null | undefined>;
}

/**
 * Resuelve el modo a partir del entorno. Solo producción envía por defecto:
 * cualquier otro entorno debe pedir `real` de forma explícita.
 */
export function resolverModoSaliente(
  env: Record<string, string | undefined> = process.env,
): ModoSaliente {
  const valor = env.MODO_SALIENTE?.trim().toLowerCase();
  if (valor === 'real') return 'real';
  if (valor === 'dry-run') return 'dry-run';
  return env.NODE_ENV === 'production' ? 'real' : 'dry-run';
}

/**
 * Interruptor global de envíos salientes.
 *
 * Todo servicio que entregue un mensaje a una persona (push, correo, WhatsApp,
 * SMS) debe preguntar aquí antes de tocar la red:
 *
 *   if (!this.compuerta.permitir({ canal: 'PUSH', accion: 'notificacion' })) return;
 *
 * Con `MODO_SALIENTE=dry-run` la compuerta registra en el log lo que se habría
 * enviado y devuelve `false`; el llamador debe terminar como si el envío
 * hubiera salido bien, sin hacer la llamada al proveedor.
 */
@Injectable()
export class CompuertaSalienteServicio implements OnModuleInit {
  private readonly logger = new Logger('CompuertaSaliente');
  private readonly modoActual: ModoSaliente = resolverModoSaliente();

  onModuleInit(): void {
    if (this.modoActual === 'dry-run') {
      this.logger.warn(
        'MODO_SALIENTE=dry-run: ningún push, correo ni WhatsApp saldrá de este proceso; solo se registran en el log.',
      );
    } else {
      this.logger.log(
        'MODO_SALIENTE=real: los envíos salientes están activos.',
      );
    }
  }

  modo(): ModoSaliente {
    return this.modoActual;
  }

  esSimulado(): boolean {
    return this.modoActual === 'dry-run';
  }

  /** `true` si el envío puede salir; `false` si quedó solo registrado. */
  permitir(envio: EnvioSaliente): boolean {
    if (this.modoActual === 'real') return true;
    this.logger.warn(
      `[DRY-RUN] canal=${envio.canal} accion=${envio.accion}${formatearReferencia(envio.referencia)} — NO enviado`,
    );
    return false;
  }
}

function formatearReferencia(referencia: EnvioSaliente['referencia']): string {
  if (!referencia) return '';
  const partes = Object.entries(referencia)
    .filter(
      ([, valor]) => valor !== null && valor !== undefined && valor !== '',
    )
    .map(([clave, valor]) => `${clave}=${String(valor)}`);
  return partes.length > 0 ? ` ${partes.join(' ')}` : '';
}
