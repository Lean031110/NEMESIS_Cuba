# Compatibilidad del WebView en API 26 (Chromium 69)

**Estado:** diagnóstico cerrado con evidencia de CI. **No se aplicó ningún
cambio de compatibilidad.** La decisión de aceptar el coste pertenece al
titular.

Este documento explica por qué la matriz de emuladores API 26 / 34 / 35 pasa
13/13 pruebas en los tres niveles y, aun así, **el nivel 26 no valida el render
del contenido**. Es el límite que hay que leer junto al resultado verde.

## 1. La evidencia

Run `53226440941`, head `7b5ea9a567a4`, cinco jobs `success`. Los informes
descargados de los artefactos dan, en los tres niveles, `tests="13"
failures="0" errors="0" skipped="0"`.

En el logcat del test `cargaElPortalConfigurado` del artefacto
`android-emulator-reports-api26` (`18436503268`):

```text
I cr_LibraryLoader: Expected native library version number "69.0.3497.100", actual native library version number "69.0.3497.100"
D NemesisWeb: Uncaught SyntaxError: Unexpected token ? @9
```

Dos hechos, no una interpretación:

1. El WebView del sistema en la imagen API 26 es **Chromium 69**.
2. El bundle servido **no se interpreta**: el error de sintaxis ocurre en la
   línea 9 del documento cargado, antes de que se ejecute código de la
   aplicación.

## 2. Por qué ocurre

`apps/web/vite.config.ts` no fija `build.target`, así que Vite aplica su valor
por defecto (`modules`: navegadores con módulos nativos modernos). Ese objetivo
**deja intactos** el encadenamiento opcional (`?.`) y el operador de coalescencia
nula (`??`), que solo existen a partir de Chrome 80.

Medido sobre el build de este repositorio (`npm run build -w @nemesis/web`),
en el bundle de entrada `assets/index-*.js`:

```text
ocurrencias de ?.  -> 137
ocurrencias de ??  -> 142
```

Chromium 69 no puede analizar esa sintaxis y aborta el script completo. El test
pasa porque comprueba la configuración del `WebView`, la persistencia de la URL
y el ciclo de vida de la actividad, **no** que el contenido se pinte.

Consecuencia práctica: en un teléfono con WebView antiguo la app abre, muestra
su pantalla de error o un lienzo vacío, y el fallo no aparece en la matriz de
pruebas actual.

## 3. Opciones (ninguna aplicada)

| Opción | Qué hace | Coste | Quién decide |
| --- | --- | --- | --- |
| A. Bajar `build.target` | Fijar `build.target: 'chrome69'` (o `es2019`) para que esbuild transforme `?.` y `??` | Bundle algo mayor y más lento de parsear en todos los clientes, no solo en API 26; obliga a repetir E2E, `design:check` y revisar el rendimiento del motor | Titular: cambia el bundle de producción |
| B. Entrada heredada aparte | Servir un bundle alternativo solo a WebViews antiguos (`nomodule` o entrada separada) | Duplica el build y el mantenimiento; complica el `release.json` y los hashes de chunk | Titular |
| C. Exigir WebView actualizado | No tocar el bundle y declarar API 26 fuera de soporte de contenido | Reduce la base de dispositivos compatibles; puede exigir subir `minSdk`, que aquí está prohibido | Titular |
| D. Documentar y no actuar | Dejar el límite escrito y no prometer render en API 26 | Ninguno ahora; el fallo llega a un usuario real | Titular |

**No se ejecutó ninguna.** En particular no se tocó `minSdk` (26) ni
`targetSdk` (35), no se relajó ninguna política de seguridad ni de red, y no se
modificó el `WebView` cliente para ignorar errores de script.

Nota sobre la opción A: transpilar sintaxis **no** es una relajación de
seguridad. Es un cambio de compatibilidad con coste en tamaño y velocidad, y
por eso necesita medición antes de aceptarse, no aprobación por defecto.

## 4. Qué puede probar hoy la APK de `main`

Con el artifact `nemesis-cuba-debug-apk` (`18427328596`, run `53205309962`,
commit `61009d39`, `versionName 0.1.0`, `versionCode 1`,
`cu.nemesis.cuba`, minSdk 26, targetSdk 35, buildType debug):

- Instalación, arranque y ciclo de vida de la actividad.
- Configuración y persistencia de la URL del portal.
- Lectura de la versión del `WebView` instalado en cada teléfono.
- Comprobación de cookies `__Host-` **solo** sobre origen HTTPS
  (`ANDROID_DEVICE_BENCHMARK.md` §7).

No puede probar:

- Que el contenido del portal se pinte en un teléfono cuyo WebView sea anterior
  a Chromium 80.
- Nada relacionado con release firmada, FCM o modo offline.

## 5. Qué espera la PR #190

#190 añade la matriz de emuladores y las pruebas instrumentadas; **no arregla el
render en API 26** ni lo declara resuelto. Su valor es haber hecho visible el
límite: antes había una única prueba en API 34; ahora hay tres niveles y el log
del nivel 26 muestra el error real en lugar de esconderlo.

Mientras no se elija una opción de §3, cualquier afirmación del tipo «funciona
en Android 8» debe limitarse a «la app instala y arranca»; el render del
contenido no está verificado en ese nivel.
