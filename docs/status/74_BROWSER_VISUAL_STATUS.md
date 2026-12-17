# 74 — Verificación visual real del juego en navegador

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-07
**Estado:** **VERIFICADO con navegador real** (Chromium headless + SwiftShader) sobre la pila
completa React + Phaser 4 + Fastify + PostgreSQL. Ver `docs/status/76_E2E_BROWSER_VALIDATION.md`
para resultados y capturas.

La versión anterior de este documento declaraba la prueba como no realizada porque el entorno no
tenía navegador. Eso ya no es cierto: el arnés `tools/e2e/run.mjs` instala Chromium (en CI con
`--with-deps`) y ejecuta el recorrido completo sin mocks.

---

## 1. Qué se comprueba de verdad

| Comprobación pedida | Estado |
|---|---|
| React carga | **Sí**, en navegador |
| Phaser inicializa una escena real | **Sí** (`canvas` presente y renderizado) |
| El canvas contiene píxeles de escena | **Sí**: decodificación PNG con > 5 colores y presencia del naranja del personaje |
| Mapa visible / personaje aparece | **Sí** (capturas por viewport) |
| Movimiento con teclado | **Sí**, con petición real `POST …/movement` 200 |
| Controles táctiles | **Sí**, mismo contrato |
| HUD muestra la posición confirmada | **Sí**, comparada con `GET …/position` |
| Persistencia tras recargar | **Sí**, la posición del HUD coincide con PostgreSQL |
| Logout invalida la sesión | **Sí**, `GET /auth/session` → 401 |
| 360×640, 768×1024, 1280×720 + capturas | **Sí**, como archivos locales y artefacto de CI |

## 2. Cómo se ejecuta

```bash
npm run build
PGBIN=/ruta/al/postgres/bin npm run test:e2e   # o NEMESIS_TEST_PG_URL=postgres://…
```

El arnés:

1. Crea una base desechable y aplica las migraciones 0001–0004.
2. Arranca la API real (`services/api/dist/server.js`) con `MAIL_TRANSPORT=capture` y origen
   `http://localhost:<puerto libre>`.
3. Sirve `apps/web/dist` desde un servidor estático con proxy de `/auth` y `/worlds` a la API
   (mismo origen, cookies reales).
4. Registra una cuenta por la interfaz, captura el correo, verifica, entra, juega, recarga y sale.
5. Guarda capturas, red y errores en `artifacts/e2e/<run>/<viewport>/`.

Chromium se lanza con SwiftShader (`--use-gl=angle --use-angle=swiftshader
--enable-unsafe-swiftshader`), de modo que no hace falta GPU física. Si el binario no está
instalado, el arnés ejecuta `npx playwright install --with-deps chromium` (en CI el runner permite
`sudo`).

## 3. Qué no demuestra

- No demuestra que el sonido, el arte final ni la jugabilidad sean los definitivos.
- La zona sigue siendo **TEST_ONLY**: no es el mapa de Cuba ni un parámetro productivo.
- No sustituye una revisión de accesibilidad ni de rendimiento en dispositivos reales.
