import { HttpErrorResponse } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { ActivatedRoute, Router, convertToParamMap } from "@angular/router";

import { NgbModal } from "@ng-bootstrap/ng-bootstrap";
import { ToastrService } from "ngx-toastr";
import { Observable, Subject, of, throwError } from "rxjs";

import { CoordinacionEntregaServicio } from "../../nucleo/datos/coordinacion-entrega.servicio";
import { CoordinacionEntrega } from "./coordinacion-entrega";

/** La página abierta desde el enlace del aviso: `/coordinacion-entregas?hilo=h-1`. */
function crear(detalle: Observable<unknown>) {
  const servicio = {
    listar: () =>
      of({ datos: [], meta: { totalPaginas: 0 }, totalesPorEstado: {} }),
    ajustes: () => of({ whatsappActivo: true }),
    detalle: jasmine.createSpy("detalle").and.returnValue(detalle),
  };
  const ref = {
    componentInstance: {} as Record<string, unknown>,
    hidden: new Subject<void>(),
  };
  const modal = { open: jasmine.createSpy("open").and.returnValue(ref) };
  const toast = { warning: jasmine.createSpy("warning") };
  const router = { navigate: jasmine.createSpy("navigate").and.resolveTo(true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: CoordinacionEntregaServicio, useValue: servicio },
      { provide: NgbModal, useValue: modal },
      { provide: ToastrService, useValue: toast },
      { provide: Router, useValue: router },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: { queryParamMap: convertToParamMap({ hilo: "h-1" }) },
        },
      },
    ],
  });
  const componente = TestBed.runInInjectionContext(
    () => new CoordinacionEntrega(),
  );
  return { componente, servicio, modal, toast, router, ref };
}

const error = (status: number) =>
  throwError(() => new HttpErrorResponse({ status }));

describe("CoordinacionEntrega: enlace del aviso (?hilo=)", () => {
  it("abre la conversación y quita el parámetro de la dirección", () => {
    const { componente, servicio, modal, router, ref } = crear(of({ id: "h-1" }));
    componente.ngOnInit();
    expect(servicio.detalle).toHaveBeenCalledWith("h-1");
    expect(modal.open).toHaveBeenCalled();
    expect(ref.componentInstance["hiloId"]).toBe("h-1");
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      jasmine.objectContaining({ queryParams: { hilo: null } }),
    );
  });

  it("si la conversación no existe, avisa y quita el parámetro", () => {
    const { componente, modal, toast, router } = crear(error(404));
    componente.ngOnInit();
    expect(modal.open).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith(
      "No se encontró la conversación del aviso.",
    );
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      jasmine.objectContaining({ queryParams: { hilo: null } }),
    );
  });

  it("con la sesión caducada (401) no toca la dirección ni avisa: el inicio de sesión vuelve a ella", () => {
    const { componente, modal, toast, router } = crear(error(401));
    componente.ngOnInit();
    expect(modal.open).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
