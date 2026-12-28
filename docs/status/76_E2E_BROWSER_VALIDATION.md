# 76 — Validación E2E real en navegador (P2.1)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-07
**Estado:** VALIDATED (local, con Chromium headless real sobre la pila completa).
**Arnés:** `tools/e2e/run.mjs`. **Ejecución de referencia:** `mxd24hcm_ke83`.

---

## 1. Pila ejecutada

| Componente | Detalle |
|---|---|
| PostgreSQL | 17.7 (binario embebido del entorno), base desechable por ejecución |
| API | `services/api/dist/server.js`, `NODE_ENV=test`, `MAIL_TRANSPORT=capture` |
| Web | `apps/web/dist` servido con proxy de `/auth` y `/worlds` a la API (mismo origen) |
| Navegador | Chromium headless de Playwright con SwiftShader (sin GPU física) |
| Datos | Sintéticos: usuario `e2e_<viewport>_<run>`, correo `@example.test` |

Sin mocks de Phaser, sin respuestas simuladas de la API y sin posiciones inventadas.

## 2. Recorrido automatizado (por cada viewport)

1. Registro por la interfaz (usuario, correo, contraseña de 12+).
2. Lectura del correo desde el capturador de pruebas y apertura de `/?verify=<token>`.
3. Verificación del correo.
4. Inicio de sesión real; cookie `__Host-` y sesión del servidor.
5. Apertura del mundo; `GET /worlds/.../position` devuelve la posición persistida.
6. Comprobación de que Phaser renderiza: `canvas` presente y **píxeles reales** decodificados del
   PNG (más de 5 colores distintos y presencia del naranja del personaje).
7. Movimiento con teclado (`d`): petición real `POST …/movement` con respuesta **200** y HUD con
   una `x` mayor que la confirmada anterior.
8. Movimiento con control táctil (`touch-south`): otra petición 200 y `y` mayor.
9. Recarga de la página: la sesión se recupera y el HUD coincide **exactamente** con
   `GET …/position` y con la posición previa a la recarga.
10. Logout: vuelve el formulario y `GET /auth/session` responde **401**.
11. Errores de consola no esperados: ninguno (los 401 de la comprobación anónima son esperados).

## 3. Resultado

| Viewport | Recorrido | Capturas | Red |
|---|---|---|---|
| 360×640 | OK | `registro`, `verificacion`, `login`, `escena-phaser`, `teclado-movimiento`, `tactil-movimiento`, `recarga-y-persistencia`, `logout` | `network.json` |
| 768×1024 | OK | idem | `network.json` |
| 1280×720 | OK | idem | `network.json` |

`RESULTADO: E2E OK` en la ejecución de referencia. Las capturas se guardan en
`artifacts/e2e/<run>/<viewport>/` (ignoradas por Git) y, en CI, se publican como artefacto del
workflow `E2E — navegador real`.

La captura de 1280×720 muestra el HUD con `conectado · posición del servidor`, la versión y la
posición confirmada, la zona TEST_ONLY con sus dos obstáculos y el personaje naranja.

## 4. Otras pruebas ejecutadas en la misma sesión

| Prueba | Comando | Resultado |
|---|---|---|
| Identidad contra PostgreSQL real | `npm run test:auth` | 16/16 |
| Movimiento autoritativo contra PostgreSQL real | `npm run test:pg-p2` | 18/18 |
| Unidad de la API (incluye Argon2id, cookies y origen) | `npm test -w @nemesis/api` | 35/35 |
| Coste de Argon2id | `npm run bench:auth` | hash p50 43,6 ms; verificación p50 29,4 ms |

## 5. Limitaciones

- La ejecución local requirió bibliotecas de Chromium y fuentes que el host del agente no trae; se
  instalaron en un prefijo temporal. En GitHub Actions, `playwright install --with-deps` las
  instala el propio job.
- La zona sigue siendo TEST_ONLY y la prueba no valida el mapa definitivo ni el arte final.
- La validación en GitHub Actions sobre el HEAD publicado se registra en el informe de entrega
  (doc 72) cuando el workflow exista en el repositorio.
