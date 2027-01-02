# Matriz de emuladores Android: API 26, 34 y 35

**Estado:** ejecutado en CI, **no en teléfonos físicos**. Las cifras de este
documento salen de los XML JUnit publicados como artefactos, no de una
descripción de la PR.

## 1. Run de referencia

Run `53226440941` del workflow `Android APK`, head
`7b5ea9a567a40cb81b982b63ee10f1913284489e`, cinco jobs en `success`:

| Job | Resultado |
| --- | --- |
| Compilar APK debug | success |
| Prueba instrumentada en emulador API 26 | success |
| Prueba instrumentada en emulador API 34 | success |
| Prueba instrumentada en emulador API 35 | success |
| Empaquetar release sin firmar | success |

Antes de esta PR solo existía el nivel 34.

## 2. Conteos por nivel

Leídos de `TEST-emulator-5554 - <versión>-_-.xml` dentro de cada artefacto:

| API | Versión Android | Pruebas | Fallos | Errores | Omitidas | Duración |
| --- | --- | --- | --- | --- | --- | --- |
| 26 | 8.0.0 | 13 | 0 | 0 | 0 | 16.739 s |
| 34 | 14 | 13 | 0 | 0 | 0 | 40.727 s |
| 35 | 15 | 13 | 0 | 0 | 0 | 32.423 s |

Los 13 casos son los mismos en los tres niveles:

```text
conservaLaCookieAlRecrearLaActividad
sobreviveAPausaYReanudacion
reutilizaElServidorGuardadoAlReabrirLaAplicacion
laNavegacionAtrasVuelveAlPortal
reintentaLaCargaAlRecibirOnAvailableDelCallbackRegistrado
elHelperDeReintentoRecargaSoloConLaPantallaDeErrorVisible
restauraLaPaginaAlRecrearLaActividad
cargaElPortalConfigurado
registraYDaDeBajaElCallbackDeRedConElCicloDeVida
mantieneElContenidoDentroDeLosInsetsDelSistema
elWebViewTieneJavaScriptYAlmacenamientoActivos
conservaLaCookieDelPortalAlPausarLaAplicacion
muestraLaPantallaDeErrorSinServidor
```

## 3. Artefactos

| Artefacto | ID | Tamaño |
| --- | --- | --- |
| `nemesis-cuba-debug-apk` | `18436601502` | 1 251 113 B |
| `nemesis-cuba-release-unsigned` | `18435868585` | 44 154 B |
| `android-emulator-reports-api26` | `18436503268` | 69 543 B |
| `android-emulator-reports-api34` | `18436038535` | 154 316 B |
| `android-emulator-reports-api35` | `18435834315` | 123 788 B |
| `android-reports` | `18436074792` | 23 052 B |
| `android-web-dist` | `18436203721` | 759 153 B |

Los informes de nivel 26 pesan la mitad que los de 34/35 porque la captura de
pantalla y el log son más cortos: el contenido no llega a pintarse. El motivo
está en [`ANDROID_WEBVIEW_API26.md`](./ANDROID_WEBVIEW_API26.md).

## 4. Qué prueba y qué no prueba este verde

Prueba, en los tres niveles:

- Que la actividad arranca y sobrevive a recreación, pausa y reanudación.
- Que la URL del servidor se guarda y se reutiliza.
- Que la cookie del portal sobrevive a la recreación y a la pausa.
- Que el callback de red se registra y se da de baja con el ciclo de vida.
- Que el reintento solo actúa con la pantalla de error visible.
- Que los `insets` del sistema no recortan el contenido.

No prueba:

- Que el HTML del portal se ejecute. En API 26 el bundle actual no se
  interpreta (`Unexpected token ?`), así que `cargaElPortalConfigurado` acredita
  que la carga se intenta y se instrumenta, no que el contenido funcione.
- Rendimiento, memoria ni batería: eso es
  [`ANDROID_DEVICE_BENCHMARK.md`](./ANDROID_DEVICE_BENCHMARK.md) en hardware
  real.
- Nada sobre una release firmada ni sobre distribución en tienda.

## 5. APK de `main` frente a APK de esta PR

| Origen | Run | Artifact APK | Commit | `versionName`/`versionCode` | minSdk/targetSdk |
| --- | --- | --- | --- | --- | --- |
| `main@61009d39` | `53205309962` | `18427328596` | `61009d39ca2a` | 0.1.0 / 1 | 26 / 35 |
| esta PR `7b5ea9a5` | `53226440941` | `18436601502` | `7b5ea9a567a4` | 0.1.0 / 1 | 26 / 35 |

Ambas son `debug`, `applicationId cu.nemesis.cuba`, y ninguna es apta para
producción. La diferencia está en las pruebas y en la matriz, no en la firma ni
en el SDK.
