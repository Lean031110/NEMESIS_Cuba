# Estrategia de pruebas del frontend — NÉMESIS CUBA

**Principio:** una prueba debe verificar comportamiento real. No se considera validación completa que un componente “renderice”.

---

## 1. Pirámide actual

| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Unitario | Vitest | Lógica de movimiento, cliente HTTP, formato de estado |
| Componentes | Vitest + jsdom + Testing Library | Primitivas y `PlayerStatusPanel` |
| Integración de contrato | Vitest + `fetch` simulado | Rutas, cabeceras, errores, parcialidad |
| E2E | Playwright + API real + PostgreSQL real | Registro, login, mundo, estado, movimiento, persistencia, logout |
| Build | `vite build` + `tsc` | Tipos y artefactos de producción |

No se usan mocks de la API en E2E. En unitarios/componentes se inyecta `fetch` o una implementación de `PlayerStatusApi`; se prueba el código real del cliente y del componente, no una copia.

---

## 2. Comandos

```bash
npm run typecheck -w @nemesis/web
npm run test -w @nemesis/web
npm run lint
npm run build
npm run test:e2e
```

`npm run test:e2e` requiere Chromium de Playwright y PostgreSQL embebido. En este entorno se instaló Chromium y se rehidrataron los symlinks de `@embedded-postgres/linux-x64` (el `postinstall` estaba bloqueado por npm). No se modificó código del repositorio para ello.

---

## 3. Cobertura por archivo

| Archivo | Pruebas | Casos |
|---|---|---|
| `game/movementClient.test.ts` | 14 | Cola, secuencia, 409, idempotencia, cancelación |
| `api/client.test.ts` | 7 | GET, POST+CSRF, error, 204, red, no-JSON, cancelación |
| `api/messages.test.ts` | 4 | Conexión, sesión, permisos, códigos desconocidos |
| `player/playerStatusApi.test.ts` | 3 | 3 endpoints, parcialidad, codificación de URL |
| `player/statusView.test.ts` | 4 | Ánimo, umbrales, siesta, formato |
| `player/PlayerStatusPanel.test.tsx` | 4 | Carga, éxito, reintento, 401, fallo total |
| `ui/primitives.test.tsx` | 6 | Button, Meter, Field, StatusBanner, Badge |
| `lib/version.test.ts` | 2 | Identidad de fase |

**Total: 44 pruebas de workspace, 8 archivos.**

---

## 4. Resultados de la Entrega 1

| Comprobación | Resultado | Evidencia |
|---|---|---|
| `typecheck` | PASS | `tsc -p tsconfig.json` sin salida |
| `test -w @nemesis/web` | PASS 44/44 | Vitest, 8 archivos |
| `eslint apps/web/src tools/e2e/run.mjs` | PASS | Sin errores |
| `build` | PASS | 63 módulos; chunks separados |
| `test:e2e` | PASS 3 viewports | PostgreSQL 17.12 real; 9 pasos por viewport |
| Responsive | PASS | 360, 390, 768, 1366 sin overflow |
| Revisión visual | PASS | Capturas revisadas manualmente |
| Accesibilidad automática (axe) | NO EJECUTADA | Pendiente |

---

## 5. Qué se comprueba en E2E

Por cada viewport (360×640, 768×1024, 1280×720):

1. **registro** — formulario real, aviso de verificación.
2. **verificacion** — token del buzón de pruebas.
3. **login** — cookie de sesión y diagnóstico de posición.
4. **estado-del-jugador** — energía/saciedad/saldo coinciden con la API; reloj visible; «Actualizar» consulta de nuevo.
5. **escena-phaser** — canvas con colores reales y personaje naranja.
6. **teclado-movimiento** — `POST movement` 200 y HUD actualizado.
7. **tactil-movimiento** — botón táctil y HUD actualizado.
8. **recarga-y-persistencia** — posición confirmada sobrevive a la recarga.
9. **logout** — sesión revocada (401).

Además, se revisa que no haya errores de consola distintos de los 401 esperados.

---

## 6. Deuda de pruebas

| Falta | Prioridad | Cuándo |
|---|---|---|
| Pruebas de `AuthPanel` (modos, validación, error) | Alta | Entrega 2 |
| Pruebas de contrato con `zod`/validador runtime | Media | Cuando se añada el segundo dominio |
| `axe-core` en E2E | Media | Fase de pulido |
| Pruebas de zoom 200 % y 320 px | Media | Fase de pulido |
| Pruebas de PWA/offline | Baja | Cuando exista service worker |
| Pruebas de carga/estrés del panel | Baja | Cuando haya sondeo o WebSocket |

No se añaden pruebas que solo verifiquen “renderiza sin lanzar”. Las pruebas de primitivas comprueban ARIA, límites y clases; las de panel, estados y datos.
