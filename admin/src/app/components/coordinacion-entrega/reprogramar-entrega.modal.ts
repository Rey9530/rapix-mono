import { CommonModule } from "@angular/common";
import { Component, Input, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";

import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { ToastrService } from "ngx-toastr";

import { CoordinacionEntregaServicio } from "../../nucleo/datos/coordinacion-entrega.servicio";
import { FranjaEntrega } from "../../nucleo/modelos/coordinacion-entrega.modelo";

/** Reprogramación manual de la entrega de un pedido. */
@Component({
  selector: "app-reprogramar-entrega-modal",
  imports: [CommonModule, FormsModule],
  templateUrl: "./reprogramar-entrega.modal.html",
})
export class ReprogramarEntregaModal {
  @Input() pedidoId!: string;
  @Input() codigoSeguimiento = "";

  readonly modal = inject(NgbActiveModal);
  private readonly servicio = inject(CoordinacionEntregaServicio);
  private readonly toast = inject(ToastrService);

  readonly enviando = signal(false);
  dia = "";
  franja: FranjaEntrega = "TARDE";
  notas = "";

  guardar(): void {
    if (!this.dia) return;
    this.enviando.set(true);
    this.servicio
      .reprogramarPedido(this.pedidoId, {
        dia: this.dia,
        franja: this.franja,
        notas: this.notas.trim() || undefined,
      })
      .subscribe({
        next: () => {
          this.toast.success("Entrega reprogramada");
          this.modal.close("reprogramado");
        },
        error: (e) => {
          this.enviando.set(false);
          this.toast.error(e?.error?.mensaje ?? "No se pudo reprogramar");
        },
      });
  }
}
