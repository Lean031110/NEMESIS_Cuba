# APK Android de NÉMESIS CUBA

Contenedor nativo mínimo para el portal web. No reimplementa el juego ni crea
una segunda autoridad: carga la URL pública configurada en un `WebView` y
conserva la sesión, las cookies y el WebSocket del servidor.

## Qué aporta frente al navegador

- Sin barra de direcciones, pestañas ni interfaz de navegador.
- Arranque con pantalla de carga propia y `WebView` que ocupa el área visible:
  con `targetSdk 35` Android 15 fuerza *edge-to-edge*, así que el contenedor
  aplica los insets de barras del sistema, recorte de pantalla y teclado en vez
  de dibujar el portal debajo de ellos. No es modo inmersivo: las barras siguen
  visibles.
- Aceleración por hardware, caché HTTP persistente, prioridad de renderizado y
  `offscreenPreRaster` activos.
- Cookies de sesión y almacenamiento local del origen del portal, sin
  `localStorage` para secretos. Las cookies se vuelcan al pausar la aplicación.
- Sin puentes JavaScript nativos: la APK no expone funciones privilegiadas al
  contenido web.
- Reintento automático de la carga cuando vuelve la red y la pantalla de error
  está visible.
- Restauración del `WebView` si el sistema recrea la actividad.

La comparación de rendimiento con Chrome todavía no está medida. No se debe
afirmar que es más rápida sin un benchmark en un dispositivo objetivo.

## Configuración

La primera vez que se abre la APK se pide la URL del portal. También se puede
abrir el acceso directo **Configurar servidor** manteniendo pulsado el icono.

- En release solo se acepta `https://`.
- En debug se acepta `http://` solo hacia el emulador y el host local
  (`10.0.2.2`, `127.0.0.1`, `localhost`); el resto del tráfico en claro queda
  bloqueado por la configuración de seguridad de red.
- La URL se guarda en `SharedPreferences`; no se guardan credenciales.
- Para pruebas manuales:

```bash
adb shell am start -n cu.nemesis.cuba/cu.nemesis.cuba.MainActivity \
  --es serverUrl http://10.0.2.2:4173/
```

### APK de prueba sin servidor embebido

El workflow de PR compila con `SERVER_URL` vacío: `ORG_GRADLE_PROJECT_serverUrl`
solo se rellena con el input de `workflow_dispatch`. La APK no depende de que
staging esté vivo, arranca en la pantalla de configuración y no lleva ninguna URL
temporal grabada.

Cuando exista un release fresco del Worker (`.github/workflows/deploy-cloudflare.yml`
publica `url` en el resumen del run), la dirección canónica de staging es
`https://nemesis-cuba-edge.lean031110-lba.workers.dev/` (`SITE_ORIGIN` en
`wrangler.toml`). Para probarla en el teléfono:

1. Instala `NemesisCuba-debug.apk` con `adb install -r`.
2. Abre la app y escribe la URL HTTPS del Worker en el primer inicio.
3. Si ya había otra URL guardada, usa el acceso directo **Configurar servidor**
   (mantener pulsado el icono) o:

```bash
adb shell am start -n cu.nemesis.cuba/cu.nemesis.cuba.MainActivity \
  --es serverUrl https://nemesis-cuba-edge.lean031110-lba.workers.dev/
```

Sin `https://` no se puede iniciar sesión: el servidor emite cookies `__Host-`
con `Secure` y el `WebView` las descarta sobre `http://`.

## Entrega de depuración (APK de pruebas)

Cada ejecución del workflow `Android APK` (`.github/workflows/android-apk.yml`)
publica el artefacto **`nemesis-cuba-debug-apk`** con:

- `NemesisCuba-debug.apk`: APK de depuración.
- `SHA256SUMS.txt`: SHA-256 del APK.
- `BUILD_INFO.txt`: commit compilado (`commit`), `versionName`, `versionCode`,
  `applicationId`, `minSdk`, `targetSdk` y aviso de que es una APK de depuración.

Para la prueba manual en dos teléfonos físicos, seguir el procedimiento de
[`docs/operations/ANDROID_TWO_DEVICE_TEST.md`](../docs/operations/ANDROID_TWO_DEVICE_TEST.md).
Todavía no hay resultados en dispositivos físicos.

La versión se identifica por `versionName` `0.1.0` y `versionCode` `1`, y el
commit exacto queda en `BUILD_INFO.txt` y en `BuildConfig.BUILD_COMMIT`.
Requisitos mínimos: Android 8.0 (API 26), `minSdk 26`, `targetSdk 35`.

**Estado del proyecto y límites:** [`docs/status/CURRENT_STATUS.md`](../docs/status/CURRENT_STATUS.md) y [auditoría de `main`](../docs/status/AUDIT_2026-12-31_MAIN.md).

**Limitaciones conocidas:** es una APK de depuración (`debuggable`, sin firma de
producción y con `usesCleartextTraffic` para pruebas locales). No debe
presentarse como versión de producción ni distribuirse como release. No se ha
medido la comparación de rendimiento con Chrome en teléfono físico. Las pruebas
instrumentadas corren en emulador API 26, 34 y 35; la validación en dos teléfonos reales
(uno modesto y uno de gama media) sigue pendiente y se realiza con
`docs/operations/ANDROID_DEVICE_BENCHMARK.md`.

### Instalar y configurar el servidor

1. Descarga el artefacto del run de GitHub Actions y comprueba el hash con
   `sha256sum -c SHA256SUMS.txt`.
2. Instala con `adb install -r NemesisCuba-debug.apk`.
3. Abre la app: en el primer inicio pide la URL HTTPS del portal (por ejemplo
   `https://nemesis-cuba-edge.lean031110-lba.workers.dev/`).
4. Para cambiar la URL después, usa el acceso directo **Configurar servidor**
   o `adb shell am start -n cu.nemesis.cuba/cu.nemesis.cuba.MainActivity --es serverUrl https://...`.

## Compilar

Requisitos: JDK 17, Android SDK 35 y `ANDROID_HOME` configurado.

```bash
cd android
./gradlew --no-daemon assembleDebug testDebugUnitTest lintDebug
```

APK resultante: `build/outputs/apk/debug/NemesisCuba-debug.apk`.

Cada compilación guarda el commit en `BuildConfig.BUILD_COMMIT` (el workflow
pasa el SHA de la cabeza de la PR con `-PbuildCommit`). La APK debug lo escribe
en logcat al arrancar, así se sabe qué APK está instalada:

```bash
adb logcat -s NemesisWeb | grep 'commit='
```

Para fijar el servidor inicial en la compilación:

```bash
./gradlew assembleRelease -PserverUrl=https://juego.ejemplo.com
```

El valor queda como `BuildConfig.SERVER_URL`; el usuario puede cambiarlo desde
la APK. La compilación release no está firmada con una clave de producción.

Las versiones de dependencias están bloqueadas con *dependency locking* de
Gradle: `gradle.lockfile` fija las dependencias del módulo y
`buildscript-gradle.lockfile` el classpath de los plugins. Una resolución con
artefactos distintos falla en vez de cambiar en silencio. Para actualizar
dependencias hay que regenerar el bloqueo a propósito:

```bash
cd android
./gradlew --write-locks assembleDebug assembleRelease \
  testDebugUnitTest lintDebug assembleDebugAndroidTest
```

## Pruebas

- `testDebugUnitTest`: normalización y rechazo de URL y comprobación de
  mismo origen, sin Android.
- `connectedDebugAndroidTest`: pruebas reales en emulador. Levanta el
  portal compilado en `http://127.0.0.1:4173`, lo sirve al emulador como
  `http://10.0.2.2:4173/` y comprueba que el `WebView` carga y termina con el
  título de NÉMESIS CUBA. Además cubre, con un servidor HTTP local propio:
  - persistencia de la cookie del portal al pausar la actividad;
  - navegación atrás entre documentos cargados por la aplicación;
  - pantalla de error cuando el servidor no responde;
  - restauración de la página al recrear la actividad;
  - reintento automático entregando `onAvailable` al callback que la actividad
    registró en `ConnectivityManager` (la prueba no llama al reintento), y
    registro y baja de ese callback con `onResume`/`onPause`;
  - el helper de reintento por separado: no recarga sin error visible y sí
    recarga cuando la pantalla de error está visible.
- El workflow `.github/workflows/android-apk.yml` compila, ejecuta unitarias,
  lint y las pruebas instrumentadas en emuladores API 26 (Pixel 2), API 34 y
  API 35 (Pixel 6), y publica la APK debug, la APK release sin firma y los
  informes por API (`android-emulator-reports-api26/34/35`).

La matriz probada en CI es emulador API 26 (Pixel 2) y API 34/35 (Pixel 6). No
hay dispositivo físico verificado; no se debe afirmar lo contrario.

- **API 26 (imagen de CI):** el WebView antiguo de esa imagen no analiza el
  bundle moderno del portal (`SyntaxError: Unexpected token ?`). Las pruebas
  verifican que la actividad arranca, carga el portal sin pantalla de error,
  conserva cookies y recupera la red; el render de contenido se valida en API
  34/35. En un dispositivo API 26 real con WebView actualizado no está medido;
  para soporte pleno habría que transpilar el bundle o fijar un requisito de
  WebView.
- **API 35:** al ser *edge-to-edge* por `targetSdk 35`, la prueba comprueba que
  la raíz recibe padding de insets y que el WebView cabe dentro; el teclado
  (IME) se incluye en el cálculo de insets, pero no se mide con el teclado
  abierto en CI.

### Depuración remota de la APK debug

La build debug habilita `WebView.setWebContentsDebuggingEnabled(true)` (la
release no). Con el teléfono por USB y depuración activada, el `WebView` aparece
en `chrome://inspect/#devices` como cualquier pestaña de Chrome, así que se puede
leer la consola del portal y `window.__NEMESIS_PERF__` siguiendo
`docs/operations/ANDROID_DEVICE_BENCHMARK.md`. Ese documento describe el
procedimiento; **no hay mediciones reales de teléfono todavía** y la APK no
aporta ninguna métrica propia.

## Seguridad y límites

- La APK no contiene `ADMIN_TOKEN` ni secretos de administración.
- El servidor sigue validando permisos, CSRF, sesiones y reglas de dominio.
- El modo release bloquea tráfico en claro. El modo debug solo lo permite hacia
  `10.0.2.2`, `127.0.0.1` y `localhost`; cualquier otro origen en claro se
  rechaza.
- Los errores de certificado TLS se cancelan siempre; la APK no acepta
  certificados no válidos ni ofrece un diálogo para continuar.
- La navegación interna se limita al mismo origen (esquema, host y puerto); los
  enlaces a otros orígenes se abren en el navegador del sistema.
- La firma release definitiva debe configurarse con una clave del propietario
  antes de distribuir la APK fuera del equipo. Este repositorio solo entrega la
  APK debug instalable y la release sin firma.
- **Cookies de sesión y tráfico en claro:** el servidor emite
  `__Host-nemesis_session` y `__Host-nemesis_csrf` con `Secure`. Las cookies
  `Secure` solo se aceptan por conexiones seguras o por orígenes que Chromium
  trata como de confianza (el *loopback*, por ejemplo), así que una prueba
  contra `http://` **no** acredita el comportamiento del host real. Con una URL
  `http://` la APK carga el portal, pero no se puede dar por buena la sesión
  autenticada; el modo debug con `http://` solo sirve para contenido público y
  las pruebas de login necesitan `https://` (staging o túnel TLS). **No se ha
  verificado un login, un logout ni un refresco de sesión reales dentro de la
  APK contra la API**: eso exige un staging `https://`. Lo que sí está cubierto
  en el repositorio son los flujos de sesión, CSRF y permisos en la web y en la
  API, y la persistencia de una cookie no `Secure` en el `WebView`.

## Sin conexión, notificaciones y enlaces profundos

- **Sin conexión:** no hay juego offline. El mundo es autoritativo y requiere
  el servidor. La web no registra un service worker, así que la APK no conserva
  una copia navegable del portal: solo queda la caché HTTP del `WebView`, que no
  es un modo offline real. Al perderse la red se muestra la pantalla de error y
  la carga se reintenta cuando vuelve la conexión.
- **Reloj:** el reloj mundial se pide al servidor (API de reloj) y el cliente solo
  interpola para pintar la hora. La simulación y las expiraciones no se calculan
  ni se pausan en el cliente.
- **Notificaciones:** estado **NOT IMPLEMENTED / LOCAL ONLY**. La APK no declara
  `POST_NOTIFICATIONS`, no crea canales, no integra FCM ni ningún proveedor push
  y no registra tokens. Las notificaciones existentes son la bandeja interna de
  la web (en la propia página), no notificaciones del sistema. Añadir push real
  requiere: proyecto Firebase/FCM o proveedor equivalente, `google-services.json`
  o credenciales gestionadas por el propietario, permiso runtime
  `POST_NOTIFICATIONS` (API 33+), canal de notificación, servicio
  `FirebaseMessagingService`, token registrado en el backend y un endpoint de
  envío con las claves del servidor. Nada de eso está en este repositorio y no
  debe configurarse sin decisión del propietario.
- **Navegación atrás:** el botón atrás vuelve al documento anterior del
  `WebView` cuando existe y, si no, cierra la actividad. El portal navega con
  `history.pushState`, y esos cambios de ruta no crean entradas en el historial
  nativo, así que desde una ruta interna del portal el botón atrás cierra la
  aplicación en lugar de retroceder en la ruta. Resolverlo exige una decisión de
  producto (puente JavaScript o heurística con `history.state`), no está
  implementado y no se debe anunciar como soportado.
- **Enlaces profundos:** no hay `intent-filter` de `VIEW` ni App Links
  verificados. Solo se admite el extra `serverUrl` (por `adb` o el acceso
  directo). Los enlaces `https://` del portal se abren dentro del `WebView`
  cuando pertenecen al mismo origen, pero no hay rutas de aplicación enlazables
  desde fuera. Habilitarlas exige publicar `assetlinks.json` en el dominio y
  añadir el filtro correspondiente.

