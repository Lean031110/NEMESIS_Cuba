# Medición en dispositivo Android físico

**Estado:** procedimiento e instrumentación listos. **No hay mediciones reales
de hardware todavía**; este documento no contiene resultados inventados ni
valores de emulador presentados como teléfono. El único resultado local
existente sigue siendo `docs/art/evidence/performance-local.json` (Chromium
headless en VM, escritorio), que no sustituye esta prueba.

## 1. Qué se mide

La sonda `apps/web/src/game/perfProbe.ts` agrega datos reales de la sesión en
curso y los publica en `window.__NEMESIS_PERF__` (consola de depuración remota)
y, para el barrio, en `canvas.dataset`:

| Dato | Origen | Lectura |
|---|---|---|
| FPS medios, frame time p50/p95/máximo, frames > 33,4 ms | Tiempos reales de `update(time)` de Phaser | `snapshot.frames` |
| Heap JS usado/total/límite | `performance.memory` (solo Chromium) | `snapshot.heap`; `null` si el navegador no lo expone |
| Escena activa y contadores | `NeighborhoodScene` / `InteriorScene` | `snapshot.scene`, `snapshot.details` |
| Carga inicial | `performance.getEntriesByType('navigation')` y primer barrio listo | `snapshot.load` (`domContentLoadedMs`, `loadEventMs`, `firstSceneReadyMs`; `null` si no hay dato real) |
| Sesión, interiores y fugas | Transiciones y muestras de heap de la sesión | `snapshot.session` (`elapsedMs`, `interiorEnters`, `interiorExits`, `transitions`, `heapSamples`, `heapFirstBytes`, `heapLastBytes`, `heapMaxBytes`, `heapGrowthBytes`, `heapGrowthBytesPerMinute`) |
| Diagnóstico del barrio | `canvas.dataset`: `sceneFps`, `frameMsP50`, `frameMsP95`, `frameMsMax`, `longFrames`, `frameSamples`, `jsHeapUsedBytes`, `actors`, `assetsLoaded`, `assetsFailed`, `doors` | DOM |
| Diagnóstico del interior | `interior`, `interiorAssetsLoaded`, `interiorAssetsFailed`, `interiorX`, `interiorY` | DOM |

Los huecos mayores que 250 ms (pausa, pestaña oculta, cambio de escena) no
cuentan como frames lentos. Al entrar en un interior la ventana se reinicia;
al salir, la escena vuelve a `neighborhood`.

La carga inicial se lee de la entrada `navigation` real del navegador y del
instante en que el primer barrio queda listo (`firstSceneReadyMs`, ms desde
`timeOrigin`). Si el navegador no expone el dato o el evento aún no terminó,
la sonda devuelve `null`; no estima valores.

La sesión guarda como máximo las últimas 50 transiciones y 1800 muestras de
heap (una por segundo desde el bucle del barrio, sin timers nuevos).
`heapGrowthBytes` es la diferencia entre la última y la primera muestra;
`heapGrowthBytesPerMinute` normaliza esa diferencia por el tiempo real entre
ambas. Un valor positivo repetido en ciclos de interior o en una sesión larga
es una **señal para revisar** (junto con `assetsLoaded`, `interiorAssetsLoaded`
y las transiciones), no un veredicto automático de fuga: el heap de JavaScript
puede variar por recolector de basura, caché o texturas de GPU no incluidas en
`performance.memory`. `reset()` limpia la sesión y los frames, pero conserva
`firstSceneReadyMs` de la carga inicial.

Lectura desde la consola remota:

```js
JSON.stringify(window.__NEMESIS_PERF__.snapshot())
// Antes de cada escenario, para empezar la ventana limpia:
window.__NEMESIS_PERF__.reset()
```

## 2. Preparación

1. Build y backend funcional: usar una URL de staging/preview con API y
   PostgreSQL reales, o el entorno local completo que usa `npm run test:e2e`.
   Una página sin backend no permite medir la entrada real a interiores.
2. En el teléfono: Chrome Android actualizado, Opciones de desarrollador y
   depuración USB activadas. Conectar por USB y verificar `adb devices`.
3. Abrir la URL de juego (`/juego`) en el teléfono e iniciar sesión.
4. En el PC: abrir `chrome://inspect/#devices`, inspeccionar la pestaña del
   teléfono y dejar abierta la consola.
5. Anotar el build exacto (SHA de `main` o de la rama), modelo del teléfono,
   procesador, memoria RAM, versión de Android, versión de Chrome, red (Wi-Fi o
   datos) y si hay ahorro de batería activo.

## 3. Escenarios (repetir en al menos un Android modesto y uno medio)

Criterio de selección de la muestra (no es un umbral de rendimiento): un
**gama modesta** con 3–4 GB de RAM y Android 10–12, y un **gama media** con
6–8 GB de RAM y Android 13 o posterior, ambos con Chrome Android actualizado y
sin modo de ahorro de batería durante la prueba. Anotar la ficha real de cada
teléfono; si alguno no cumple ese perfil, registrarlo como «otro perfil», no
como el perfil previsto.

Para cada escenario esperar a que el barrio esté sincronizado y ejecutar
`window.__NEMESIS_PERF__.reset()` justo antes de empezar. Anotar el JSON
completo al terminar y el valor estable de `canvas.dataset.sceneFps`.

| # | Escenario | Duración / repeticiones | Qué registrar |
|---|---|---|---|
| S1 | Carga inicial de `/juego` | Hasta primera pantalla jugable | `performance.getEntriesByType('navigation')[0]` (`domContentLoadedEventEnd`, `loadEventEnd`), tiempo percibido hasta barrio visible, `assetsLoaded`, `assetsFailed`, `performance.getEntriesByType('resource')` del grupo `game:*` |
| S2 | Barrio en reposo y caminando | 60 s caminando y cambiando zoom | `snapshot.frames` (p50/p95/máximo, `longFrames`), `sceneFps`, `actors`, `heap`, uso de batería si el sistema lo muestra |
| S3 | Entrar y salir de un interior | 10 ciclos: entrar, caminar 3 s, salir | Tras cada ciclo: `snapshot.session.transitions` (heap de cada entrada/salida), `snapshot.heap.usedBytes` y `jsHeapUsedBytes`; `snapshot.session.interiorEnters`/`interiorExits` deben ser 10/10; `interiorAssetsLoaded` debe ser 1 dentro y ausente fuera; comparar `heapUsedBytes` del ciclo 1 y del 10 y anotar errores de consola |
| S4 | Interiores distintos | Bodega, cafetería, hospital, correo, casa (los que existan en la escena) | `interior`, `interiorAssetsLoaded`, `interiorAssetsFailed`, heap antes/después de cada salida |
| S5 | Escena densa (muchos objetos/NPC) | Usar una sesión con la lista de NPC ampliada (según datos reales del servidor; no inventar NPC en consola) o permanecer en la zona con más edificios y props | `actors`, `snapshot.frames`, `sceneFps`, `heap`; comparar con S2 |
| S6 | Pantalla pequeña y rotación | 360 px de ancho y orientación vertical/horizontal | Sin scroll horizontal, HUD y controles táctiles utilizables, sin recortes; anotar resolución CSS y `devicePixelRatio` |
| S7 | Red lenta y fallo de atlas | Chrome DevTools remoto: throttling lento y bloqueo de `urban-props-v002.png` | Tiempo de carga, `assetsFailed`, que la escena siga jugable con fallback |
| S8 | Sesión prolongada | 30 min caminando, cambiando zoom y entrando/saliendo de interiores cada 2–3 min | `snapshot.session` completo (`elapsedMs`, `heapSamples`, `heapFirstBytes`, `heapLastBytes`, `heapMaxBytes`, `heapGrowthBytes`, `heapGrowthBytesPerMinute`, transiciones); `canvas.dataset.assetsLoaded`/`assetsFailed` estables; errores de consola; batería y temperatura si el sistema las muestra |

`screenshots` o capturas del teléfono son evidencia útil, pero no sustituyen
los valores de la sonda.

## 4. Criterios y cierre

- Este documento **no fija umbrales de aprobación** nuevos: los criterios de
  aceptación de rendimiento (FPS/frame time, memoria, carga, batería) siguen
  pendientes de decisión del propietario y de la primera medición real.
- Los resultados reales se registrarán en un documento nuevo (o en una tabla
  fechada) con dispositivo, navegador, build y valores; no se mezclarán con
  `performance-local.json`.
- Un resultado de escritorio, emulador o CI no se presentará como medición de
  hardware Android.

## 5. Evidencia pendiente de hardware real

**Estado: no existe todavía ninguna medición en dispositivo Android físico.**
No hay resultados inventados ni de emulador. Falta registrar, para cada uno de
los dos teléfonos (uno modesto y uno de gama media):

| Dato pendiente | Dónde se obtiene |
|---|---|
| Modelo, procesador y RAM | Ajustes del teléfono o ficha del dispositivo |
| Versión de Android (y API) | Ajustes del teléfono; `adb shell getprop ro.build.version.release` |
| Versión de Chrome Android | Chrome → Ajustes → Acerca de Chrome; `chrome://version` remoto |
| SHA exacto del build probado | `git rev-parse HEAD` de la rama desplegada o servida |
| Red y ahorro de batería | Wi-Fi o datos; estado del ahorro de batería |
| S1: tiempo de carga inicial | `snapshot.load` (`domContentLoadedMs`, `loadEventMs`, `firstSceneReadyMs`), tiempo percibido hasta barrio visible, `assetsLoaded`, `assetsFailed` |
| S2: FPS y frame time | `snapshot.frames` (`fpsAvg`, `frameMsP50`, `frameMsP95`, `frameMsMax`, `longFrames`) y `sceneFps` |
| S2: heap | `snapshot.heap` (o `null` si Chrome no expone `performance.memory`) y `jsHeapUsedBytes` |
| S3: diez ciclos de interior | `snapshot.session.interiorEnters`/`interiorExits` y `transitions`; `usedBytes` tras el ciclo 1 y el 10; `interiorAssetsLoaded` dentro y ausente fuera; `frameSamples` |
| S4–S7 | Interiores distintos, escena densa, 360 px/orientación, red lenta y fallo de atlas |
| Estabilidad y fugas | `snapshot.session` de S8 (`heapSamples`, `heapGrowthBytes`, `heapGrowthBytesPerMinute`, `heapMaxBytes`), errores de consola, texturas retenidas y crecimiento de heap entre el ciclo 1 y el 10 |

Las capturas del teléfono son evidencia complementaria; no sustituyen los
valores de la sonda. No se fijan umbrales de aprobación hasta tener estas
mediciones reales. Un resultado de escritorio, emulador o CI no cuenta como
medición de hardware Android.

## 6. Comprobaciones automatizables ya cubiertas

- `apps/web/src/game/perfProbe.test.ts`: ventana de frames, percentiles,
  frames lentos, huecos, heap ausente/válido, publicación y limpieza global,
  carga inicial (`navigation` real y `null` sin dato), `firstSceneReadyMs`,
  contadores y límite de transiciones de interior, y resumen de muestras de
  heap con crecimiento/minuto sin inventar datos.
- `apps/web/src/game/interiors/InteriorScene.test.ts`: 10 ciclos de entrada y
  salida, liberación del atlas interior y recarga de frames sin duplicar
  listeners.
- `apps/web/src/game/sceneAssets.test.ts`: 10 ciclos de precarga/liberación del
  grupo interior sin tocar el mundo.
- `apps/web/src/game/territory/stressPlanning.test.ts`: planificación
  determinista de 1800 decoraciones, 600 edificios y 600 celdas de terreno.
- E2E `Chromium headless · 5 viewports`: 360×640, 390×844, 768×1024, 1280×720
  y 1366×768, sin scroll horizontal.

Estas pruebas no miden GPU, batería ni memoria del dispositivo real; para eso
está el procedimiento de las secciones 1–4.

## 7. Origen HTTPS obligatorio: cookies `__Host-` y WebSocket autenticado

**Requisito previo a cualquier medición de las secciones 1–4.** Si el origen no
es HTTPS, la sesión no existe y las cifras no significan nada.

### 7.1 Por qué

`services/api/src/auth.ts` emite dos cookies:

```
__Host-nemesis_session  Path=/; Secure; SameSite=Lax; HttpOnly
__Host-nemesis_csrf     Path=/; Secure; SameSite=Lax
```

El prefijo `__Host-` **exige** `Secure`, y Chromium —también el WebView— **no
almacena** cookies `Secure` recibidas por HTTP. El manifiesto de depuración
permite texto claro solo hacia `10.0.2.2`, `127.0.0.1` y `localhost`, que son
justo los orígenes donde la cookie se descarta. Síntoma típico: el `POST` de
login responde 200, la pantalla avanza, y la siguiente petición vuelve a dar
401 porque no había cookie.

### 7.2 Cómo preparar el origen

Cualquiera de estas tres, en este orden de preferencia:

1. **Staging real por HTTPS** (lo definitivo): `serverUrl` apunta al dominio del
   Worker. Requiere el despliegue, que es decisión del titular.
2. **Túnel TLS hacia el API local** (por ejemplo un túnel HTTPS con certificado
   válido delante de `http://127.0.0.1:PUERTO`). Vale para probar el flujo de
   sesión sin desplegar. El host del túnel debe ser el mismo en `serverUrl`,
   porque `originAllowed` solo admite el origen configurado.
3. **Certificado propio** instalado como CA del sistema en ambos teléfonos.
   Requiere `adb` y reinicio del dispositivo; no usar en teléfonos de terceros.

No se modifica el código para aceptar HTTP: `Secure` y `__Host-` son requisitos
de seguridad, no un obstáculo que se pueda relajar para la prueba.

### 7.3 Comprobación de la cookie (antes de medir)

En cada teléfono:

1. Instalar la APK con `serverUrl` apuntando al origen HTTPS.
2. Iniciar sesión. Antes de continuar, abrir inspección remota
   (`chrome://inspect` en el escritorio con el teléfono conectado por `adb`) y
   comprobar en `Application → Cookies` del origen:
   - existe `__Host-nemesis_session` con `Secure` ✔, `HttpOnly` ✔, `Path=/` ✔,
     sin `Domain`;
   - existe `__Host-nemesis_csrf` **sin** `HttpOnly` (el cliente debe poder
     leerla para la cabecera CSRF);
   - ninguna de las dos aparece en `localStorage` ni en `sessionStorage`.
3. `GET /auth/session` responde 200 y devuelve el mismo `playerId` tras
   recargar la página y tras cerrar y reabrir la app (la sesión sobrevive
   porque `onPause` hace `CookieManager.flush()`).

Evidencia a archivar: captura de las dos cookies (valor recortado), código de
estado de `/auth/session` y salida de `adb shell run-as` **no** usada (no se
extraen cookies de disco).

### 7.4 Comprobación del WebSocket autenticado

1. Con la sesión del punto 7.3, abrir el chat privado.
2. En la pestaña Network del inspector, confirmar que el handshake del
   WebSocket viaja al mismo origen (`wss://`), envía la cookie de sesión y
   **no** lleva token, `playerId` ni secreto en la URL ni en la query.
3. Enviar un mensaje desde el teléfono A y comprobarlo en el B; cortar la red
   del A (modo avión 10 s) y confirmar que al volver reconecta y no duplica
   mensajes ni salta huecos de secuencia.
4. Cerrar sesión desde el teléfono B y confirmar que el socket del A deja de
   entregar mensajes de esa conversación.

Evidencia: captura del handshake con la cabecera `Cookie` recortada, la
secuencia de mensajes en ambos teléfonos y los errores de consola.

### 7.5 Qué no se declara

- No hay mediciones físicas todavía. Este documento no contiene FPS, memoria ni
  batería de ningún teléfono real.
- Una APK **debug** no es una versión de producción: `android/build.gradle.kts`
  no define `signingConfigs`, así que la release no está firmada y no se
  distribuye.
- No se crea ni se modifica ningún keystore desde aquí.

