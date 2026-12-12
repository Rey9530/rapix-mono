import { CommonModule } from "@angular/common";
import { Component, Input, OnInit, inject, signal } from "@angular/core";

import { NgbActiveModal } from "@ng-bootstrap/ng-bootstrap";
import { ToastrService } from "ngx-toastr";

import { CoordinacionEntregaServicio } from "../../nucleo/datos/coordinacion-entrega.servicio";
import { UsuariosServicio } from "../../nucleo/datos/usuarios.servicio";
import { CoordinacionVendedor } from "../../nucleo/modelos/coordinacion-entrega.modelo";
import {
  EstadoUsuario,
  UsuarioDetalle,
} from "../../nucleo/modelos/usuario.modelo";

@Component({
  selector: "app-usuario-detalle-modal",
  imports: [CommonModule],
  templateUrl: "./usuario-detalle.modal.html",
})
export class UsuarioDetalleModal implements OnInit {
  @Input() usuarioId!: string;

  readonly modal = inject(NgbActiveModal);
  private readonly servicio = inject(UsuariosServicio);
  private readonly coordinacionServicio = inject(CoordinacionEntregaServicio);
  private readonly toast = inject(ToastrService);

  readonly cargando = signal(true);
  readonly detalle = signal<UsuarioDetalle | null>(null);
  readonly mensajeError = signal<string | null>(null);

  // Coordinación por WhatsApp del vendedor (W2).
  readonly coordinacion = signal<CoordinacionVendedor | null>(null);
  readonly errorCoordinacion = signal<string | null>(null);
  readonly guardandoCoordinacion = signal(false);

  ngOnInit(): void {
    this.servicio.obtenerPorId(this.usuarioId).subscribe({
      next: (d) => {
        this.detalle.set(d);
        this.cargando.set(false);
        if (d.rol === "VENDEDOR") this.cargarCoordinacion();
      },
      error: (e) => {
        this.mensajeError.set(
          e?.error?.mensaje ?? "No se pudo cargar el detalle del usuario.",
        );
        this.cargando.set(false);
      },
    });
  }

  private cargarCoordinacion(): void {
    this.coordinacionServicio.coordinacionVendedor(this.usuarioId).subscribe({
      next: (c) => this.coordinacion.set(c),
      error: (e) =>
        this.errorCoordinacion.set(
          e?.error?.mensaje ??
            "No se pudo cargar la coordinación por WhatsApp del vendedor.",
        ),
    });
  }

  /** Si el servidor rechaza el cambio, la casilla vuelve a su valor. */
  cambiarCoordinacion(evento: Event): void {
    const casilla = evento.target as HTMLInputElement;
    const activa = casilla.checked;
    this.guardandoCoordinacion.set(true);
    this.coordinacionServicio
      .actualizarCoordinacionVendedor(this.usuarioId, activa)
      .subscribe({
        next: (c) => {
          this.coordinacion.set(c);
          this.guardandoCoordinacion.set(false);
          this.toast.success(
            `Coordinación por WhatsApp ${activa ? "encendida" : "apagada"} para este vendedor.`,
          );
        },
        error: (e) => {
          casilla.checked = !activa;
          this.guardandoCoordinacion.set(false);
          this.toast.error(e?.error?.mensaje ?? "No se pudo guardar el cambio.");
        },
      });
  }

  iniciales(nombre: string | undefined | null): string {
    if (!nombre) return "?";
    const partes = nombre.trim().split(/\s+/).slice(0, 2);
    return partes.map((p) => p.charAt(0).toUpperCase()).join("") || "?";
  }

  estadoColor(estado: EstadoUsuario): string {
    switch (estado) {
      case "ACTIVO":
        return "success";
      case "SUSPENDIDO":
        return "danger";
      case "INACTIVO":
        return "secondary";
      case "PENDIENTE_VERIFICACION":
        return "warning";
      default:
        return "secondary";
    }
  }
}
