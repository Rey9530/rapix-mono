import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { tareasProgramadasHabilitadas } from '../../comun/utiles/tareas-programadas.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';

@Injectable()
export class CoordinacionEntregaCronServicio {
  private readonly logger = new Logger(CoordinacionEntregaCronServicio.name);
  private enCurso = false;

  constructor(private readonly servicio: CoordinacionEntregaServicio) {}

  /** Recordatorios a los 30 minutos y cierre «sin respuesta» a los 60. */
  @Cron(CronExpression.EVERY_MINUTE, { name: 'coordinacion-entrega-tiempos' })
  async revisarTiempos(): Promise<void> {
    if (!tareasProgramadasHabilitadas() || this.enCurso) return;
    this.enCurso = true;
    try {
      const { recordatorios, cerrados, retomados } =
        await this.servicio.procesarVencimientos();
      if (recordatorios + cerrados + retomados > 0) {
        this.logger.log(
          `Coordinación: ${recordatorios} recordatorios, ${cerrados} cierres sin respuesta, ${retomados} hilos retomados.`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Fallo revisando los tiempos de coordinación: ${(error as Error).message}`,
      );
    } finally {
      this.enCurso = false;
    }
  }
}
