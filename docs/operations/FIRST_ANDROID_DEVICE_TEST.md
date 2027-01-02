# Primera prueba real en un teléfono Android — checklist

**Corte:** 2027-01-02 UTC · `main@61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`
**Estado:** procedimiento listo. **No hay ninguna prueba en teléfono físico
todavía.** Este documento no contiene resultados inventados ni presenta
emulador, CI o escritorio como prueba física.

## 1. Qué se va a probar y qué no

| Nivel | Qué demuestra | No sustituye |
|---|---|---|
| CI (`Node 22`, PostgreSQL, P1/P2, economía, E2E navegador) | contratos y laboratorios sobre código | render real en Android |
| Emulador API 26/34/35 (#190) | instalación, WebView y flujo instrumentado | teléfono físico, red móvil, batería |
| APK debug instalada en teléfono | contenedor nativo + WebView reales | APK release firmada (no existe) |
| Staging live | Worker/Render/Neon desplegados | que el despliegue corresponda a `main` si no hay `release.json` |

Esta checklist prueba **el contenedor Android y el portal servido por HTTPS**.
No firma una APK release, no cambia proveedores y no valida rendimiento
(para eso está [ANDROID_DEVICE_BENCHMARK.md](./ANDROID_DEVICE_BENCHMARK.md)).

## 2. Build bajo prueba

| Dato | Valor verificado |
|---|---|
| Workflow | `Android APK` (`.github/workflows/android-apk.yml`) |
| Run | [53205309962](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/53205309962) |
| Artifact | `nemesis-cuba-debug-apk`, ID **18427328596** |
| commit en `BUILD_INFO.txt` | `61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba` |
| SHA-256 del APK | `c30baa780d952993dfd2207a311ba126c9181801eb5643da9b53e6f06b27f58f` |
| versionName / versionCode | `0.1.0` / `1` |
| applicationId / minSdk / targetSdk | `cu.nemesis.cuba` / `26` / `35` |
| buildType | `debug` — **no** es release ni está firmada para distribución |
| Creado / expira | 2027-01-01T21:56:32Z / **2027-01-31T21:56:32Z** (30 días) |
| Tamaño del artifact | 1 251 131 bytes |

El SHA-256 se recomputó al descargar el artifact y coincide con
`SHA256SUMS.txt` y con el valor aportado por el titular. El artifact caduca el
2027-01-31; si se necesita después, hay que volver a ejecutar el workflow
`Android APK` sobre `main` y anotar el nuevo ID/SHA. No se firma una release.

## 3. Requisitos que aporta el titular

- Una URL **HTTPS** de staging que sirva el portal y la API. La URL canónica
  declarada en `wrangler.toml` es
  `https://nemesis-cuba-edge.lean031110-lba.workers.dev/`, pero **no se debe
  asumir que ya sirve `main@61009d39`**: comprobar `/release.json` (§5.3) o
  desplegar antes. Este documento no inventa una URL nueva.
- Una **cuenta sintética** de pruebas y su contraseña, entregadas por un canal
  privado. No se escriben en el repositorio, en capturas ni en issues. La
  preparación de la cuenta está en `tools/test-env/create-test-account.mjs`
  (exige `ALLOW_TEST_ACCOUNT=yes` y confirmación del host).
- Un teléfono Android con depuración USB y `adb` en el PC.
- Confirmación de que la prueba es interna/QA y no una distribución pública.

## 4. HTTPS obligatorio: por qué no vale `http://`

`services/api/src/auth.ts` emite dos cookies:

- `__Host-nemesis_session` — `HttpOnly`, `Secure`, `Path=/`, `SameSite=Lax`, sin `Domain`.
- `__Host-nemesis_csrf` — legible por JS, `Secure`, `Path=/`, `SameSite=Lax`, sin `Domain`.

El prefijo `__Host-` obliga a `Secure`, `Path=/` y ausencia de `Domain`.
Chromium y el `WebView` **descartan** cookies `Secure` sobre `http://`. Con un
origen HTTP el login puede responder 200 pero no habrá cookie, `/auth/session`
seguirá en 401 y el WebSocket autenticado no podrá abrirse.

La APK debug solo permite tráfico claro hacia `10.0.2.2`, `127.0.0.1` y
`localhost` (emulador/local). Cualquier otro origen debe ser `https://`.
No se debe desactivar TLS, `Secure`, `SameSite` ni la comprobación de origen
para «hacer que funcione».

## 5. Checklist ordenada

Anotar antes de empezar: fecha/hora, modelo, versión de Android/API, tamaño de
pantalla, red (Wi-Fi/datos), SHA del APK, commit de `BUILD_INFO.txt`, origen
HTTPS y `worldId` que devuelva la sesión. No anotar contraseñas.

### 5.1 Instalar y comprobar el build

```bash
adb devices
adb install -r NemesisCuba-debug.apk
adb logcat -c
adb logcat -s NemesisWeb:V chromium:V
```

- [ ] La instalación termina sin error.
- [ ] Al abrir la app, `logcat` muestra
      `APK 0.1.0 commit=61009d39ca2a724f5e8c7eb2e3f7cef4ad313eba`.
      Si el commit no coincide, se está probando otro build: parar.
- [ ] La app pide la URL del portal en el primer inicio.

### 5.2 Configurar el origen HTTPS

- [ ] Escribir la URL `https://…` completa (sin barra final es aceptable).
- [ ] Si ya había otra URL, usar el acceso directo **Configurar servidor**
      (mantener pulsado el icono) o:

```bash
adb shell am start -n cu.nemesis.cuba/cu.nemesis.cuba.MainActivity \
  --es serverUrl https://<worker>/
```

- [ ] La app carga el portal, no una pantalla de error de red.
- [ ] No aparece un aviso de certificado ni contenido mixto.

### 5.3 Acreditar qué build sirve el origen (antes de login)

Con el PC, contra el mismo origen:

```bash
curl -fsS "https://<worker>/release.json?nemesis_release_probe=$(date +%s)"
curl -fsS "https://<worker>/health"
curl -fsS "https://<worker>/ready"
```

- [ ] `/release.json` devuelve JSON con `commit` y `builtAt`. Si devuelve HTML
      del SPA, el origen no sirve un bundle con marcador: es un build anterior.
- [ ] `/health` y `/ready` responden 200. `/ready` debe declarar las
      migraciones esperadas; no se interpreta como prueba de la rama Neon usada
      por Render.
- [ ] Anotar el commit servido. Si no es `61009d39`, la prueba es válida para el
      contenedor Android pero **no** para ese `main`; decirlo así.

### 5.4 Sesión y cookies

Antes de entrar:

- [ ] `GET /auth/session` responde **401** con `{"error":"unauthenticated"}`.

Entrar con la cuenta sintética:

- [ ] El formulario de `/entrar` responde sin error y vuelve al portal.
- [ ] En `chrome://inspect/#devices` (la APK debug habilita
      `WebContentsDebuggingEnabled`) abrir el `WebView` y revisar
      Application → Cookies del origen:
  - [ ] `__Host-nemesis_session`: `Secure`, `HttpOnly`, `Path=/`, sin `Domain`.
  - [ ] `__Host-nemesis_csrf`: `Secure`, `Path=/`, sin `Domain`; legible por JS
        (el cliente la envía en la cabecera `x-csrf-token`).
  - [ ] Ambas con `SameSite=Lax`.
  - [ ] Ninguna de las dos está en `localStorage` ni en `sessionStorage`.
- [ ] `GET /auth/session` responde **200** con la sesión y el `worldId` del
      personaje. Anotar ese `worldId`; no inventar uno.
- [ ] Recargar la app y confirmar que la sesión persiste.
- [ ] `POST /auth/logout` (o el botón de salir) revoca la sesión:
      `/auth/session` vuelve a 401 y las cookies desaparecen.

### 5.5 Juego, WebSocket y movimiento autoritativo

- [ ] Abrir `/juego` desde la app y esperar a que el barrio esté listo.
- [ ] En la consola remota, confirmar que el WebSocket usa `wss://` y el mismo
      origen:
  - [ ] `/ws/chat?worldId=<worldId>` (chat).
  - [ ] `/ws/presence?worldId=<worldId>` (presencia).
  - [ ] Handshake `101`, sin errores de contenido mixto ni `Mixed Content`.
- [ ] Cambiar a modo avión y volver: la app muestra reconexión/`offline` y
      reintenta; no se inventan saldos ni posiciones.
- [ ] Tocar la calle para fijar un destino. En la pestaña Network se observa
      `POST /worlds/<worldId>/players/me/movement/destination` con
      `If-Match` e `Idempotency-Key`. El servidor confirma la ruta; el cliente
      **no** teletransporta al personaje.
- [ ] Mover con el control cardinal: `POST /worlds/<worldId>/players/me/movement`
      con `{direction, sequence}` y las mismas precondiciones.
- [ ] Cerrar y reabrir la app: la posición que muestra es la que el servidor
      devuelve en `GET /worlds/<worldId>/players/me/movement`, no una posición
      guardada en el cliente.
- [ ] Si hay una segunda sesión de la misma cuenta, no se afirma sincronización
      en tiempo real entre dispositivos sin comprobarla; anotar lo observado.

### 5.6 Reloj mundial

- [ ] `GET /worlds/<worldId>/world-clock` devuelve `worldTimeMs`, `tick`,
      `tickMs` y `version`.
- [ ] El reloj visible avanza sin que el cliente lo recalcule como autoridad.
- [ ] Pausar la app, esperar y volver: el reloj se reconcilia con el servidor,
      no continúa con una cuenta local inventada.
- [ ] Si `/world-clock` falla, la interfaz muestra el error y no un valor
      inventado.

### 5.7 Manejo de errores

- [ ] Sin red: banner de `offline`/`server_unavailable`/`reconnecting`, cartera
      con `—` y operaciones económicas desactivadas.
- [ ] Sesión revocada o expirada: la app vuelve a `/entrar`; no muestra datos
      privados como si siguiera autenticada.
- [ ] 403 de origen/secreto del borde: la app no entra; revisar el Worker y
      `NEMESIS_EDGE_SECRET`, no relajar CORS/origen.
- [ ] 503 `edge_secret_not_configured` o `backend_not_configured`: no es un
      éxito; registrar el error y parar.
- [ ] Ningún error de consola se ignora: anotar mensaje y paso.

### 5.8 Captura de evidencia

- [ ] `adb logcat -d -s NemesisWeb:V chromium:V > android-<fecha>.log`.
- [ ] Consola remota: guardar errores y avisos con su paso.
- [ ] Capturas de pantalla de: configuración de URL, portal, `/juego`, error
      sin red y reloj. Ocultar correo, contraseña y cookies.
- [ ] Respuesta de `/release.json`, `/health`, `/ready` y `/auth/session`
      (sin cookie ni token).
- [ ] Tabla de resultados con dispositivo, Android, build, origen, `worldId`
      y resultado por paso.

## 6. Tabla de resultados (rellenar en la prueba)

| Campo | Valor |
|---|---|
| Fecha/hora y zona | |
| Modelo de teléfono | |
| Android / API | |
| Red | |
| SHA-256 del APK | |
| `commit` de `BUILD_INFO.txt` | |
| `commit` de `/release.json` | |
| Origen HTTPS | |
| `worldId` | |
| Login y cookies | |
| `/auth/session` antes/después | |
| WebSocket `wss` | |
| Movimiento autoritativo | |
| Reloj mundial | |
| Errores y logs | |
| Resultado global | |

## 7. Límites y cosas que no se deben afirmar

- No hay prueba física todavía; el emulador y la CI no cuentan como tal.
- La APK es `debug`: permite tráfico claro solo hacia emulador/local y no es
  una build de distribución. No se firma ni se publica una release aquí.
- La CI de API 26 usa un WebView antiguo y **no valida render de contenido**;
  API 34/35 sí. Un verde de API 26 no prueba que la interfaz se vea bien.
- Un `/release.json` con el commit correcto acredita el bundle del Worker, no
  que Render corra desde `main` ni que Neon esté reconciliado en la rama de
  Render.
- No se inventan URL, credenciales, `worldId`, capturas ni resultados.
- No se cambian cookies, CSRF, CORS, origen ni WebSocket para sortear un fallo.

Véase también [ANDROID_DEVICE_BENCHMARK.md](./ANDROID_DEVICE_BENCHMARK.md),
[CLOUDFLARE_DEPLOYMENT.md](./CLOUDFLARE_DEPLOYMENT.md) y
[DEPLOY_STAGING_PREFLIGHT.md](./DEPLOY_STAGING_PREFLIGHT.md).
