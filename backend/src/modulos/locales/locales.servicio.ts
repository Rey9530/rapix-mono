import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  Local,
  PerfilVendedor,
  Usuario,
} from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { GeoServicio } from '../zonas/geo.servicio.js';
import { ActualizarLocalDto } from './dto/actualizar-local.dto.js';
import { CrearLocalDto } from './dto/crear-local.dto.js';
import { LocalDto } from './dto/local.dto.js';
import {
  copiarLocalAlPerfil,
  ESTADOS_PEDIDO_QUE_USAN_LOCAL,
  LIMITE_LOCALES_POR_VENDEDOR,
  sincronizarLocalPrincipal,
} from './locales.utiles.js';

@Injectable()
export class LocalesServicio {
  private readonly logger = new Logger(LocalesServicio.name);

  constructor(
    private readonly prisma: PrismaServicio,
    private readonly geo: GeoServicio,
  ) {}

  // ──────────────────────────────────────────────────
  // CRUD del vendedor autenticado
  // ──────────────────────────────────────────────────

  async listar(usuario: Usuario): Promise<LocalDto[]> {
    const perfil = await this.requerirPerfilVendedor(usuario);
    return this.listarDePerfil(perfil);
  }

  async crear(usuario: Usuario, dto: CrearLocalDto): Promise<LocalDto> {
    const perfil = await this.requerirPerfilVendedor(usuario);
    const activos = await this.localesActivos(perfil);

    if (activos.length >= LIMITE_LOCALES_POR_VENDEDOR) {
      throw new BadRequestException({
        codigo: 'LIMITE_LOCALES_ALCANZADO',
        mensaje: `No puedes tener más de ${LIMITE_LOCALES_POR_VENDEDOR} locales`,
      });
    }
    this.exigirNombreLibre(activos, dto.nombre);
    const zona = await this.exigirCobertura(dto.latitud, dto.longitud);

    const esPrimero = activos.length === 0;
    const seraPrincipal = esPrimero || dto.esPrincipal === true;

    const creado = await this.prisma.$transaction(async (tx) => {
      if (seraPrincipal && !esPrimero) {
        await tx.local.updateMany({
          where: { vendedorId: perfil.id, activo: true, esPrincipal: true },
          data: { esPrincipal: false },
        });
      }
      const local = await tx.local.create({
        data: {
          vendedorId: perfil.id,
          nombre: dto.nombre,
          direccion: dto.direccion,
          latitud: dto.latitud,
          longitud: dto.longitud,
          esPrincipal: seraPrincipal,
        },
      });
      if (seraPrincipal) await copiarLocalAlPerfil(tx, local);
      return local;
    });

    this.logger.log(
      `Local creado id=${creado.id} vendedor=${perfil.id} zona=${zona.codigo} principal=${creado.esPrincipal}`,
    );
    return LocalDto.desde(creado, zona);
  }

  async actualizar(
    usuario: Usuario,
    id: string,
    dto: ActualizarLocalDto,
  ): Promise<LocalDto> {
    const perfil = await this.requerirPerfilVendedor(usuario);
    const activos = await this.localesActivos(perfil);
    const local = activos.find((l) => l.id === id);
    if (!local) throw this.noEncontrado();

    const cambiaLatitud = dto.latitud !== undefined;
    const cambiaLongitud = dto.longitud !== undefined;
    if (cambiaLatitud !== cambiaLongitud) {
      throw new BadRequestException({
        codigo: 'COORDENADAS_INCOMPLETAS',
        mensaje: 'latitud y longitud deben enviarse juntas',
      });
    }

    if (dto.nombre !== undefined) {
      this.exigirNombreLibre(
        activos.filter((l) => l.id !== local.id),
        dto.nombre,
      );
    }
    if (cambiaLatitud && cambiaLongitud) {
      await this.exigirCobertura(dto.latitud!, dto.longitud!);
    }
    if (dto.esPrincipal === false && local.esPrincipal && activos.length > 1) {
      throw new BadRequestException({
        codigo: 'DEBE_HABER_PRINCIPAL',
        mensaje: 'Marca otro local como principal en lugar de desmarcar este',
      });
    }

    const seraPrincipal = dto.esPrincipal === true || local.esPrincipal;

    const actualizado = await this.prisma.$transaction(async (tx) => {
      if (seraPrincipal && !local.esPrincipal) {
        await tx.local.updateMany({
          where: {
            vendedorId: perfil.id,
            activo: true,
            esPrincipal: true,
            id: { not: local.id },
          },
          data: { esPrincipal: false },
        });
      }
      const guardado = await tx.local.update({
        where: { id: local.id },
        data: {
          nombre: dto.nombre,
          direccion: dto.direccion,
          latitud: dto.latitud,
          longitud: dto.longitud,
          esPrincipal: seraPrincipal,
        },
      });
      if (guardado.esPrincipal) await copiarLocalAlPerfil(tx, guardado);
      return guardado;
    });

    const zona = await this.geo.resolverZona(
      actualizado.latitud,
      actualizado.longitud,
    );
    return LocalDto.desde(actualizado, zona);
  }

  async eliminar(usuario: Usuario, id: string): Promise<void> {
    const perfil = await this.requerirPerfilVendedor(usuario);
    const activos = await this.localesActivos(perfil);
    const local = activos.find((l) => l.id === id);
    if (!local) throw this.noEncontrado();

    if (activos.length === 1) {
      throw new BadRequestException({
        codigo: 'ULTIMO_LOCAL',
        mensaje:
          'No puedes eliminar tu único local. Edítalo o crea otro antes.',
      });
    }
    if (local.esPrincipal) {
      throw new BadRequestException({
        codigo: 'REASIGNAR_PRINCIPAL_PRIMERO',
        mensaje: 'Marca otro local como principal antes de eliminar este',
      });
    }
    const pedidosActivos = await this.prisma.pedido.count({
      where: {
        localId: local.id,
        estado: { in: [...ESTADOS_PEDIDO_QUE_USAN_LOCAL] },
      },
    });
    if (pedidosActivos > 0) {
      throw new ConflictException({
        codigo: 'LOCAL_CON_PEDIDOS_ACTIVOS',
        mensaje:
          pedidosActivos === 1
            ? 'Este local tiene 1 pedido en curso. Podrás eliminarlo cuando termine.'
            : `Este local tiene ${pedidosActivos} pedidos en curso. Podrás eliminarlo cuando terminen.`,
      });
    }

    await this.prisma.local.update({
      where: { id: local.id },
      data: { activo: false },
    });
    this.logger.log(`Local eliminado id=${local.id} vendedor=${perfil.id}`);
  }

  // ──────────────────────────────────────────────────
  // Uso desde otros módulos
  // ──────────────────────────────────────────────────

  /** Locales activos de un perfil, con su zona; el principal primero. */
  async listarDePerfil(perfil: PerfilVendedor): Promise<LocalDto[]> {
    const locales = await this.localesActivos(perfil);
    return Promise.all(
      locales.map(async (local) =>
        LocalDto.desde(
          local,
          await this.geo.resolverZona(local.latitud, local.longitud),
        ),
      ),
    );
  }

  /**
   * Local del que sale un pedido nuevo.
   * - Con `localId`: debe ser un local activo del vendedor.
   * - Sin `localId` y un solo local: se usa ese.
   * - Sin `localId` y varios locales: error, la elección es obligatoria.
   */
  async resolverLocalDePedido(
    perfil: PerfilVendedor,
    localId: string | undefined,
  ): Promise<Local> {
    const activos = await this.localesActivos(perfil);
    if (localId) {
      const elegido = activos.find((l) => l.id === localId);
      if (!elegido) {
        throw new BadRequestException({
          codigo: 'PEDIDO_LOCAL_INVALIDO',
          mensaje: 'El local elegido no existe o ya no está disponible',
        });
      }
      return elegido;
    }
    if (activos.length > 1) {
      throw new BadRequestException({
        codigo: 'PEDIDO_LOCAL_REQUERIDO',
        mensaje:
          'Tienes más de un local: elige desde cuál se envía este pedido. Si no ves la opción, actualiza la app.',
      });
    }
    return activos[0];
  }

  // ──────────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────────

  /**
   * Locales activos del vendedor (principal primero). Si todavía no tiene
   * ninguno —perfil creado antes de que existieran los locales— se crea el
   * principal a partir de su domicilio.
   */
  private async localesActivos(perfil: PerfilVendedor): Promise<Local[]> {
    const buscar = () =>
      this.prisma.local.findMany({
        where: { vendedorId: perfil.id, activo: true },
        orderBy: [{ esPrincipal: 'desc' }, { creadoEn: 'asc' }],
      });
    const locales = await buscar();
    if (locales.length > 0) return locales;
    await this.prisma.$transaction((tx) =>
      sincronizarLocalPrincipal(tx, perfil),
    );
    return buscar();
  }

  private exigirNombreLibre(locales: Local[], nombre: string): void {
    const buscado = nombre.toLocaleLowerCase('es');
    if (locales.some((l) => l.nombre.toLocaleLowerCase('es') === buscado)) {
      throw new ConflictException({
        codigo: 'LOCAL_NOMBRE_DUPLICADO',
        mensaje: 'Ya tienes un local con ese nombre',
      });
    }
  }

  private async exigirCobertura(latitud: number, longitud: number) {
    const zona = await this.geo.resolverZona(latitud, longitud);
    if (!zona) {
      throw new BadRequestException({
        codigo: 'LOCAL_FUERA_DE_COBERTURA',
        mensaje:
          'La ubicación está fuera de las zonas donde operamos. Mueve el punto dentro de la zona de cobertura.',
      });
    }
    return zona;
  }

  private noEncontrado(): NotFoundException {
    return new NotFoundException({
      codigo: 'LOCAL_NO_ENCONTRADO',
      mensaje: 'El local no existe',
    });
  }

  private async requerirPerfilVendedor(
    usuario: Usuario,
  ): Promise<PerfilVendedor> {
    if (usuario.rol !== 'VENDEDOR') {
      throw new ForbiddenException({
        codigo: 'SOLO_VENDEDORES',
        mensaje: 'Solo los usuarios con rol VENDEDOR pueden gestionar locales',
      });
    }
    const perfil = await this.prisma.perfilVendedor.findUnique({
      where: { usuarioId: usuario.id },
    });
    if (!perfil) {
      throw new ForbiddenException({
        codigo: 'PERFIL_VENDEDOR_NO_ENCONTRADO',
        mensaje: 'El usuario no tiene perfil de vendedor',
      });
    }
    return perfil;
  }
}
