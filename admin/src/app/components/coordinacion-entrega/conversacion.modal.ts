import { CommonModule } from "@angular/common";
import { Component, Input, OnInit, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { RouterModule } from "@angular/router";

import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { ToastrService } from "ngx-toastr";

import { CoordinacionEntregaServicio } from "../../nucleo/datos/coordinacion-entrega.servicio";
import {
  COLOR_ESTADO_COORDINACION,
  DetalleCoordinacion,
  ETIQUETA_ESTADO_COORDINACION,
  FranjaEntrega,
  MOTIVO_ESCALADA,
  MensajeCoordinacion,
  ResultadoResolucion,
  describirEntrega,
} from "../../nucleo/modelos/coordinacion-entrega.modelo";

const ETIQUETA_ENVIO: Record<string, string> = {
  SIMULADO: "Simulado (no se envió)",
  ENVIADO: "Enviado",
  ENTREGADO: "Entregado",
  LEIDO: "Leído",
  FALLIDO: "No se pudo entregar",
};

/**
 * Conversación con un destinatario. Se abre por hilo (desde la bandeja) o
 * por pedido (desde su detalle).
 */
@Component({
  selector: "app-conversacion-modal",
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: "./conversacion.modal.html",
  styleUrl: "./conversacion.modal.scss",
})
export class ConversacionModal implements OnInit {
  @Input() hiloId?: string;
  @Input() pedidoId?: string;

  readonly modal = inject(NgbActiveModal);
  private readonly servicio = inject(CoordinacionEntregaServicio);
  private readonly toast = inject(ToastrService);

  readonly etiqueta = ETIQUETA_ESTADO_COORDINACION;
  readonly color = COLOR_ESTADO_COORDINACION;
  readonly motivo = MOTIVO_ESCALADA;
  readonly describirEntrega = describirEntrega;

  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly hilo = signal<DetalleCoordinacion | null>(null);
  readonly enviando = signal(false);
  readonly reprogramando = signal(false);

  respuesta = "";
  dia = "";
  franja: FranjaEntrega = "TARDE";
  notas = "";

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    const consulta = this.hiloId
      ? this.servicio.detalle(this.hiloId)
      : this.servicio.porPedido(this.pedidoId ?? "");
    this.cargando.set(true);
    this.error.set(null);
    consulta.subscribe({
      next: (hilo) => {
        this.hilo.set(hilo);
        this.hiloId = hilo.id;
        this.cargando.set(false);
      },
      error: (e) => {
        this.cargando.set(false);
        this.error.set(
          e?.status === 404
            ? "Este pedido no tiene conversación de coordinación."
            : (e?.error?.mensaje ?? "No se pudo cargar la conversación."),
        );
      },
    });
  }

  /** Por qué no se puede escribir, o `null` si se puede. */
  motivoSinRespuesta(hilo: DetalleCoordinacion): string | null {
    if (hilo.destinatarioDeBaja)
      return "El destinatario pidió no recibir mensajes.";
    if (!hilo.ventanaAbierta)
      return "WhatsApp solo permite escribir dentro de las 24 horas siguientes al último mensaje del destinatario.";
    return null;
  }

  responder(): void {
    const texto = this.respuesta.trim();
    if (!texto || !this.hiloId) return;
    this.enviando.set(true);
    this.servicio.responder(this.hiloId, texto).subscribe({
      next: () => {
        this.respuesta = "";
        this.enviando.set(false);
        this.cargar();
      },
      error: (e) => {
        this.enviando.set(false);
        this.toast.error(e?.error?.mensaje ?? "No se pudo enviar el mensaje");
      },
    });
  }

  resolver(resultado: ResultadoResolucion): void {
    if (!this.hiloId) return;
    if (resultado === "REPROGRAMADA" && !this.dia) {
      this.toast.warning("Elige el día de entrega.");
      return;
    }
    const pregunta = {
      CONFIRMADA: "¿Cerrar como confirmada? El destinatario recibe hoy.",
      REPROGRAMADA: `¿Reprogramar la entrega para el ${describirEntrega(this.dia, this.franja)}?`,
      SIN_RESPUESTA:
        "¿Cerrar sin coordinar? El repartidor verá «No se logró confirmar; llama antes de ir».",
    }[resultado];
    if (!confirm(pregunta)) return;
    this.enviando.set(true);
    this.servicio
      .resolver(
        this.hiloId,
        resultado,
        resultado === "REPROGRAMADA"
          ? {
              dia: this.dia,
              franja: this.franja,
              notas: this.notas.trim() || undefined,
            }
          : undefined,
      )
      .subscribe({
        next: (hilo) => {
          this.hilo.set(hilo);
          this.enviando.set(false);
          this.reprogramando.set(false);
          this.toast.success("Conversación cerrada");
        },
        error: (e) => {
          this.enviando.set(false);
          this.toast.error(e?.error?.mensaje ?? "No se pudo cerrar");
        },
      });
  }

  estadoEnvio(m: MensajeCoordinacion): string {
    if (!m.estadoEnvio) return "";
    const texto = ETIQUETA_ENVIO[m.estadoEnvio] ?? m.estadoEnvio;
    return m.errorEnvio ? `${texto} (${m.errorEnvio})` : texto;
  }

  autor(m: MensajeCoordinacion): string {
    if (m.autor === "AGENTE") return "Agente";
    return m.autor === "BOT" ? "Rapix (automático)" : "Destinatario";
  }

  enlaceMapa(m: MensajeCoordinacion): string {
    return `https://maps.google.com/?q=${m.latitud},${m.longitud}`;
  }
}
