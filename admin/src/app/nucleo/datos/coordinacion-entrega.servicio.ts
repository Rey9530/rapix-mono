import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";

import { Observable } from "rxjs";

import { environment } from "../../../environments/environment";
import {
  AjustesCoordinacion,
  BajaWhatsapp,
  CoordinacionVendedor,
  DetalleCoordinacion,
  EstadoCoordinacion,
  ListaCoordinacion,
  MensajeCoordinacion,
  ReprogramacionPayload,
  ResultadoPruebaTelegram,
  ResultadoResolucion,
} from "../modelos/coordinacion-entrega.modelo";

@Injectable({ providedIn: "root" })
export class CoordinacionEntregaServicio {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.urlApi}/coordinacion-entrega`;

  listar(filtros: {
    estado?: EstadoCoordinacion;
    pagina: number;
    limite: number;
  }): Observable<ListaCoordinacion> {
    let params = new HttpParams()
      .set("pagina", filtros.pagina)
      .set("limite", filtros.limite);
    if (filtros.estado) params = params.set("estado", filtros.estado);
    return this.http.get<ListaCoordinacion>(this.base, { params });
  }

  detalle(hiloId: string): Observable<DetalleCoordinacion> {
    return this.http.get<DetalleCoordinacion>(`${this.base}/${hiloId}`);
  }

  /** Responde 404 si el pedido no tiene coordinación. */
  porPedido(pedidoId: string): Observable<DetalleCoordinacion> {
    return this.http.get<DetalleCoordinacion>(
      `${this.base}/pedidos/${pedidoId}`,
    );
  }

  responder(hiloId: string, texto: string): Observable<MensajeCoordinacion> {
    return this.http.post<MensajeCoordinacion>(
      `${this.base}/${hiloId}/mensajes`,
      { texto },
    );
  }

  resolver(
    hiloId: string,
    resultado: ResultadoResolucion,
    reprogramacion?: ReprogramacionPayload,
  ): Observable<DetalleCoordinacion> {
    return this.http.post<DetalleCoordinacion>(
      `${this.base}/${hiloId}/resolver`,
      { resultado, ...(reprogramacion ?? {}) },
    );
  }

  reprogramarPedido(
    pedidoId: string,
    payload: ReprogramacionPayload,
  ): Observable<unknown> {
    return this.http.put(
      `${this.base}/pedidos/${pedidoId}/reprogramacion`,
      payload,
    );
  }

  quitarReprogramacion(pedidoId: string): Observable<unknown> {
    return this.http.delete(`${this.base}/pedidos/${pedidoId}/reprogramacion`);
  }

  listarBajas(): Observable<BajaWhatsapp[]> {
    return this.http.get<BajaWhatsapp[]>(`${this.base}/bajas`);
  }

  revertirBaja(bajaId: string): Observable<unknown> {
    return this.http.delete(`${this.base}/bajas/${bajaId}`);
  }

  // ── Interruptores (W2) ───────────────────────────────────────────────────

  ajustes(): Observable<AjustesCoordinacion> {
    return this.http.get<AjustesCoordinacion>(`${this.base}/ajustes`);
  }

  actualizarAjustes(
    cambios: Partial<
      Pick<AjustesCoordinacion, "whatsappActivo" | "telegramActivo">
    >,
  ): Observable<AjustesCoordinacion> {
    return this.http.patch<AjustesCoordinacion>(
      `${this.base}/ajustes`,
      cambios,
    );
  }

  probarTelegram(): Observable<ResultadoPruebaTelegram> {
    return this.http.post<ResultadoPruebaTelegram>(
      `${this.base}/ajustes/telegram/prueba`,
      {},
    );
  }

  coordinacionVendedor(usuarioId: string): Observable<CoordinacionVendedor> {
    return this.http.get<CoordinacionVendedor>(
      `${this.base}/vendedores/${usuarioId}`,
    );
  }

  actualizarCoordinacionVendedor(
    usuarioId: string,
    activa: boolean,
  ): Observable<CoordinacionVendedor> {
    return this.http.patch<CoordinacionVendedor>(
      `${this.base}/vendedores/${usuarioId}`,
      { activa },
    );
  }
}
