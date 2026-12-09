import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import type { Usuario } from '../../generated/prisma/client.js';
import {
  compararContrasena,
  hashearContrasena,
} from '../../comun/utiles/contrasena.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { CerrarSesionDto } from './dto/cerrar-sesion.dto.js';
import { CompletarRegistroDto } from './dto/completar-registro.dto.js';
import { GoogleSignInDto } from './dto/google-sign-in.dto.js';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto.js';
import { RefrescarDto } from './dto/refrescar.dto.js';
import { RegistrarDto, RolRegistrable } from './dto/registrar.dto.js';
import { RespuestaAutenticacionDto } from './dto/respuesta-autenticacion.dto.js';
import { UsuarioPublicoDto } from './dto/usuario-publico.dto.js';
import { sincronizarLocalPrincipal } from '../locales/locales.utiles.js';
import { GoogleVerificadorServicio } from './google-verificador.servicio.js';
import { RecuperacionContrasenaServicio } from './recuperacion-contrasena.servicio.js';
import { VerificacionCorreoServicio } from './verificacion-correo.servicio.js';

interface ContextoPeticion {
  userAgent?: string;
  direccionIp?: string;
}

interface PayloadRefresco {
  sub: string;
  jti: string;
}

@Injectable()
export class AutenticacionServicio {
  private readonly logger = new Logger(AutenticacionServicio.name);

  constructor(
    private readonly prisma: PrismaServicio,
    private readonly jwtService: JwtService,
    private readonly verificacionCorreo: VerificacionCorreoServicio,
    private readonly recuperacionContrasena: RecuperacionContrasenaServicio,
    private readonly googleVerificador: GoogleVerificadorServicio,
  ) {}

  async registrar(
    dto: RegistrarDto,
    contexto: ContextoPeticion = {},
  ): Promise<RespuestaAutenticacionDto> {
    const emailExiste = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });
    if (emailExiste) throw new ConflictException('El email ya está registrado');

    const telefonoCompleto = `+503${dto.telefono}`;

    const telefonoExiste = await this.prisma.usuario.findUnique({
      where: { telefono: telefonoCompleto },
    });
    if (telefonoExiste)
      throw new ConflictException('El teléfono ya está registrado');

    if (dto.rol === RolRegistrable.VENDEDOR) {
      if (
        !dto.nombreNegocio ||
        !dto.direccion ||
        dto.latitud === undefined ||
        dto.longitud === undefined
      ) {
        throw new BadRequestException(
          'Para rol VENDEDOR se requieren nombreNegocio, direccion, latitud y longitud',
        );
      }
    }

    const hash = await hashearContrasena(dto.contrasena);

    const usuario = await this.prisma.$transaction(async (tx) => {
      const creado = await tx.usuario.create({
        data: {
          email: dto.email,
          telefono: telefonoCompleto,
          hashContrasena: hash,
          nombreCompleto: dto.nombreCompleto,
          rol: dto.rol,
          estado: 'PENDIENTE_VERIFICACION',
          registroCompleto: true,
        },
      });

      if (dto.rol === RolRegistrable.VENDEDOR) {
        const perfil = await tx.perfilVendedor.create({
          data: {
            usuarioId: creado.id,
            nombreNegocio: dto.nombreNegocio!,
            direccion: dto.direccion!,
            latitud: dto.latitud!,
            longitud: dto.longitud!,
          },
        });
        // El domicilio del registro es el primer local del vendedor.
        await sincronizarLocalPrincipal(tx, perfil);
      }

      return creado;
    });

    // Disparo fire-and-forget: el registro no debe fallar si SMTP cae.
    this.verificacionCorreo
      .generarYEnviar(usuario)
      .catch((err) =>
        this.logger.error('Falló envío de verificación de correo', err),
      );

    return this.emitirPar(usuario, contexto);
  }

  async reenviarVerificacionCorreo(usuario: Usuario): Promise<void> {
    if (usuario.correoVerificadoEn) {
      throw new BadRequestException('El correo ya está verificado');
    }
    await this.verificacionCorreo.generarYEnviar(usuario);
  }

  async verificarCorreo(token: string): Promise<void> {
    await this.verificacionCorreo.verificar(token);
  }

  async solicitarRecuperacionContrasena(email: string): Promise<void> {
    await this.recuperacionContrasena.solicitar(email);
  }

  async confirmarRecuperacionContrasena(
    email: string,
    codigo: string,
    nuevaContrasena: string,
  ): Promise<void> {
    await this.recuperacionContrasena.confirmar(email, codigo, nuevaContrasena);
  }

  async iniciarSesion(
    dto: IniciarSesionDto,
    contexto: ContextoPeticion = {},
  ): Promise<RespuestaAutenticacionDto> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { email: dto.email },
    });
    if (!usuario) throw new UnauthorizedException('Credenciales inválidas');

    // Cuentas creadas vía Google no tienen hashContrasena: no permitir login
    // local. Mensaje genérico para no filtrar el método de registro.
    if (!usuario.hashContrasena)
      throw new UnauthorizedException('Credenciales inválidas');

    const coincide = await compararContrasena(
      dto.contrasena,
      usuario.hashContrasena,
    );
    if (!coincide) throw new UnauthorizedException('Credenciales inválidas');

    if (usuario.estado === 'SUSPENDIDO' || usuario.estado === 'INACTIVO') {
      throw new UnauthorizedException('La cuenta no está activa');
    }

    const actualizado = await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: { ultimoIngresoEn: new Date() },
      include: {
        perfilAdmin: true,
        perfilVendedor: true,
        perfilRepartidor: true,
      },
    });

    return this.emitirPar(actualizado, contexto);
  }

  /**
   * Autentica con un idToken de Google y emite par de tokens.
   *
   * Reglas de auto-enlace (anti-secuestro):
   *  A. No existe usuario con ese email → se crea (sin telefono, sin password,
   *     correoVerificadoEn=now, registroCompleto=false, rol=VENDEDOR).
   *  B. Existe por email, googleId null y correoVerificadoEn null → se enlaza
   *     y se purga la contrasena. Justificación: el método local nunca se
   *     verificó; Google sí. Quien creó la cuenta local pierde acceso.
   *  C. Existe por email, googleId null y correoVerificadoEn != null → se
   *     enlaza sin purgar. Ambos métodos quedan válidos.
   *  D. Existe por googleId con mismo sub → se usa directamente.
   *  E. Existe por email pero googleId != null && googleId !== sub → 409.
   */
  async iniciarSesionConGoogle(
    dto: GoogleSignInDto,
    contexto: ContextoPeticion = {},
  ): Promise<RespuestaAutenticacionDto> {
    const payload = await this.googleVerificador.verificar(dto.idToken);

    if (!payload.emailVerificado) {
      throw new UnauthorizedException('Correo no verificado en Google');
    }

    // Buscar primero por googleId (camino D), luego por email.
    let usuario = await this.prisma.usuario.findUnique({
      where: { googleId: payload.sub },
    });

    if (!usuario) {
      usuario = await this.prisma.usuario.findUnique({
        where: { email: payload.email },
      });

      if (usuario) {
        // Caso E: email asociado a otra cuenta de Google.
        if (usuario.googleId && usuario.googleId !== payload.sub) {
          throw new ConflictException(
            'Este correo ya está asociado a otra cuenta de Google',
          );
        }

        // Caso B: enlazar y purgar contraseña.
        // Caso C: enlazar sin purgar.
        if (!usuario.googleId) {
          const correoVerificadoEnPrevio = usuario.correoVerificadoEn;
          const debePurgar = correoVerificadoEnPrevio === null;
          usuario = await this.prisma.usuario.update({
            where: { id: usuario.id },
            data: {
              googleId: payload.sub,
              correoVerificadoEn: correoVerificadoEnPrevio ?? new Date(),
              estado: 'ACTIVO',
              urlAvatar: usuario.urlAvatar ?? payload.urlFoto,
              ...(debePurgar ? { hashContrasena: null } : {}),
            },
          });
          if (debePurgar) {
            // Revoca cualquier sesion previa abierta con el método local.
            await this.prisma.tokenRefresco.updateMany({
              where: { usuarioId: usuario.id, revocadoEn: null },
              data: { revocadoEn: new Date() },
            });
          }
        }
      } else {
        // Caso A: crear usuario nuevo. Si dispara P2002 (race con doble tap)
        // recuperamos el usuario existente y reintentamos los caminos D/B/C.
        try {
          usuario = await this.prisma.usuario.create({
            data: {
              email: payload.email,
              googleId: payload.sub,
              nombreCompleto: payload.nombre,
              urlAvatar: payload.urlFoto,
              rol: 'VENDEDOR',
              estado: 'ACTIVO',
              correoVerificadoEn: new Date(),
              registroCompleto: false,
              hashContrasena: null,
              telefono: null,
            },
          });
        } catch (e) {
          this.logger.warn(
            `Race detectado al crear usuario Google ${payload.email}, reintentando`,
          );
          usuario = await this.prisma.usuario.findUnique({
            where: { googleId: payload.sub },
          });
          if (!usuario) {
            throw e;
          }
        }
      }
    }

    // Actualizar ultimoIngresoEn (sin esperar al refresh subsiguiente).
    usuario = await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: { ultimoIngresoEn: new Date() },
      include: {
        perfilAdmin: true,
        perfilVendedor: true,
        perfilRepartidor: true,
      },
    });

    return this.emitirPar(usuario, contexto);
  }

  /**
   * Completa el registro de un usuario creado vía OAuth. Setea telefono +
   * crea/actualiza PerfilVendedor y pone registroCompleto=true. Idempotente
   * gracias al upsert sobre PerfilVendedor.
   */
  async completarRegistro(
    usuarioId: string,
    dto: CompletarRegistroDto,
  ): Promise<UsuarioPublicoDto> {
    const telefonoCompleto = `+503${dto.telefono}`;

    // const colision = await this.prisma.usuario.findUnique({
    //   where: { telefono: telefonoCompleto },
    // });
    // if (colision && colision.id !== usuarioId) {
    //   throw new ConflictException('El teléfono ya está registrado');
    // }

    const actualizado = await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: usuarioId },
        data: {
          telefono: telefonoCompleto,
          registroCompleto: true,
        },
      });

      const perfil = await tx.perfilVendedor.upsert({
        where: { usuarioId },
        create: {
          usuarioId,
          nombreNegocio: dto.nombreNegocio,
          direccion: dto.direccion,
          latitud: dto.latitud,
          longitud: dto.longitud,
        },
        update: {
          nombreNegocio: dto.nombreNegocio,
          direccion: dto.direccion,
          latitud: dto.latitud,
          longitud: dto.longitud,
        },
      });
      await sincronizarLocalPrincipal(tx, perfil);

      return tx.usuario.findUniqueOrThrow({
        where: { id: usuarioId },
        include: { perfilVendedor: true },
      });
    });

    return UsuarioPublicoDto.desde(actualizado);
  }

  async refrescar(
    dto: RefrescarDto,
    contexto: ContextoPeticion = {},
  ): Promise<RespuestaAutenticacionDto> {
    let payload: PayloadRefresco;
    try {
      payload = await this.jwtService.verifyAsync<PayloadRefresco>(
        dto.tokenRefresco,
        {
          secret: process.env.JWT_REFRESH_SECRET as string,
        },
      );
    } catch {
      throw new UnauthorizedException('Token de refresco inválido');
    }

    const registro = await this.prisma.tokenRefresco.findUnique({
      where: { token: dto.tokenRefresco },
    });
    if (!registro || registro.revocadoEn || registro.expiraEn <= new Date()) {
      throw new UnauthorizedException('Token de refresco inválido');
    }
    if (registro.usuarioId !== payload.sub) {
      throw new UnauthorizedException('Token de refresco inválido');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
    });
    if (
      !usuario ||
      usuario.estado === 'SUSPENDIDO' ||
      usuario.estado === 'INACTIVO'
    ) {
      throw new UnauthorizedException('Usuario no autorizado');
    }

    await this.prisma.tokenRefresco.update({
      where: { id: registro.id },
      data: { revocadoEn: new Date() },
    });

    return this.emitirPar(usuario, contexto);
  }

  async cerrarSesion(usuarioId: string, dto: CerrarSesionDto): Promise<void> {
    const registro = await this.prisma.tokenRefresco.findUnique({
      where: { token: dto.tokenRefresco },
    });
    if (!registro || registro.usuarioId !== usuarioId) {
      // No revelamos si el token existe o pertenece a otro usuario.
      return;
    }
    if (registro.revocadoEn) return;

    await this.prisma.tokenRefresco.update({
      where: { id: registro.id },
      data: { revocadoEn: new Date() },
    });
  }

  private async emitirPar(
    usuario: any,
    contexto: ContextoPeticion,
  ): Promise<RespuestaAutenticacionDto> {
    const tokenAcceso = await this.jwtService.signAsync(
      { sub: usuario.id, rol: usuario.rol },
      {
        secret: process.env.JWT_ACCESS_SECRET as string,
        expiresIn: (process.env.JWT_ACCESS_EXPIRES ??
          '15m') as unknown as number,
      },
    );

    const jti = randomUUID();
    const tokenRefresco = await this.jwtService.signAsync(
      { sub: usuario.id, jti },
      {
        secret: process.env.JWT_REFRESH_SECRET as string,
        expiresIn: (process.env.JWT_REFRESH_EXPIRES ??
          '30d') as unknown as number,
      },
    );

    const expiraEn = this.calcularExpiracion(
      process.env.JWT_REFRESH_EXPIRES ?? '30d',
    );

    await this.prisma.tokenRefresco.create({
      data: {
        usuarioId: usuario.id,
        token: tokenRefresco,
        expiraEn,
        userAgent: contexto.userAgent ?? null,
        direccionIp: contexto.direccionIp ?? null,
      },
    });

    // Cargamos el perfil de vendedor (si existe) para que la respuesta de
    // autenticación lo incluya y la app pueda mostrar la sección de negocio.
    const usuarioConPerfil = await this.prisma.usuario.findUnique({
      where: { id: usuario.id },
      include: { perfilVendedor: true },
    });

    return {
      usuario: UsuarioPublicoDto.desde(usuarioConPerfil ?? usuario),
      tokenAcceso,
      tokenRefresco,
    };
  }

  private calcularExpiracion(expresion: string): Date {
    const match = /^(\d+)([smhd])$/.exec(expresion);
    if (!match) {
      // Si el formato no es reconocible, se asume 30 días.
      return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }
    const valor = Number(match[1]);
    const factores = {
      s: 1_000,
      m: 60_000,
      h: 3_600_000,
      d: 86_400_000,
    } as const;
    const factor = factores[match[2] as keyof typeof factores];
    return new Date(Date.now() + valor * factor);
  }
}
