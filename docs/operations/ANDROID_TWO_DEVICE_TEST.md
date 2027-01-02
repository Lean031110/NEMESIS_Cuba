# Prueba de la APK debug en dos dispositivos Android físicos

**Estado:** procedimiento preparado. **No hay resultados todavía**: no hay
teléfonos físicos disponibles en este ciclo. No se rellenan valores inventados.
La única prueba ejecutada de la APK es el emulador Pixel 6 / API 34 del
workflow `Android APK`.

Este procedimiento comprueba la APK **de depuración** (`NemesisCuba-debug.apk`).
No es una release de producción, no está firmada para distribución y no debe
usarse con credenciales reales.

## 1. Qué se prueba (y qué no)

Se comprueba:

- Instalación y arranque en dos teléfonos distintos.
- Configuración de la URL del portal y persistencia entre reinicios.
- Carga del portal público con `https://` y uso básico de una cuenta sintética.
- Comportamiento al girar, cambiar de app, volver y perder/recuperar red.
- Cookies `__Host-` con `Secure`, `/auth/session`, WebSocket `wss://`, movimiento
  autoritativo y reloj mundial (siempre con `https://` y cuenta sintética).
- Lectura de la consola (`chrome://inspect`) y de `adb logcat` para fallos.

No está implementado y no debe anotarse como funcionando:

- Notificaciones push del sistema (no hay FCM ni permiso runtime; la bandeja web
  no son notificaciones del sistema).
- Modo offline real (no hay service worker; solo caché HTTP del `WebView`).
- Enlaces profundos / App Links (solo existe el extra `serverUrl`).
- Navegación por el botón Atrás en rutas SPA (`pushState` no crea historial
  nativo; desde una ruta interna, Atrás puede cerrar la app).
- Firma de release y publicación en tienda.

## 2. Prerrequisitos

- Dos teléfonos Android con API 26 o superior. Se recomienda uno de gama modesta
  (3–4 GB de RAM, Android 10–12) y uno de gama media (Android 13–15).
- Opciones de desarrollador y depuración USB activadas en ambos.
- Un PC con `adb` (`platform-tools`), el artifact del workflow y este documento.
- Una URL `https://` del portal. La dirección de staging es
  `https://nemesis-cuba-edge.lean031110-lba.workers.dev/` cuando sirva un bundle
  actualizado; si no, indicar la URL usada.
- Una cuenta sintética de prueba. No usar datos ni contraseñas reales.

## 3. Verificar el artifact antes de instalar

1. Descargar el artifact `nemesis-cuba-debug-apk` del run verde del workflow
   `Android APK` vinculado al HEAD validado.
2. Comprobar el SHA-256 del APK:

```bash
sha256sum NemesisCuba-debug.apk      # Linux
shasum -a 256 NemesisCuba-debug.apk   # macOS
```

3. Confirmar que coincide con `SHA256SUMS.txt` y que `BUILD_INFO.txt` muestra
   el commit exacto, `applicationId`, `versionName`, `versionCode`, `minSdk` y
   `targetSdk` esperados.

## 4. Instalar y configurar (repetir en cada teléfono)

Con **dos teléfonos conectados a la vez**, `adb` necesita saber a cuál se
dirige cada orden. Primero se identifican y se fijan los seriales:

```bash
adb devices -l
# List of devices attached
# R58M12ABCDE  device product:... model:SM_A515F transport_id:1
# emulator-5554 device product:... model:sdk_gphone64 transport_id:2

export PHONE_A=R58M12ABCDE   # el de gama modesta
export PHONE_B=ZY22ABCDEF    # el de gama media
```

Todas las órdenes siguientes llevan `-s`; sin él, `adb` falla con
`more than one device/emulator`.

```bash
adb -s "$PHONE_A" install -r NemesisCuba-debug.apk
adb -s "$PHONE_A" shell am start -n cu.nemesis.cuba/cu.nemesis.cuba.MainActivity \
  --es serverUrl https://<host-del-portal>/
```

Repetir con `"$PHONE_B"`. La primera vez también se puede abrir la app y
escribir la URL. Si había otra guardada, usar el acceso directo **Configurar
servidor** o el comando anterior.

En debug solo se acepta `http://` hacia `10.0.2.2`, `127.0.0.1` o `localhost`
(emulador/host). Para un teléfono real y sesión autenticada se necesita
`https://`: el servidor emite cookies `__Host-` con `Secure`
(`ANDROID_DEVICE_BENCHMARK.md` §7).

### 4.1 Anotar la versión del WebView de cada teléfono

Determina si el contenido puede pintarse. Si es anterior a Chromium 80, el
bundle actual no se interpreta (`ANDROID_WEBVIEW_API26.md`).

```bash
for d in "$PHONE_A" "$PHONE_B"; do
  echo "== $d"
  adb -s "$d" shell dumpsys webviewupdate | grep -iE "Current WebView package|versionName|minimum webview"
done
```

Anotar el `versionName` en la tabla de §6. Un `versionName` con Chromium < 80
convierte cualquier fallo de render en un límite conocido, no en un defecto
nuevo.


## 5. Comprobaciones por dispositivo

Anotar **Sí / No / Bloqueado** y la observación concreta en la tabla del punto 6.

1. La app instala y abre. Se muestra la pantalla propia de carga y luego el
   portal; no aparece barra de direcciones ni pestañas.
2. La URL queda guardada tras cerrar y reabrir la app.
3. El portal público carga y la barra de estado del sistema no tapa el
   contenido.
4. Girar el teléfono o cambiar de tamaño de ventana no rompe la vista.
5. Pasar a otra app y volver conserva la página; con la pantalla de error
   visible, recuperar la red reintenta la carga.
6. Si hay `https://` y cuenta sintética: iniciar sesión, comprobar que la sesión
   persiste al reabrir la app y cerrar sesión. Si no hay HTTPS disponible,
   marcar **Bloqueado: falta staging HTTPS** y no anotar sesión autenticada.
7. Abrir `/juego` (si el backend lo permite) y observar si el mundo carga; no
   cerrar la app a la fuerza durante una prueba de sesión.
8. Pulsar Atrás desde una ruta interna: anotar si navega o cierra la app (es una
   limitación conocida, no un fallo nuevo).
9. Revisar en el PC `chrome://inspect/#devices` y `adb logcat`:

```bash
adb logcat -c
# reproducir los pasos 1–7
adb logcat -d > android-log-<dispositivo>.txt
```

Buscar errores del `WebView`, del puente nativo o de la red (`ERR_*`).

### 5.1 Cookies `__Host-`, `/auth/session`, `wss://`, movimiento y reloj

Estas comprobaciones exigen `https://` real y una cuenta sintética. Si no hay
staging HTTPS disponible, marcarlas **Bloqueado: falta staging HTTPS** y no
anotar resultados parciales como aprobados. No copiar nunca el valor de una
cookie, token o contraseña en el registro.

10. **Cookies `__Host-` con `Secure`.** Con la app abierta en el teléfono,
abrir `chrome://inspect/#devices` en el PC → *inspect* de la WebView →
pestaña *Application* → *Cookies*. Tras iniciar sesión, comprobar que la
cookie de sesión empieza por `__Host-`, tiene `Secure` y `HttpOnly`, `Path=/` y
no tiene `Domain`. Anotar solo el nombre y los flags.
11. **`/auth/session`.** Sin sesión, `GET /auth/session` debe devolver `401`
con `{"error":"unauthenticated"}`. Con la sesión iniciada en la app, en la
consola de `chrome://inspect` ejecutar
`fetch('/auth/session', {credentials:'include'}).then(r=>r.status)` y anotar
`200`; tras cerrar sesión, repetir y anotar `401`.
12. **WebSocket `wss://`.** En `chrome://inspect` → *Network* → filtro *WS*,
con `/juego` o el chat abiertos, comprobar que las conexiones a `/ws/...` usan
`wss://` (nunca `ws://`) y que el handshake responde `101`. Si no se observa
tráfico WS, anotar «no observado», no «correcto».
13. **Movimiento autoritativo.** En `/juego`, pedir un destino. Comprobar que
el movimiento avanza según la respuesta del servidor
(`/worlds/<worldId>/players/me/movement` y
`.../movement/destination`) y que, tras recargar la página, la posición coincide
con la última confirmada por el servidor. El cliente no decide coordenadas. Si
no hay personaje o el mundo no carga, marcar **Bloqueado** con el error visible.
14. **Reloj mundial.** Consultar `GET /worlds/<worldId>/world-clock` (el
`worldId` que usa la app; en staging `render.yaml` declara `cuba-dev`) en la
pestaña Network o en el PC; anotar `worldTimeMs`, `tick` y `tickMs`. Esperar
unos segundos y repetir: `worldTimeMs` debe crecer y no retroceder. Anotar
también si el reloj visible del HUD cambia.

## 6. Registro de resultados (rellenar solo con teléfonos reales)

| Campo | Teléfono A | Teléfono B |
|---|---|---|
| Modelo y año | pendiente | pendiente |
| RAM y procesador | pendiente | pendiente |
| Versión de Android / API | pendiente | pendiente |
| Commit del `BUILD_INFO.txt` | pendiente | pendiente |
| SHA-256 del APK verificado | pendiente | pendiente |
| URL usada (`https://` o local) | pendiente | pendiente |
| Pasos 1–5 y 8–9 | pendiente | pendiente |
| Sesión con cuenta sintética (paso 6) | pendiente | pendiente |
| Cookies `__Host-`/`Secure` (paso 10) | pendiente | pendiente |
| `/auth/session` 200/401 (paso 11) | pendiente | pendiente |
| WebSocket `wss://` (paso 12) | pendiente | pendiente |
| Movimiento autoritativo (paso 13) | pendiente | pendiente |
| Reloj mundial (paso 14) | pendiente | pendiente |
| `/juego` (paso 7) | pendiente | pendiente |
| Observaciones y `logcat` | pendiente | pendiente |

## 7. Después de la prueba

- Adjuntar los `android-log-<dispositivo>.txt` y el modelo/SO a un comentario
  del PR o issue correspondiente.
- Si algo falla, abrir un issue con el commit, el modelo, el paso exacto y el
  log. No cambiar umbrales de rendimiento ni afirmar capacidades no verificadas.
- Para la medición de rendimiento (FPS, carga, memoria), seguir
  [`ANDROID_DEVICE_BENCHMARK.md`](ANDROID_DEVICE_BENCHMARK.md) con la misma APK o
  con Chrome en los mismos teléfonos.

## 8. Captura de logs sin datos personales

El `logcat` completo de un teléfono real contiene más de lo que hace falta:
correos, identificadores de sesión, tokens en cabeceras, URLs con parámetros y
mensajes de otras aplicaciones. Capturar `adb logcat` sin filtro y adjuntarlo
es una fuga de datos, no una evidencia.

### 8.1 Reglas

1. **Cuenta sintética siempre.** Nunca una cuenta real ni datos de una persona.
2. **Filtro por etiqueta, no volcado global.** Solo las etiquetas del proyecto y
   los errores de ejecución.
3. **Vaciar antes de cada paso.** Así el archivo corresponde a un escenario
   concreto y no a horas de actividad.
4. **Un archivo por teléfono y por escenario**, con nombre explícito.
5. **Revisar antes de adjuntar.** Buscar correos, tokens, `cookie`, `authorization`,
   `token`, `password` y borrar la línea entera, no solo el valor.
6. **Borrar las capturas** del equipo cuando la prueba esté documentada.

### 8.2 Órdenes

```bash
# Por cada teléfono y cada escenario S1..S8
adb -s "$PHONE_A" logcat -c

# ... ejecutar el escenario en el teléfono ...

adb -s "$PHONE_A" logcat -d \
  -s NemesisWeb:V chromium:V AndroidRuntime:E ActivityManager:I \
  > "logcat-A-S3.txt"

# Revisión rápida de posibles datos personales antes de adjuntar
grep -inE "cookie|authorization|bearer|token|password|@|session" "logcat-A-S3.txt" || echo "sin coincidencias"
```

Si `grep` encuentra algo, se elimina la línea completa con un editor y se anota
en el informe que se redactó, sin reproducir el valor.

### 8.3 Lo que sí se adjunta

- `logcat-A-S*.txt` / `logcat-B-S*.txt` filtrados y redactados.
- `dumpsys webviewupdate` de cada teléfono (§4.1).
- Modelo, versión de Android y `versionName` del WebView.
- Capturas de pantalla **solo** si no muestran datos de una persona; en su
  defecto, describir el resultado en texto.

Lo que no se adjunta nunca: el `logcat` completo sin filtrar, volcados de
`shared_prefs`, cookies, `adb bugreport`, ni capturas con correos o nombres
reales.
