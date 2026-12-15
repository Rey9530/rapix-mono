import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type RegistroAuditoria,
} from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';

export interface RegistroAuditoriaInput {
  usuarioId: string | null;
  accion: string;
  tipoEntidad: string;
  entidadId: string | null;
  metadatos?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditoriaServicio {
  constructor(private readonly prisma: PrismaServicio) {}

  /**
   * `cliente`: el de una transacción en curso, para que el registro se
   * confirme o se deshaga junto con el cambio que audita.
   */
  registrar(
    input: RegistroAuditoriaInput,
    cliente: Prisma.TransactionClient = this.prisma,
  ): Promise<RegistroAuditoria> {
    return cliente.registroAuditoria.create({
      data: {
        usuarioId: input.usuarioId,
        accion: input.accion,
        tipoEntidad: input.tipoEntidad,
        entidadId: input.entidadId,
        metadatos: input.metadatos ?? Prisma.JsonNull,
      },
    });
  }
}
