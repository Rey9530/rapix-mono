import { Routes } from "@angular/router";

export const coordinacionEntregaRoutes: Routes = [
  {
    path: "",
    loadComponent: () =>
      import("./coordinacion-entrega").then((m) => m.CoordinacionEntrega),
    data: {
      title: "Coordinación de entregas",
      breadcrumb: "Coordinación de entregas",
    },
  },
];
