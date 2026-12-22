# APK Android de NÉMESIS CUBA

Contenedor nativo mínimo para el portal web. No reimplementa el juego ni crea
una segunda autoridad: carga la URL pública configurada en un `WebView` y
conserva la sesión, las cookies y el WebSocket del servidor.

## Qué aporta frente al navegador

- Sin barra de direcciones, pestañas ni interfaz de navegador.
- Arranque con pantalla de carga propia y `WebView` a pantalla completa.
- Aceleración por hardware, caché HTTP persistente, prioridad de renderizado y
  `offscreenPreRaster` activos.
- Cookies de sesión y almacenamiento local del origen del portal, sin
  `localStorage` para secretos.
- Sin puentes JavaScript nativos: la APK no expone funciones privilegiadas al
  contenido web.

La comparación de rendimiento con Chrome todavía no está medida. No se debe
afirmar que es más rápida sin un benchmark en un dispositivo objetivo.

## Configuración

La primera vez que se abre la APK se pide la URL del portal. También se puede
abrir el acceso directo **Configurar servidor** manteniendo pulsado el icono.

- En release solo se acepta `https://`.
- En debug se acepta `http://` para el servidor local del emulador.
- La URL se guarda en `SharedPreferences`; no se guardan credenciales.
- Para pruebas manuales:

```bash
adb shell am start -n cu.nemesis.cuba.debug/cu.nemesis.cuba.MainActivity \
  --es serverUrl http://10.0.2.2:4173/
```

## Compilar

Requisitos: JDK 17, Android SDK 35 y `ANDROID_HOME` configurado.

```bash
cd android
./gradlew --no-daemon :app:assembleDebug :app:testDebugUnitTest :app:lintDebug
```

APK resultante: `app/build/outputs/apk/debug/app-debug.apk`.

Para fijar el servidor inicial en la compilación:

```bash
./gradlew :app:assembleRelease -PserverUrl=https://juego.ejemplo.com
```

El valor queda como `BuildConfig.SERVER_URL`; el usuario puede cambiarlo desde
la APK. La compilación release no está firmada con una clave de producción.

## Pruebas

- `:app:testDebugUnitTest`: normalización y rechazo de URL, sin Android.
- `:app:connectedDebugAndroidTest`: prueba real en emulador. Levanta el portal
  compilado en `http://127.0.0.1:4173`, lo sirve al emulador como
  `http://10.0.2.2:4173/` y comprueba que el `WebView` carga y termina con el
  título de NÉMESIS CUBA.
- El workflow `.github/workflows/android-apk.yml` compila, ejecuta unitarias,
  lint y la prueba instrumentada en un Pixel 6 API 34, y publica la APK debug y
  los informes.

## Seguridad y límites

- La APK no contiene `ADMIN_TOKEN` ni secretos de administración.
- El servidor sigue validando permisos, CSRF, sesiones y reglas de dominio.
- El modo release bloquea tráfico en claro; el modo debug solo lo permite para
  el emulador y servidores locales.
- No hay juego offline: el mundo es autoritativo y requiere el servidor.
- La firma release definitiva debe configurarse con una clave del propietario
  antes de distribuir la APK fuera del equipo.
