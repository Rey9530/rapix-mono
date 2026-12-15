import { CommonModule } from "@angular/common";
import { Component, OnInit, computed, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterModule } from "@angular/router";

import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ToastrService } from "ngx-toastr";

import { ConversacionModal } from "./conversacion.modal";
import { CoordinacionEntregaServicio } from "../../nucleo/datos/coordinacion-entrega.servicio";
import {
  BajaWhatsapp,
  COLOR_ESTADO_COORDINACION,
  ESTADOS_COORDINACION,
  ETIQUETA_ESTADO_COORDINACION,
  EstadoCoordinacion,
  HiloCoordinacion,
  MOTIVO_ESCALADA,
} from "../../nucleo/modelos/coordinacion-entrega.modelo";

/** Formato de los ids de conversación (el backend los valida igual). */
const FORMATO_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Component({
  selector: "app-coordinacion-entrega",
  imports: [CommonModule, RouterModule],
  templateUrl: "./coordinacion-entrega.html",
  styleUrl: "./coordinacion-entrega.scss",
})
export class CoordinacionEntrega implements OnInit {
  private readonly servicio = inject(CoordinacionEntregaServicio);
  private readonly modal = inject(NgbModal);
  private readonly toast = inject(ToastrService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly estados = ESTADOS_COORDINACION;
  readonly etiqueta = ETIQUETA_ESTADO_COORDINACION;
  readonly color = COLOR_ESTADO_COORDINACION;
  readonly motivo = MOTIVO_ESCALADA;

  readonly cargando = signal(false);
  readonly datos = signal<HiloCoordinacion[]>([]);
  readonly totalPaginas = signal(0);
  readonly totales = signal<Partial<Record<EstadoCoordinacion, number>>>({});
  readonly mensajeError = signal<string | null>(null);
  readonly estado = signal<EstadoCoordinacion | undefined>(undefined);
  readonly pagina = signal(1);
  /** Franja de aviso: coordinación por WhatsApp apagada desde Configuración. */
  readonly whatsappApagado = signal(false);
  readonly totalGeneral = computed(() =>
    Object.values(this.totales()).reduce((suma, n) => suma + (n ?? 0), 0),
  );

  readonly verBajas = signal(false);
  readonly bajas = signal<BajaWhatsapp[]>([]);

  ngOnInit(): void {
    this.recargar();
    this.servicio.ajustes().subscribe({
      next: (a) => this.whatsappApagado.set(!a.whatsappActivo),
      error: () => this.whatsappApagado.set(false),
    });
    const hilo = this.ruta.snapshot.queryParamMap.get("hilo");
    if (hilo) this.abrirDesdeEnlace(hilo);
  }

  /**
   * Enlace del aviso de Telegram (`?hilo=<id>`): abre esa conversación. El
   * parámetro se quita de la URL una vez resuelto, para que recargar no la
   * vuelva a abrir. Con un 401 (sesión caducada) no se toca: el interceptor
   * lleva a iniciar sesión con esta dirección como retorno. Un id que no es
   * un UUID (enlace editado a mano) se descarta sin consultar al servidor.
   */
  private abrirDesdeEnlace(hiloId: string): void {
    if (!FORMATO_UUID.test(hiloId)) {
      this.descartarEnlace();
      return;
    }
    this.servicio.detalle(hiloId).subscribe({
      next: () => {
        this.quitarParametroHilo();
        this.abrirPorId(hiloId);
      },
      error: (e: { status?: number } | null) => {
        if (e?.status === 401) return;
        this.descartarEnlace();
      },
    });
  }

  private descartarEnlace(): void {
    this.quitarParametroHilo();
    this.toast.warning("No se encontró la conversación del aviso.");
  }

  private quitarParametroHilo(): void {
    this.router.navigate([], {
      relativeTo: this.ruta,
      queryParams: { hilo: null },
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  }

  recargar(): void {
    this.cargando.set(true);
    this.mensajeError.set(null);
    this.servicio
      .listar({ estado: this.estado(), pagina: this.pagina(), limite: 20 })
      .subscribe({
        next: (r) => {
          this.datos.set(r.datos);
          this.totalPaginas.set(r.meta.totalPaginas);
          this.totales.set(r.totalesPorEstado);
          this.cargando.set(false);
        },
        error: (e) => {
          this.cargando.set(false);
          this.mensajeError.set(
            e?.error?.mensaje ?? "No se pudieron cargar las conversaciones.",
          );
        },
      });
  }

  filtrar(estado: EstadoCoordinacion | undefined): void {
    this.estado.set(estado);
    this.pagina.set(1);
    this.recargar();
  }

  irPagina(p: number): void {
    if (p < 1 || (this.totalPaginas() && p > this.totalPaginas())) return;
    this.pagina.set(p);
    this.recargar();
  }

  abrir(hilo: HiloCoordinacion): void {
    this.abrirPorId(hilo.id);
  }

  abrirPorId(hiloId: string): void {
    const ref = this.modal.open(ConversacionModal, {
      size: "lg",
      centered: true,
      scrollable: true,
    });
    ref.componentInstance.hiloId = hiloId;
    // Al cerrar puede haber cambiado de estado o tener mensajes nuevos.
    ref.hidden.subscribe(() => this.recargar());
  }

  alternarBajas(): void {
    this.verBajas.update((visible) => !visible);
    if (this.verBajas()) this.cargarBajas();
  }

  private cargarBajas(): void {
    this.servicio.listarBajas().subscribe({
      next: (bajas) => this.bajas.set(bajas),
      error: () => this.toast.error("No se pudieron cargar las bajas."),
    });
  }

  revertirBaja(baja: BajaWhatsapp): void {
    const pregunta =
      `¿Volver a escribir por WhatsApp al +${baja.telefono}?\n\n` +
      "Hazlo solo si esa persona lo pidió expresamente.";
    if (!confirm(pregunta)) return;
    this.servicio.revertirBaja(baja.id).subscribe({
      next: () => {
        this.toast.success("Baja revertida");
        this.cargarBajas();
      },
      error: (e) =>
        this.toast.error(e?.error?.mensaje ?? "No se pudo revertir la baja"),
    });
  }
}
