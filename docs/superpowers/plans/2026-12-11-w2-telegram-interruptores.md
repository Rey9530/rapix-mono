# W2 – Aviso por Telegram e interruptores de la coordinación: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** cuando una coordinación de entrega pasa a una persona, avisar a un grupo de Telegram con un enlace a la conversación. Además, poner en el panel tres interruptores auditados: WhatsApp general, WhatsApp por vendedor y Telegram.

**Arquitectura:**
- Una tabla de una fila (`ajustes_coordinacion`) y una columna en `perfiles_vendedor`, leídas sin caché por un servicio de ajustes dentro del módulo `coordinacion-entrega`.
- Un servicio de Telegram, que pasa por la compuerta de envíos salientes, envía el aviso desde `avisarEscalada`.
- El panel Angular lee y cambia los ajustes por cinco endpoints nuevos de `CoordinacionEntregaControlador`.

**Tecnología:** NestJS 11 + Prisma 7 (ESM) + PostgreSQL, Jest con `--experimental-vm-modules`, axios, Angular (standalone + signals) con Karma/Jasmine, Python y Puppeteer para la verificación local.

**Diseño:** [`docs/DISENOS_FASE_4.md`](../../DISENOS_FASE_4.md), sección «W2 – Aviso por Telegram e interruptores de la coordinación». Leerla antes de empezar: el plan argumenta desde ella.

## Restricciones globales

- **Idioma y nombres.** Todo en español: identificadores, rutas, columnas, enums y comentarios. Sin tildes en los identificadores; sí en textos de UI y comentarios. Casing según `CLAUDE.md`.
- **Envíos.** Prohibido enviar mensajes reales desde local: `MODO_SALIENTE=dry-run` y `TELEGRAM_BOT_TOKEN` vacío en `backend/.env` del worktree. Se trabaja solo en `F:\rapix-dic`; nunca en `F:\delivery-system-docs`.
- **Arranque y producción.** El backend se levanta solo con `entorno-local/scripts/arrancar-backend.ps1`, que corre el preflight y la guardia de red. Sin push, sin despliegue y sin migraciones fuera de la base local.
- **Datos personales.** Ningún dato real en commits, fixtures, logs versionados ni capturas. En Telegram no va ni el nombre, ni el teléfono, ni la dirección del destinatario.
- **El token de Telegram.** Nunca aparece en logs: ni la URL de la API, ni `error.message` ni `error.config` de axios.
- **Baileys.** No se toca: ni `confirmacion-entrega`, ni `whatsapp`, ni su listener.
- **Commits.** Un solo commit de implementación al final («un commit por ítem»), en Conventional Commits en español: `feat: aviso por Telegram e interruptores de la coordinación de entrega (W2)`. Las tareas no hacen commit; el revisor de cada tarea mira el diff del árbol de trabajo.
- **Textos fijos del diseño:**
  - Aviso: `🔔 Coordinación de entrega: requiere atención` / `Paquete {código} · Motivo: {motivo}` / `Abrir conversación: {URL_PANEL_ADMIN}/coordinacion-entregas?hilo={id}`.
  - Prueba: `✅ Prueba de avisos de Rapix: el bot y el grupo están bien configurados.`
  - Confirmación al apagar: `Los paquetes recogidos desde ahora no recibirán mensajes y no se enviarán recordatorios. ¿Apagar?`
  - Franja: `La coordinación por WhatsApp está apagada desde Configuración`.
  - Canal del servidor: `El servidor no usa WhatsApp Cloud API (COORDINACION_ENTREGA_CANAL = {valor})`.
  - Telegram sin configurar: `Falta configurar el bot en el servidor`.
- **Tests:**
  - Backend: `yarn test <ruta>` desde `backend/`.
  - Admin: `npx ng test --watch=false --browsers=ChromeHeadless` desde `admin/`. Serán los primeros specs del admin; si Karma no arranca, se arregla en la Tarea 6 antes de seguir.

## Puntos a vigilar en la revisión

1. **El token de Telegram en el log.** Un fallo de axios incluye la URL con el token. Solo se registra `error.response?.status ?? error.code`. Lo prueba la Tarea 1 (`no registra el token cuando falla`).
2. **`GET /coordinacion-entrega/ajustes` capturado por `GET :hiloId`.** Nest resuelve en orden de declaración y `ParseUUIDPipe` respondería 400. Las rutas nuevas se declaran antes de `@Get(':hiloId')`. Lo prueba la Tarea 9 (`GET ajustes → 200`).
3. **El recordatorio atrasado al volver a encender.** Con WhatsApp general apagado el recordatorio se marca hecho (`recordatorioEnviadoEn`) sin enviarse; si no se marcara, saldría al encender. Lo prueba la Tarea 9 (`no sale recordatorio al volver a encender`).
4. **Redirección abierta tras iniciar sesión.** `?retorno=//otro.sitio`, `https://…` o `/\otro.sitio` deben ignorarse y llevar al tablero. Lo prueba la Tarea 8 (`rutaRetornoSegura`).
5. **Base sin la fila `global`.** Si la migración no insertó la fila, o alguien la borró, todo se considera encendido, y el `PATCH` la crea (upsert). Lo prueba la Tarea 2 (`sin fila global, todo encendido` y `actualizar sin fila global la crea`).

---

## Estructura de archivos

**Backend** (`backend/`):

| Archivo | Responsabilidad |
|---|---|
| `prisma/schema.prisma` | Modelo `AjustesCoordinacion`; columna `PerfilVendedor.coordinacionWhatsappActiva` |
| `prisma/migrations/20261211090000_agregar_ajustes_coordinacion/migration.sql` | Tabla, columna y fila `global` |
| `src/comun/compuerta-saliente/compuerta-saliente.servicio.ts` | `CanalSaliente` admite `'TELEGRAM'` |
| `src/config/esquema-validacion.ts`, `.env.example` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `URL_PANEL_ADMIN` |
| `src/modulos/coordinacion-entrega/telegram/texto-aviso-escalada.ts` (+ `.spec.ts`) | Texto del aviso y de la prueba (funciones puras) |
| `src/modulos/coordinacion-entrega/telegram/telegram.servicio.ts` (+ `.spec.ts`) | Envío al grupo del equipo |
| `src/modulos/coordinacion-entrega/ajustes-coordinacion.servicio.ts` (+ `.spec.ts`) | Lectura y escritura de interruptores, auditoría y «último cambio» |
| `src/modulos/coordinacion-entrega/coordinacion-entrega.servicio.ts` (+ `.spec.ts` nuevo) | `PAUSADA`, `VENDEDOR_PAUSADO` y recordatorio suprimido |
| `src/modulos/coordinacion-entrega/efectos-coordinacion.servicio.ts` (+ `.spec.ts` nuevo) | `avisarEscalada` también avisa por Telegram |
| `src/modulos/coordinacion-entrega/coordinacion-entrega.controlador.ts`, `dto/coordinacion-entrega.dto.ts` | Cinco endpoints y 409 en el inicio manual |
| `src/modulos/coordinacion-entrega/coordinacion-entrega.modulo.ts` | Registrar `TelegramServicio` y `AjustesCoordinacionServicio` |
| `src/modulos/coordinacion-entrega/README.md` | Documentar interruptores y Telegram |

**Entorno local:**
- `entorno-local/scripts/verificar-entorno-seguro.mjs`: el preflight exige `TELEGRAM_BOT_TOKEN` vacío.
- `entorno-local/scripts/probar-coordinacion-entrega.py`: escenarios nuevos de interruptores y Telegram.
- `entorno-local/scripts/admin-coordinacion.mjs`: capturas de las tres pantallas.

**Admin** (`admin/src/app/`):

| Archivo | Responsabilidad |
|---|---|
| `nucleo/modelos/coordinacion-entrega.modelo.ts` | Tipos de ajustes |
| `nucleo/datos/coordinacion-entrega.servicio.ts` | Cinco llamadas nuevas |
| `components/configuracion/interruptores-coordinacion.ts` (+ `.spec.ts`) | Estado deshabilitado y avisos de cada interruptor (puro) |
| `components/configuracion/configuracion.ts` / `.html` | Sección «Coordinación de entregas» |
| `components/usuarios/usuario-detalle.modal.ts` / `.html` | Interruptor por vendedor |
| `components/coordinacion-entrega/coordinacion-entrega.ts` / `.html` | `?hilo=` y franja de aviso |
| `nucleo/autenticacion/ruta-retorno.ts` (+ `.spec.ts`) | `rutaRetornoSegura` (puro) |
| `nucleo/autenticacion/autenticacion.guardia.ts`, `auth/login/login.ts` | `?retorno=` |

---

### Tarea 1: Envío a Telegram

**Archivos:**
- Modificar: `backend/src/comun/compuerta-saliente/compuerta-saliente.servicio.ts` (tipo `CanalSaliente`)
- Modificar: `backend/src/config/esquema-validacion.ts` (junto al bloque de `COORDINACION_ENTREGA_CANAL`), `backend/.env.example` (junto a las líneas 144-148)
- Modificar: `entorno-local/scripts/verificar-entorno-seguro.mjs` (lista de credenciales vacías, ~línea 99; lista de variables de proceso, ~línea 170)
- Crear: `backend/src/modulos/coordinacion-entrega/telegram/texto-aviso-escalada.ts`, `texto-aviso-escalada.spec.ts`
- Crear: `backend/src/modulos/coordinacion-entrega/telegram/telegram.servicio.ts`, `telegram.servicio.spec.ts`

**Interfaces:**
- Produce:
  - `textoAvisoEscalada(p: { codigoSeguimiento: string; motivo: string; urlPanel: string; hiloId: string }): string`
  - `TEXTO_PRUEBA_TELEGRAM: string`
  - `type ResultadoTelegram = { enviado: true } | { enviado: false; motivo: 'SIN_CONFIGURAR' | 'SIMULADO' | 'ERROR' }`
  - `TelegramServicio` (`@Injectable`, `OnModuleInit`), con:
    - `get configurado(): boolean`
    - `enviarAlEquipo(texto: string, accion: string, referencia?: Record<string, string | null>): Promise<ResultadoTelegram>`, que nunca lanza.

- [ ] **Paso 1: Tests del texto, en `texto-aviso-escalada.spec.ts`**

```ts
it('arma el aviso con enlace', () => {
  expect(textoAvisoEscalada({ codigoSeguimiento: 'RPX-0001', motivo: 'pidió hablar con una persona', urlPanel: 'https://admin.rapix.test', hiloId: 'h-1' }))
    .toBe('🔔 Coordinación de entrega: requiere atención\nPaquete RPX-0001 · Motivo: pidió hablar con una persona\nAbrir conversación: https://admin.rapix.test/coordinacion-entregas?hilo=h-1');
});
it('omite la línea del enlace sin URL_PANEL_ADMIN', () => {
  expect(textoAvisoEscalada({ codigoSeguimiento: 'RPX-0001', motivo: 'm', urlPanel: '', hiloId: 'h-1' }))
    .toBe('🔔 Coordinación de entrega: requiere atención\nPaquete RPX-0001 · Motivo: m');
});
it('no duplica la barra si la URL termina en /', () => {
  expect(textoAvisoEscalada({ codigoSeguimiento: 'X', motivo: 'm', urlPanel: 'https://a.test/', hiloId: 'h' }))
    .toContain('https://a.test/coordinacion-entregas?hilo=h');
});
```

- [ ] **Paso 2:** `yarn test src/modulos/coordinacion-entrega/telegram/texto-aviso-escalada.spec.ts` → FALLA (no existe el módulo).

- [ ] **Paso 3: Implementar `textoAvisoEscalada` y `TEXTO_PRUEBA_TELEGRAM`** con el texto exacto de «Restricciones globales». A la URL se le quitan las barras finales.

- [ ] **Paso 4: Tests del servicio, en `telegram.servicio.spec.ts`**

Se usa `jest.spyOn(axios, 'post')`, como en `mapas.servicio.spec.ts`. La configuración falsa es `{ get: (k) => valores[k] }` y la compuerta falsa es `{ permitir: jest.fn(() => permitido) }`.

| Test | Lo que comprueba |
|---|---|
| `en dry-run no llama a Telegram` | La compuerta devuelve `false` → `{ enviado: false, motivo: 'SIMULADO' }`; `axios.post` no se llamó; `permitir` se llamó con `canal: 'TELEGRAM'` |
| `sin token o sin chat no envía` | La compuerta permite y no hay `TELEGRAM_CHAT_ID` → `{ enviado: false, motivo: 'SIN_CONFIGURAR' }`; `axios.post` no se llamó |
| `envía al chat del equipo` | `axios.post` se llamó con `'https://api.telegram.org/bot<token>/sendMessage'`, con un cuerpo que tiene `chat_id`, `text` y `link_preview_options: { is_disabled: true }`, y con `{ timeout: 5000 }` → `{ enviado: true }` |
| `no registra el token cuando falla` | `axios.post` rechaza un error cuya `message` contiene el token → `{ enviado: false, motivo: 'ERROR' }`; ningún mensaje de `Logger.prototype.error`/`warn` (espiados) contiene el token |

- [ ] **Paso 5:** `yarn test src/modulos/coordinacion-entrega/telegram` → FALLA.

- [ ] **Paso 6: Implementar `TelegramServicio`.**
  - Primero pregunta a la compuerta: así, en local, sin token, se ve `[DRY-RUN] canal=TELEGRAM` en el log. Después comprueba la configuración.
  - `onModuleInit` advierte una vez si `!configurado`.
  - Tiempo máximo: 5000 ms.
  - El error se registra como `Fallo enviando aviso por Telegram: accion=<accion> error=<status|code>`.
  - Añadir `'TELEGRAM'` a `CanalSaliente`.

- [ ] **Paso 7: Variables y preflight.**
  - Variables nuevas, opcionales y con `allow('')`: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `URL_PANEL_ADMIN` (esta con `.uri()` si no está vacía). Van en `esquema-validacion.ts` y en `.env.example`, con un comentario sobre qué es cada una, y en `URL_PANEL_ADMIN` el aviso de que `FRONTEND_URL` no sirve para el enlace.
  - En el preflight, `TELEGRAM_BOT_TOKEN` va en la lista de credenciales que deben estar vacías y en la de variables de proceso.

- [ ] **Paso 8: Verificar.**
  - `yarn test src/modulos/coordinacion-entrega/telegram` → PASA.
  - `node entorno-local/scripts/verificar-entorno-seguro.mjs` → `ENTORNO SEGURO`.
  - Con `TELEGRAM_BOT_TOKEN=x` temporal en `backend/.env` → falla con `TELEGRAM_BOT_TOKEN debe estar vacío en el entorno local.` Después, quitarlo.

### Tarea 2: Datos y servicio de ajustes

**Archivos:**
- Modificar: `backend/prisma/schema.prisma` (después de `model VersionApp`; columna en `PerfilVendedor`, tras `contactoWhatsappAutorizadoEn`)
- Crear: `backend/prisma/migrations/20261211090000_agregar_ajustes_coordinacion/migration.sql`
- Crear: `backend/src/modulos/coordinacion-entrega/ajustes-coordinacion.servicio.ts`, `ajustes-coordinacion.servicio.spec.ts`

**Interfaces:**
- Consume: `TelegramServicio.configurado` (Tarea 1); `AuditoriaServicio.registrar(input: RegistroAuditoriaInput)` (módulo global).
- Produce (en `ajustes-coordinacion.servicio.ts`):
  - `ACCION_AUDITORIA = { WHATSAPP_GENERAL: 'COORDINACION_WHATSAPP_GENERAL', TELEGRAM_GENERAL: 'COORDINACION_TELEGRAM_GENERAL', WHATSAPP_VENDEDOR: 'COORDINACION_WHATSAPP_VENDEDOR' } as const`
  - `interface AjustesGenerales { whatsappActivo: boolean; telegramActivo: boolean }`
  - `interface UltimoCambio { usuario: string | null; fecha: Date }`
  - `interface VistaAjustes extends AjustesGenerales { canalServidor: string; telegramConfigurado: boolean; ultimoCambio: { whatsappActivo: UltimoCambio | null; telegramActivo: UltimoCambio | null } }`
  - `interface AjustesVendedor { activa: boolean; consentimiento: { autorizado: boolean; autorizadoEn: Date | null }; ultimoCambio: UltimoCambio | null }`
  - `AjustesCoordinacionServicio`, construido con `(prisma: PrismaServicio, auditoria: AuditoriaServicio, config: ConfigService, telegram: TelegramServicio)`:
    - `generales(): Promise<AjustesGenerales>`
    - `vista(): Promise<VistaAjustes>`. `canalServidor` es `COORDINACION_ENTREGA_CANAL ?? 'baileys'`.
    - `actualizarGenerales(cambios: Partial<AjustesGenerales>, adminId: string): Promise<VistaAjustes>`
    - `vendedor(usuarioId: string): Promise<AjustesVendedor>`. Lanza `NotFoundException({ codigo: 'PERFIL_VENDEDOR_NO_ENCONTRADO' })`.
    - `actualizarVendedor(usuarioId: string, activa: boolean, adminId: string): Promise<AjustesVendedor>`

- [ ] **Paso 1: Esquema y migración.**
  - Modelo `AjustesCoordinacion`:
    - `id String @id @default("global")`
    - `whatsappActivo Boolean @default(true)`
    - `telegramActivo Boolean @default(true)`
    - `actualizadoEn DateTime @updatedAt`
    - `@@map("ajustes_coordinacion")`
  - Columna `coordinacionWhatsappActiva Boolean @default(true)` en `PerfilVendedor`.
  - El SQL se escribe a mano, con el mismo estilo de encabezado que `20261210090000_agregar_coordinacion_entrega` («Solo añade; no modifica datos»). El cuerpo es exactamente el DDL que generaría Prisma, más la fila:

```sql
CREATE TABLE "ajustes_coordinacion" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "whatsappActivo" BOOLEAN NOT NULL DEFAULT true,
    "telegramActivo" BOOLEAN NOT NULL DEFAULT true,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ajustes_coordinacion_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "perfiles_vendedor" ADD COLUMN "coordinacionWhatsappActiva" BOOLEAN NOT NULL DEFAULT true;
INSERT INTO "ajustes_coordinacion" ("id", "whatsappActivo", "telegramActivo", "actualizadoEn")
VALUES ('global', true, true, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
```

- [ ] **Paso 2: Aplicar en local.**
  - Antes, `node entorno-local/scripts/verificar-entorno-seguro.mjs` → `ENTORNO SEGURO`: confirma que `DATABASE_URL` apunta a `localhost:55442`.
  - Luego, `npx prisma migrate deploy && npx prisma generate`.
  - Esperado: `1 migration applied`. `docker exec rapix-dic-postgres-1 psql -U postgres -d rapix_dic -c 'select * from ajustes_coordinacion'` → una fila `global`, con `t` y `t`.

- [ ] **Paso 3: Tests, en `ajustes-coordinacion.servicio.spec.ts`.**

Con un `PrismaFalso` en memoria, al estilo de `locales.servicio.spec.ts`, con lo justo:
- `ajustesCoordinacion.findUnique` y `upsert`.
- `perfilVendedor.findUnique` y `update`.
- `registroAuditoria.findFirst`.

Y una `AuditoriaFalsa` que guarda las llamadas a `registrar`.

| Test | Lo que comprueba |
|---|---|
| `sin fila global, todo encendido` | `generales()` → `{ whatsappActivo: true, telegramActivo: true }` |
| `actualizar sin fila global la crea` | `actualizarGenerales({ whatsappActivo: false }, 'admin-1')` → la fila existe con `whatsappActivo: false, telegramActivo: true` |
| `audita solo lo que cambia` | Con `whatsappActivo: true`, `actualizarGenerales({ whatsappActivo: true, telegramActivo: false })` → una sola llamada a `registrar`, con `{ usuarioId: 'admin-1', accion: 'COORDINACION_TELEGRAM_GENERAL', tipoEntidad: 'AjustesCoordinacion', entidadId: 'global', metadatos: { activo: false } }` |
| `vista trae el último cambio con el nombre` | Con un registro falso de `{ creadoEn, usuario: { nombreCompleto: 'Ana Prueba' } }` → `vista().ultimoCambio.whatsappActivo` es `{ usuario: 'Ana Prueba', fecha }`; `canalServidor` refleja la configuración; `telegramConfigurado` refleja el falso de Telegram |
| `vendedor inexistente → 404` | `vendedor('no-existe')` rechaza con `NotFoundException` |
| `apagar un vendedor no toca su consentimiento` | `actualizarVendedor(u, false, 'admin-1')` → `activa: false`; `consentimiento.autorizadoEn` sigue igual; un registro con `tipoEntidad: 'PerfilVendedor'`, `entidadId: <id del perfil>` y `accion: 'COORDINACION_WHATSAPP_VENDEDOR'` |
| `repetir el mismo valor no audita` | `actualizarVendedor(u, true, …)` con el vendedor ya activo → cero llamadas a `registrar` |

- [ ] **Paso 4:** `yarn test src/modulos/coordinacion-entrega/ajustes-coordinacion.servicio.spec.ts` → FALLA.

- [ ] **Paso 5: Implementar `AjustesCoordinacionServicio`.**
  - Lee siempre de la base, sin caché.
  - `actualizarGenerales` hace `upsert` sobre `id: 'global'` y audita cada interruptor cuyo valor cambió.
  - `ultimoCambio` es un método privado: `findFirst` por `accion` (y por `entidadId` en el caso del vendedor), `orderBy: { creadoEn: 'desc' }`, que selecciona `creadoEn` y `usuario.nombreCompleto`.
  - Registrar el servicio y `TelegramServicio` en `providers` de `coordinacion-entrega.modulo.ts`.

- [ ] **Paso 6:** misma orden del Paso 4 → PASA. `yarn build` → sin errores de tipos.

### Tarea 3: Los interruptores frenan los mensajes de WhatsApp

**Archivos:**
- Modificar: `backend/src/modulos/coordinacion-entrega/coordinacion-entrega.servicio.ts`:
  - `ResultadoInicio` (líneas 82-90)
  - El constructor (línea 127): se añade `ajustes: AjustesCoordinacionServicio` como último parámetro.
  - `iniciarParaPedido` (líneas 156-181)
  - `recordar` (líneas 838-900)
- Modificar: `backend/src/modulos/coordinacion-entrega/coordinacion-entrega.controlador.ts`: `iniciar` (`POST pedidos/:pedidoId/iniciar`)
- Crear: `backend/src/modulos/coordinacion-entrega/coordinacion-entrega.servicio.spec.ts`

**Interfaces:**
- Consume: `AjustesCoordinacionServicio.generales()` (Tarea 2).
- Produce: `ResultadoInicio` añade `'PAUSADA' | 'VENDEDOR_PAUSADO'`.

- [ ] **Paso 1: Tests, en `coordinacion-entrega.servicio.spec.ts`.**

Se construye el servicio con:
- `config` falso, con `COORDINACION_ENTREGA_CANAL: 'cloud-api'`.
- Un Prisma falso con `pedido.findUnique` (`jest.fn`) y `$transaction` (`jest.fn`).
- Un `ajustes` falso con `generales`.
- `{} as never` para el resto de dependencias.

| Test | Lo que comprueba |
|---|---|
| `con WhatsApp general apagado no inicia` | `whatsappActivo: false` → `'PAUSADA'`; `pedido.findUnique` no se llamó |
| `con el vendedor apagado no inicia` | Vendedor con `coordinacionWhatsappActiva: false` y con consentimiento → `'VENDEDOR_PAUSADO'`; `$transaction` no se llamó |
| `sin consentimiento sigue igual` | Vendedor activo sin `contactoWhatsappAutorizadoEn` → `'SIN_CONSENTIMIENTO'` |

- [ ] **Paso 2:** `yarn test src/modulos/coordinacion-entrega/coordinacion-entrega.servicio.spec.ts` → FALLA.

- [ ] **Paso 3: Implementar.**
  - `iniciarParaPedido`:
    - `PAUSADA` justo después de `CANAL_APAGADO`.
    - Seleccionar `coordinacionWhatsappActiva` en `vendedor`.
    - `VENDEDOR_PAUSADO` después de `YA_INICIADA` y antes de `SIN_CONSENTIMIENTO`.
  - `recordar`, tras la guarda inicial: si `whatsappActivo` es `false`, actualizar el hilo con `{ recordatorioEnviadoEn: ahora, recordatorioEn: null }` y devolver `false` sin enviar. El cierre por tiempo y las respuestas a mensajes entrantes no cambian.
  - En el controlador, `iniciar` traduce los resultados nuevos:
    - `'PAUSADA'` → `ConflictException({ codigo: 'COORDINACION_PAUSADA', mensaje: 'La coordinación por WhatsApp está apagada desde Configuración.' })`.
    - `'VENDEDOR_PAUSADO'` → `ConflictException({ codigo: 'VENDEDOR_PAUSADO', mensaje: 'La coordinación por WhatsApp está apagada para este vendedor.' })`.
    - El resto sigue respondiendo `{ resultado }`.

- [ ] **Paso 4:** misma orden del Paso 2 → PASA. `yarn test src/modulos/coordinacion-entrega` → PASAN también los specs anteriores de W1.

### Tarea 4: `avisarEscalada` avisa por Telegram

**Archivos:**
- Modificar: `backend/src/modulos/coordinacion-entrega/efectos-coordinacion.servicio.ts`:
  - Constructor (líneas 62-67): se añaden `config: ConfigService`, `telegram: TelegramServicio` y `ajustes: AjustesCoordinacionServicio`.
  - `avisarEscalada` (líneas 215-243).
- Crear: `backend/src/modulos/coordinacion-entrega/efectos-coordinacion.servicio.spec.ts`

**Interfaces:**
- Consume: `textoAvisoEscalada` y `TelegramServicio.enviarAlEquipo` (Tarea 1); `AjustesCoordinacionServicio.generales()` (Tarea 2).

- [ ] **Paso 1: Tests, en `efectos-coordinacion.servicio.spec.ts`.**

Dependencias falsas:
- Prisma con `pedido.findFirst` → `{ id: 'p-1', codigoSeguimiento: 'RPX-0001' }` y `usuario.findMany` → dos administradores.
- `notificaciones.enviar` como `jest.fn`.
- `telegram.enviarAlEquipo` como `jest.fn`, que resuelve `{ enviado: true }`.
- `URL_PANEL_ADMIN = 'https://admin.rapix.test'`.

| Test | Lo que comprueba |
|---|---|
| `avisa al grupo con el enlace y sin datos personales` | `avisarEscalada('h-1', ['p-1'], 'PIDE_PERSONA')` → `enviarAlEquipo` se llamó una vez, con el texto exacto `textoAvisoEscalada({ codigoSeguimiento: 'RPX-0001', motivo: 'pidió hablar con una persona', urlPanel: 'https://admin.rapix.test', hiloId: 'h-1' })`; `notificaciones.enviar` se llamó dos veces (push) |
| `con Telegram apagado solo hay push` | `telegramActivo: false` → `enviarAlEquipo` no se llamó; el push se envió dos veces |
| `no avisa cuando un agente toma la conversación` | Motivo `'TOMADA_POR_AGENTE'` → `enviarAlEquipo` no se llamó |
| `un fallo de Telegram no rompe la escalada` | `enviarAlEquipo` rechaza → `avisarEscalada` resuelve sin lanzar; el push se envió |

- [ ] **Paso 2:** `yarn test src/modulos/coordinacion-entrega/efectos-coordinacion.servicio.spec.ts` → FALLA.

- [ ] **Paso 3: Implementar.**
  - Tras el bucle del push: si `motivo !== 'TOMADA_POR_AGENTE'` y `telegramActivo`, se espera a `enviarAlEquipo(texto, 'escalada', { hiloId })` dentro de `try/catch` (registra y sigue).
  - El motivo se toma de `MOTIVO_ESCALADA_LEGIBLE[motivo] ?? motivo`, y el código, de `primero?.codigoSeguimiento ?? 'sin código'`.

- [ ] **Paso 4:** misma orden del Paso 2 → PASA.

### Tarea 5: API de ajustes

**Archivos:**
- Modificar: `backend/src/modulos/coordinacion-entrega/dto/coordinacion-entrega.dto.ts` (al final)
- Modificar: `backend/src/modulos/coordinacion-entrega/coordinacion-entrega.controlador.ts`. Las rutas nuevas se declaran antes de `@Get(':hiloId')`, que hoy está en la línea ~110.

**Interfaces:**
- Consume:
  - `AjustesCoordinacionServicio`: `vista`, `actualizarGenerales`, `vendedor` y `actualizarVendedor` (Tarea 2).
  - `TelegramServicio.enviarAlEquipo` y `TEXTO_PRUEBA_TELEGRAM` (Tarea 1).
- Produce (rol `ADMIN`, heredado de la clase):

| Método y ruta | Detalle | Respuesta |
|---|---|---|
| `GET /coordinacion-entrega/ajustes` | — | `VistaAjustes` |
| `PATCH /coordinacion-entrega/ajustes` | Cuerpo `ActualizarAjustesCoordinacionDto { whatsappActivo?: boolean; telegramActivo?: boolean }`, ambos `@IsOptional() @IsBoolean()`. Sin ninguno → `BadRequestException({ codigo: 'SIN_CAMBIOS', mensaje: 'Indica whatsappActivo o telegramActivo.' })` | `VistaAjustes` |
| `POST /coordinacion-entrega/ajustes/telegram/prueba` | `@HttpCode(200)`; envía `TEXTO_PRUEBA_TELEGRAM` con la acción `'prueba'` y no mira `telegramActivo` | `ResultadoTelegram` |
| `GET /coordinacion-entrega/vendedores/:usuarioId` | `ParseUUIDPipe` | `AjustesVendedor` |
| `PATCH /coordinacion-entrega/vendedores/:usuarioId` | Cuerpo `ActualizarCoordinacionVendedorDto { activa: boolean }`, con `@IsBoolean()` | `AjustesVendedor` |

- [ ] **Paso 1: Implementar los DTO y los cinco métodos del controlador,** con `@ApiOperation` en español, como los existentes, y el `adminId` sacado de `@UsuarioActual()`.

- [ ] **Paso 2:** `yarn build` → sin errores. Las peticiones reales se hacen en la Tarea 9.

### Tarea 6: Sección «Coordinación de entregas» en Configuración

**Archivos:**
- Modificar: `admin/src/app/nucleo/modelos/coordinacion-entrega.modelo.ts`, `admin/src/app/nucleo/datos/coordinacion-entrega.servicio.ts`
- Crear: `admin/src/app/components/configuracion/interruptores-coordinacion.ts`, `interruptores-coordinacion.spec.ts`
- Modificar: `admin/src/app/components/configuracion/configuracion.ts`, `configuracion.html` (nueva tarjeta después de «Versión mínima de las apps»)

**Interfaces:**
- Consume: los endpoints de la Tarea 5.
- Produce (en el modelo):
  - `UltimoCambio { usuario: string | null; fecha: string }`
  - `AjustesCoordinacion`: misma forma que `VistaAjustes`, con las fechas como `string`.
  - `CoordinacionVendedor`: misma forma que `AjustesVendedor`, con las fechas como `string`.
  - `ResultadoPruebaTelegram`
- Produce (en `CoordinacionEntregaServicio` del admin):
  - `ajustes(): Observable<AjustesCoordinacion>`
  - `actualizarAjustes(cambios: Partial<Pick<AjustesCoordinacion, 'whatsappActivo' | 'telegramActivo'>>): Observable<AjustesCoordinacion>`
  - `probarTelegram(): Observable<ResultadoPruebaTelegram>`
  - `coordinacionVendedor(usuarioId: string): Observable<CoordinacionVendedor>`
  - `actualizarCoordinacionVendedor(usuarioId: string, activa: boolean): Observable<CoordinacionVendedor>`
- Produce (en `interruptores-coordinacion.ts`):
  - `estadoWhatsapp(a: AjustesCoordinacion): { deshabilitado: boolean; aviso: string | null }`
  - `estadoTelegram(a: AjustesCoordinacion): { pruebaDeshabilitada: boolean; aviso: string | null }`
  - `PREGUNTA_APAGAR_WHATSAPP: string`

- [ ] **Paso 1: Comprobar que Karma corre en este proyecto.** Crear `interruptores-coordinacion.spec.ts` con los tests del Paso 2 y ejecutar `npx ng test --watch=false --browsers=ChromeHeadless`. Esperado: compila y falla por el import inexistente. Si Karma no arranca por configuración (no por el test), arreglar `tsconfig.spec.json` o `angular.json` lo justo, y anotarlo para el commit.

- [ ] **Paso 2: Tests de `interruptores-coordinacion.spec.ts`.**

| Test | Lo que comprueba |
|---|---|
| `WhatsApp deshabilitado si el servidor no usa cloud-api` | `canalServidor: 'apagado'` → `{ deshabilitado: true, aviso: 'El servidor no usa WhatsApp Cloud API (COORDINACION_ENTREGA_CANAL = apagado)' }` |
| `WhatsApp habilitado con cloud-api` | `{ deshabilitado: false, aviso: null }` |
| `prueba de Telegram deshabilitada sin configurar` | `telegramConfigurado: false` → `{ pruebaDeshabilitada: true, aviso: 'Falta configurar el bot en el servidor' }` |

- [ ] **Paso 3: Implementar** las funciones, el modelo y el servicio de datos. Mismo `npx ng test …` → PASA.

- [ ] **Paso 4: La sección en `configuracion.ts`/`.html`.**
  - Cargar `ajustes()` en `ngOnInit`.
  - Dos interruptores, con la clase `form-switch` de Bootstrap, cada uno con «Último cambio: {usuario}, {fecha dd/MM HH:mm}».
  - Al apagar WhatsApp se pide `confirm(PREGUNTA_APAGAR_WHATSAPP)`, igual que el resto del admin. Al encender no se pide confirmación.
  - Botón «Enviar aviso de prueba», que muestra un toast según el resultado:
    - `enviado` → éxito.
    - `SIMULADO` → «Simulado: este servidor no envía mensajes (MODO_SALIENTE=dry-run)».
    - `SIN_CONFIGURAR` y `ERROR` → error.
  - Mientras se guarda, el interruptor queda deshabilitado. Si falla, vuelve a su valor anterior y muestra el `mensaje` del error.

- [ ] **Paso 5:** `npx ng build` → sin errores.

### Tarea 7: Interruptor por vendedor en el detalle del usuario

**Archivos:**
- Modificar: `admin/src/app/components/usuarios/usuario-detalle.modal.ts`, `usuario-detalle.modal.html`, dentro de la tarjeta «Perfil de vendedor» (líneas ~101-147).

**Interfaces:**
- Consume: `coordinacionVendedor` y `actualizarCoordinacionVendedor` (Tarea 6).

- [ ] **Paso 1: Implementar.**
  - Si `rol === 'VENDEDOR'`, cargar `coordinacionVendedor(usuarioId)` junto con el detalle.
  - Mostrar:
    - El interruptor «Coordinación por WhatsApp».
    - La línea «El vendedor autorizó el contacto: Sí ({fecha dd/MM/yyyy}) / No».
    - El último cambio, igual que en la Tarea 6.
  - Sin confirmación al cambiar. Si el `PATCH` falla, se revierte y se muestra el `mensaje`.

- [ ] **Paso 2:** `npx ng build` → sin errores. Se comprueba en pantalla en la Tarea 9.

### Tarea 8: Abrir la conversación desde el enlace del aviso

**Archivos:**
- Crear: `admin/src/app/nucleo/autenticacion/ruta-retorno.ts`, `ruta-retorno.spec.ts`
- Modificar: `admin/src/app/nucleo/autenticacion/autenticacion.guardia.ts`, `admin/src/app/auth/login/login.ts` (líneas ~47 y ~77, los dos `navigate(["/tablero"])`)
- Modificar: `admin/src/app/components/coordinacion-entrega/coordinacion-entrega.ts`, `coordinacion-entrega.html`

**Interfaces:**
- Produce: `rutaRetornoSegura(valor: string | null): string | null`.
- Consume: `ajustes()` y `detalle(hiloId)` (servicio de datos del admin).

- [ ] **Paso 1: Tests de `ruta-retorno.spec.ts`.**
  - Se acepta `'/coordinacion-entregas?hilo=abc'` y se devuelve igual.
  - Devuelven `null`:
    - `null`
    - `''`
    - `'coordinacion-entregas'` (sin `/`)
    - `'//otro.sitio/x'`
    - `'/\\otro.sitio'`
    - `'https://otro.sitio'`
    - `'/iniciar-sesion?retorno=/x'` (evita el bucle)

- [ ] **Paso 2:** `npx ng test --watch=false --browsers=ChromeHeadless` → FALLA (no existe el módulo).

- [ ] **Paso 3: Implementar.**
  - **Guardia:** pasa a `(ruta, estado) =>`; sin sesión → `createUrlTree(['/iniciar-sesion'], { queryParams: { retorno: estado.url } })`. El caso `rol-no-autorizado` no cambia.
  - **Inicio de sesión:** en los dos `navigate`, `this.router.navigateByUrl(rutaRetornoSegura(this.ruta.snapshot.queryParamMap.get('retorno')) ?? '/tablero')`.
  - **Página de coordinación:**
    - En `ngOnInit`, leer `?hilo=`.
    - Si viene, `detalle(hilo)`: si responde, se abre el modal con un método `abrirPorId(hiloId: string)`, que `abrir` pasa a usar. Si da error, `toast.warning('No se encontró la conversación del aviso.')`.
    - En ambos casos, quitar el parámetro con `router.navigate([], { queryParams: { hilo: null }, queryParamsHandling: 'merge', replaceUrl: true })`.
    - Cargar `ajustes()` y, si `!whatsappActivo`, mostrar arriba un `alert alert-warning` con el texto de la franja.

- [ ] **Paso 4:** misma orden del Paso 2 → PASA. `npx ng build` → sin errores.

### Tarea 9: Verificación local de punta a punta, documentación y commit

**Archivos:**
- Modificar: `entorno-local/scripts/probar-coordinacion-entrega.py` (escenarios nuevos al final de `main()`, antes del `finally`)
- Modificar: `entorno-local/scripts/admin-coordinacion.mjs` (tres capturas nuevas)
- Modificar: `backend/src/modulos/coordinacion-entrega/README.md`, `docs/API_ENDPOINTS.md` (sección de coordinación), `docs/TRASPASO_SESION.md` (§7 y §9)

- [ ] **Paso 1: Preparar el entorno.** Requiere el visto bueno del responsable antes de tocar `.env`.
  - Mover `WHATSAPP_APP_SECRET` y `WHATSAPP_WEBHOOK_VERIFY_TOKEN` reales de `backend/.env` a `entorno-local/generado/meta/whatsapp-produccion.env`, que está ignorado por git.
  - Volver a poner los valores de prueba que usa el script: `secreto-local-de-prueba` y `token-local-de-prueba`.
  - Poner `ANTHROPIC_BASE_URL=http://127.0.0.1:53111` (IA simulada) y `COORDINACION_ENTREGA_CANAL=cloud-api`.
  - Detener el backend de `:3101` que expone el túnel del responsable.
  - Arrancar `node entorno-local/scripts/anthropic-simulado.mjs 53111` y `entorno-local/scripts/arrancar-backend.ps1` (puerto 3100).
  - Esperado: preflight `ENTORNO SEGURO` y `Nest application successfully started` en `entorno-local/generado/logs/backend.log`.

- [ ] **Paso 2: Escenarios nuevos en `probar-coordinacion-entrega.py`,** con los helpers que ya tiene (`pedir`, `sql`, `Entorno`, `esperar`, `salientes`).
  - Al final, en un `finally`, se restauran los valores originales de los interruptores, del ajuste general y del vendedor de prueba.
  - Las líneas del log se leen de `entorno-local/generado/logs/backend.log` a partir del tamaño que tenía antes del escenario.

  **Endpoints y permisos:**
  - `GET ajustes → 200`: `whatsappActivo` y `telegramActivo` son booleanos; `canalServidor == 'cloud-api'`; `telegramConfigurado is False`.
  - Sin token → 401 en los cinco endpoints; con el token del vendedor de prueba → 403.
  - `PATCH ajustes {}` → 400 `SIN_CAMBIOS`; `PATCH ajustes {"whatsappActivo": "no"}` → 400.
  - `GET vendedores/<uuid de un no vendedor>` → 404 `PERFIL_VENDEDOR_NO_ENCONTRADO`; `GET vendedores/abc` → 400.

  **Auditoría:**
  - Dos `PATCH` con el mismo valor → `registros_auditoria` con `accion='COORDINACION_TELEGRAM_GENERAL'` crece en 1, no en 2.

  **WhatsApp general:**
  - Apagado: se recoge un pedido nuevo → a los 5 s no tiene hilo. `POST pedidos/<id>/iniciar` → 409 `COORDINACION_PAUSADA`.
  - Recordatorio suprimido: con WhatsApp encendido, se crea un hilo. Con `sql`, se pone `recordatorioEn = now() - interval '1 minute'`. Se apaga WhatsApp y se llama a `POST vencimientos/procesar`. Resultado: `recordatorioEnviadoEn` no es nulo y `salientes(hilo)` no creció.
  - No sale recordatorio al volver a encender: se enciende y se llama otra vez a `POST vencimientos/procesar` → `salientes(hilo)` sigue igual.

  **Vendedor:**
  - `PATCH vendedores/<vendedor de prueba> {"activa": false}`, y se recoge un pedido → a los 5 s no tiene hilo. `iniciar` → 409 `VENDEDOR_PAUSADO`. `consentimiento.autorizado` sigue `True`.

  **Telegram:**
  - Las escaladas se provocan como en el escenario 5 del script: dos mensajes que no se entienden (un audio), sin depender de la IA.
  - Escalada con Telegram encendido → aparece en el log `[DRY-RUN] canal=TELEGRAM accion=escalada`.
  - Escalada con Telegram apagado → no aparece una línea `canal=TELEGRAM` nueva.
  - `POST ajustes/telegram/prueba` → 200, `{"enviado": false, "motivo": "SIMULADO"}`.

- [ ] **Paso 3: Ejecutar.** `python -I entorno-local/scripts/probar-coordinacion-entrega.py` → todas las comprobaciones `OK`, las de W1 y las nuevas.

- [ ] **Paso 4: Revisar las pantallas.**
  - Ejecutar `python -I entorno-local/scripts/probar-coordinacion-entrega.py --conservar`.
  - Con el admin en `:4300`, ejecutar `node entorno-local/scripts/admin-coordinacion.mjs entorno-local/generado/capturas/w2`, que añade tres capturas:
    - Configuración, con la sección nueva.
    - El detalle del vendedor de prueba, con el interruptor.
    - `/coordinacion-entregas?hilo=<id>`, sin sesión: pasa por el inicio de sesión, vuelve y abre la conversación.
  - Mirar las capturas.
  - Después, `--limpiar`.

- [ ] **Paso 5: Pruebas completas.**
  - `yarn test` y `yarn build` en `backend/`.
  - `npx ng test --watch=false --browsers=ChromeHeadless` y `npx ng build` en `admin/`.
  - Todo PASA.

- [ ] **Paso 6: Documentar.**
  - `README.md` del módulo: interruptores, Telegram y las variables.
  - `API_ENDPOINTS.md`: los cinco endpoints.
  - `TRASPASO_SESION.md`: estado de W2 y los pasos del responsable (@BotFather, grupo, `chat_id`, variables en producción, migración).

- [ ] **Paso 7: Commit único.**
  - `git status` → sin `.env`, sin `generado/` y sin capturas.
  - `git add` de los archivos de las Tareas 1 a 9.
  - `git commit -m "feat: aviso por Telegram e interruptores de la coordinación de entrega (W2)"`, con la línea `Co-Authored-By` de la sesión. Sin push.

- [ ] **Paso 8: Dejar el entorno como estaba,** con el visto bueno del responsable: restaurar en `backend/.env` los valores reales que se movieron en el Paso 1 y quitar `ANTHROPIC_BASE_URL`.
