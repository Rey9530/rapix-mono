# app_rider — App móvil del repartidor (Rapix)

App Flutter que cubre el flujo completo del repartidor: login, listas de
recogidas/entregas, mapa con ruta optimizada, captura de comprobante (foto + firma),
y cierre financiero diario.

## Stack

- Flutter 3.41+ / Dart 3.11+
- Riverpod (estado), go_router (navegación)
- Dio + flutter_secure_storage
- mapbox_maps_flutter (mapa) — endpoint backend `/api/v1/mapas/optimizar-ruta`
- image_picker + signature (comprobante)
- firebase_messaging + flutter_local_notifications (push)

## Variables de entorno (Dart-define)

| Variable        | Default                            | Descripción                                                      |
|-----------------|------------------------------------|------------------------------------------------------------------|
| `API_URL`       | `http://10.0.2.2:3000/api/v1`      | Base URL del backend NestJS (10.0.2.2 = host desde emulador Android). |
| `MAPBOX_TOKEN`  | *(vacío)*                          | Token público (`pk.xxx`) de Mapbox. Sin esto, el mapa muestra mensaje. |

## Comandos

```bash
flutter pub get
dart run build_runner build --delete-conflicting-outputs
dart analyze

flutter run \
  --dart-define=API_URL=http://10.0.2.2:3000/api/v1 \
  --dart-define=MAPBOX_TOKEN=pk.xxxxx
```

Para device físico, reemplazar `10.0.2.2` por la IP local de tu máquina.

## Firebase / FCM

`Firebase.initializeApp()` (sin opciones) toma la configuración de los archivos
nativos, que **no se versionan**:

- `android/app/google-services.json`: proyecto `rapix-a0117`. Debe incluir la app
  Android `com.rapixapp.rider`; si no, el plugin `google-services` hace fallar el build.
- `ios/Runner/GoogleService-Info.plist`: app iOS `com.rapixapp.rider`.

Si falla, la app sigue funcionando sin push. `lib/firebase_options.dart` es un
placeholder que no se usa.

## Marca y publicación

- **Nombre**: Rapix Rider. **Paquete / bundle id**: `com.rapixapp.rider`.
- **Logo**: `logo_RAPIX_RIDER_vertical.svg` en la raíz del repo. Es el logo de
  Rapix con una segunda pata en el chevrón izquierdo, que forma la doble R.
  De él salen `assets/icono.png` (1024 px, fuente de los iconos) y
  `assets/logo_rapix_rider.png` (login y splash, widget `LogoRapixRider`).
- **Iconos de launcher** (Android e iOS): `dart run flutter_launcher_icons`. La
  configuración está en `pubspec.yaml`. Ojo: la v0.14.4 cambia por error
  `ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS` a `AppIcon` en
  `ios/Runner.xcodeproj/project.pbxproj`; hay que devolverlo a `YES`.
- **Icono de notificación**: `android/app/src/main/res/drawable/ic_notificacion.xml`,
  la silueta blanca del símbolo RR. Acento `@color/rapix_verde`.
- **Firma de release**: `android/key.properties` y
  `android/app/rapix-rider-upload-keystore.jks` (alias `rapix-rider-upload`).
  Ninguno de los dos se versiona: hay que respaldarlos fuera del repo. Sin
  `key.properties` el build de release falla, así que nunca sale firmado con la
  clave de depuración.
- **AAB para Play Store**: `flutter build appbundle --release` (con los
  `--dart-define` de producción) → `build/app/outputs/bundle/release/app-release.aab`.

## Backend requerido

- NestJS arrancado en `localhost:3000` (`yarn start:dev` desde `backend/`).
- Endpoint `/api/v1/mapas/optimizar-ruta` (Fase 8 — agregado en backend).
- `MAPBOX_TOKEN` configurado en `backend/.env`.

## Estructura

Ver detalle en `lib/`:
- `core/` — config, network, storage, router, theme
- `data/` — modelos freezed + repositorios Dio
- `features/` — pantallas + controladores Riverpod
- `servicios/` — push, ubicación
- `widgets/` — UI compartida

## Verificación manual (golden path)

1. Login con `repartidor1@delivery.com / Repartidor123!`.
2. Pestaña Recoger: ver pedidos `ASIGNADO`, abrir uno, "Recoger paquete".
3. Continuar transiciones: en tránsito → llegar al punto → tomar entrega.
4. Pestaña Entregar: ver pedido `EN_REPARTO`, "Confirmar entrega" → tomar foto +
   firma + nombre + notas → confirmar.
5. Pestaña Mapa: ver waypoints + ruta dibujada.
6. Pestaña Cierre: ver monto esperado, ingresar reportado + foto comprobante,
   enviar. Reintento del mismo día → bloqueado por `CIERRE_YA_EXISTE`.
