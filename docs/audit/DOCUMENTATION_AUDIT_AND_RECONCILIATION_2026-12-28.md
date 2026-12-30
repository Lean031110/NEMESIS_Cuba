# Auditoría y reconciliación documental integral — 2026-12-28

**Estado:** AUDITORÍA EJECUTADA · documento normativo para el corte.
**Repositorio:** `Lean031110/NEMESIS_Cuba` (público; rama predeterminada `main`).
**SHA base de `main`:** `5231271225940fcfb7a8d44c6303805a67d84cde` (2026-12-28).
**Actualización de verificación:** `main@d1a0ccd544dacbda7a48448fe2db0c02d40f7abc` (2026-12-29), que incluye el squash de #155 (fase 2 de interiores).
**Rama de esta entrega:** `docs/reconciliation-2026-12-28`, creada desde el SHA base; PR [#156](https://github.com/Lean031110/NEMESIS_Cuba/pull/156), HEAD consultable en GitHub.
**Alcance:** documentación y verificación documental. Se modificaron Markdown, `package.json` (scripts de docs), `.github/workflows/ci.yml` (solo para ejecutar el chequeo documental) y `tools/ci/check-docs-links.*`; no se modificaron código de producto, migraciones, contratos ni ramas/PR funcionales.

> Este informe sustituye como referencia de estado a los cortes del 2026-12-18 y del 2026-12-22. Los informes fechados anteriores se conservan como `HISTORICAL_SNAPSHOT` y no se reescriben. El estado operativo vigente se resume en [CURRENT_STATUS](../status/CURRENT_STATUS.md); el mapa por dominio está en [DOMAIN_IMPLEMENTATION_MAP](../status/DOMAIN_IMPLEMENTATION_MAP.md); las PR y ramas pendientes están en [OPEN_PRS_AND_BRANCHES_2026-12-28](../status/OPEN_PRS_AND_BRANCHES_2026-12-28.md).

## 1. Método y cobertura real

1. Inventario del árbol con `git ls-tree -r --name-only 5231271`.
2. Lectura completa de los documentos de gobierno, estado, decisiones, índice, arquitectura, marca, migraciones y contratos de estado.
3. Búsqueda dirigida en los 196 documentos activos de `docs/` del SHA base para SHAs caducados, recuentos, «pausa», «3/4», migraciones `0031`/`0032`, PR integradas y afirmaciones de despliegue.
4. Contraste con código, migraciones, pruebas, `package.json`, workflows y GitHub Actions del SHA base.
5. Consulta de PR abiertas y de sus `check-runs` mediante la API de GitHub.
6. Ejecución de verificadores en GitHub Actions sobre la rama documental (véase §7); el informe distingue esos resultados de pruebas locales y de los checks de main.

**Cobertura declarada:** se inspeccionaron íntegramente 27 documentos del SHA base y se rastrearon por búsqueda dirigida sus 196 documentos activos. La rama añade 12 Markdown: 452 Markdown totales, 407 bajo `docs/`, 208 documentos activos, 199 archivados y 45 Markdown fuera de `docs/`. **No se leyó línea por línea la totalidad de los 196 documentos base ni las 199 copias de `docs/archive/`.** Las zonas no inspeccionadas se enumeran en §9. No se declara cobertura total del corpus.

### 1.1 Inventario calculado en el SHA base

| Métrica | Valor | Comando |
|---|---:|---|
| Archivos versionados (blobs; sin contar directorios) | 1 466 | `git ls-tree -r --name-only 5231271 \| wc -l` |
| Archivos Markdown versionados en el SHA base | 440 | `git ls-tree -r --name-only 5231271 \| grep -c '\.md$'` |
| Markdown bajo `docs/` en el SHA base | 395 | `git ls-tree -r --name-only 5231271 docs \| grep -c '\.md$'` |
| Documentos activos (`docs/` sin `archive/`) | 196 | ídem, excluyendo `docs/archive/` |
| Copias históricas en `docs/archive/` | 199 | ídem |
| Markdown fuera de `docs/` | 45 | guías raíz, marca, base de datos y herramientas |
| Migraciones SQL | 32 (`0001`–`0032`) | `ls db/migrations/*.sql` |

Los recuentos anteriores sustituyen a `424 / 225 / 199` y a `0001–0030`/`0001–0031` que aparecían en documentos de diciembre. Cualquier cifra futura debe recalcularse, no copiarse.

## 2. Matriz de contradicciones y correcciones

| ID | Contradicción detectada | Evidencia del SHA base | Corrección aplicada |
|---|---|---|---|
| C-01 | README, índice y gobernanza fechaban el corte en 2026-12-18 con `main@a3e5bfd`. | `git rev-parse HEAD` = `5231271`; siete commits posteriores (`3be4882`, `092ff9b`, `30b8731`, `a5062de`, `387e84a`, `72f893d`, `5231271`). | Corte actualizado a 2026-12-28 y `5231271` en README, `docs/README.md` y gobernanza. |
| C-02 | Se afirmaba que las migraciones terminaban en `0030` o `0031` y que `0032` seguía fuera de `main`. | `db/migrations/0031_player_destination_route.sql` y `0032_continuous_world_clock.sql` existen en `main`. | Secuencia corregida a `0001–0032` en gobernanza, índice, CURRENT_STATUS, arquitectura y base de datos. |
| C-03 | NC-101/NC-102 figuraban como `SPECIFIED` y con pausa/offset heredados. | `0032` añade restricciones que impiden pausas y offsets; `services/api/src/game.test.ts` exige `404` en `/admin/world-clock/pause` y `/resume`; `apps/web` y `packages` no usan `timeOffsetMs`. | Estado corregido a **IMPLEMENTED en main** (integrado por #114). Se conserva pendiente la verificación física en dispositivo. |
| C-04 | NC-103/NC-105 figuraban como no integradas o candidatas. | `0031`, `services/api/src/movement.ts`, `packages/game-store`, auditorías AUD-01–AUD-08 y #110 integrada en `30b8731`. | Estado corregido a **IMPLEMENTED en main**; la verificación física y de rendimiento sigue pendiente. |
| C-05 | La PR #122 se describía como Draft y no fusionada; CURRENT_STATUS §9 la trataba como rama. | #122 está `closed` y `merged=true`; squash `52312712` es el HEAD de `main`. | Se registra la integración de la base de assets V0.1 en `main`. Los 12 recursos siguen `draft`/`owner-review-required`/`distributionReady=false`. |
| C-06 | La PR #123 no aparecía en el estado vigente. | `387e84ac` («consolida el barrio Phaser, movimiento, descanso y reloj continuo (#123)») está en `main`. | Añadida al historial integrado y al mapa por dominio. |
| C-07 | La PR #114 se describía como «VERIFIED, no integrada». | `a5062de8` («reloj continuo y conectividad con cartera honesta (#114)») está en `main`. | Estado corregido: integrada; su verificación histórica se conserva como evidencia de su SHA. |
| C-08 | Recuentos documentales `424/225/199`. | §1.1: 440 Markdown en el SHA base (452 en la rama), 395 bajo `docs/` (407 en la rama), 196 activos base (208 en la rama), 199 de archivo. | Recuentos recalculados y nota de que el inventario no equivale a cobertura leída. |
| C-09 | `db/migrations/README.md` exigía `BEGIN;`/`COMMIT;` en cada archivo. | `packages/runtime/src/migrations.ts` rechaza control transaccional; las migraciones solo lo mencionan en comentarios. | Convención corregida: la transacción la controla `runMigrations()`; nunca incluir `BEGIN/COMMIT`. |
| C-10 | `SERVICE_CATALOG.md` decía que el esquema conserva pausa y que la migración NC-101/102 estaba pendiente. | `0032` aplicada; restricciones `game_world_clock_never_paused` y `game_character_life_no_time_offset`. | Corregido a estado implementado en `main`; columnas históricas conservadas a cero. |
| C-11 | `SYSTEM_ARCHITECTURE.md` decía que la migración de reloj «no está en main». | `0032` en `main`. | Corregido y enlazado a la migración. |
| C-12 | `DATABASE_ARCHITECTURE.md` decía que la retirada de pausa/offset no existía en `main`. | `0032` en `main`. | Corregido; se distingue esquema histórico de comportamiento vigente. |
| C-13 | `WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` cerraba con «aún no se declara implementado». | Reloj, destino y cámara sí están implementados; proximidad completa, validación física y proyección isométrica no. | Añadida matriz de estado real: implementado / parcial / pendiente. |
| C-14 | `brand/BRAND.md` describía arcada + palabra y enumeraba archivos inexistentes. | Solo existe `brand/logos/nemesis-cuba-logo-800.png`; no existen `logo.svg`, `logo.png`, `icon.svg`, `favicon.svg` ni `generate-logo.mjs`. | Inventario corregido; se registra la decisión del propietario (palma centrada con sol detrás, sin letras ni monograma NC) y se marca el PNG actual como histórico no autorizado. |
| C-15 | Documentos canónicos fijaban cámara 2D oblicua 3/4 y negaban el isométrico. | Dirección VIS-002 aprobada (PR #144, aún abierta) y recogida en `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md`. | Referencias 3/4 marcadas como históricas; VIS-002 registrada como decisión visual aprobada con migración pendiente. |
| C-16 | `docs/art/ART_DIRECTION_GENERATED_FOUNDATION.md` decía «sin diamante isométrico». | VIS-002 establece rombo 2:1. | Encabezado de supersesión; el documento se conserva como estado de la base generada. |
| C-17 | Roadmap afirmaba `main=5c16356`, fase 6 «no iniciada» y LLM opcional. | `main=5231271`; NPC determinista implementado; AI-001 propone cero LLM. | Encabezado histórico reforzado y enlace al mapa actual; no se usa como estado vigente. |
| C-18 | `TEST_MATRIX.md` listaba «pausa» como capacidad probada de `game-store`. | La pausa se retiró por NC-101; las pruebas actuales exigen su ausencia. | Nota histórica: la fila describe el corte anterior a NC-101. |
| C-19 | README afirmaba que «el código de `app/` no forma parte de esta migración» y que la fundación estaba en «PR #1 Draft». | `apps/web`, `apps/admin`, `services/` y `packages/` existen en `main`; la PR #1 no gobierna el estado actual. | Sección marcada como histórica y sustituida por el estado real del monorepo. |
| C-20 | El índice no localizaba economía 77–91, arte, auditorías nuevas, UX-001, VIS-002, AI-001 ni MCP. | Archivos presentes en `docs/`. | Índice ampliado con las fuentes nuevas y su estado. |
| C-21 | `AGENTS.md` ordenaba leer primero `AGENT_GUIDE.md`; `AGENT_GUIDE.md` ordenaba leer `AGENT_GUIDE.md` y `MASTER_PROMPT.md`; tres textos podían competir como autoridad. | Los tres archivos existen y se solapan. | Precedencia explícita: `AGENTS.md` es la puerta canónica; `AGENT_GUIDE.md` desarrolla ingeniería sin contradecirlo; `MASTER_PROMPT.md` queda como suplemento operativo subordinado, no normativo. |
| C-22 | El job de despliegue conserva el nombre «Actualización 0001 → 0030» aunque el árbol tiene `0032`. | `.github/workflows/deploy-cloudflare.yml` líneas 100–101; `tools/migrations/run.mjs` ejecuta y valida 0031/0032. | Deuda de nomenclatura registrada. El único workflow modificado en esta entrega es `.github/workflows/ci.yml`, para ejecutar `docs:check` y `test:docs`; no se cambió el workflow de despliegue ni su gate de derechos. |
| C-23 | CURRENT_STATUS decía que no había un conjunto de checks utilizable y no declaraba CI PASS. | 25 checks sobre `5231271`: 24 `success`; 1 `failure` en «Esperar checks, desplegar y hacer smoke». | Estado CI actualizado con el detalle y la causa del único fallo. |
| C-24 | El estado no distinguía con precisión #155/#141/#122. | #122 fusionada; #141 cerrada sin fusión; #155 integrada como squash `d1a0ccd5`. | Mapa de PR actualizado; #155 ya no se declara abierta. |
| C-25 | Riesgo de presentar geografía nacional, APK, IA nativa o assets como listos. | No hay paquete de geografía, ni `android/`, ni sistema conversacional NPC en `main`; los assets no están `approved`. | Mapa por dominio con estados explícitos y pendientes por PR. |

## 3. Documentos creados

| Documento | Propósito |
|---|---|
| `docs/status/DOMAIN_IMPLEMENTATION_MAP.md` | Mapa único por dominio: decisión, contrato, implementación, prueba y pendientes. |
| `docs/status/OPEN_PRS_AND_BRANCHES_2026-12-28.md` | Inventario de PR abiertas, ramas, SHAs, estado y clasificación. |
| `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` | VIS-002: dirección isométrica aprobada, límites y migración pendiente. |
| `docs/ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md` | UX-001: mundo a pantalla completa, HUD y centro de aplicaciones. |
| `docs/research/AI_AGENT_MCP_TOOLING_2026-12-27.md` | Herramientas MCP de desarrollo para agentes; no son runtime. |
| `docs/architecture/AI_ARCHITECTURE.md` | Arquitectura AI-001 de inteligencias deterministas sin LLM, con estado real en `main` (integrada desde #140). |
| `docs/architecture/NPC_CONVERSATION_CONTENT_SYSTEM.md` | Sistema de conversación NPC escrita y contextual, especificado y no implementado. |
| `docs/implementation/AI_NATIVE_SYSTEMS_NO_LLM_IMPLEMENTATION_PROMPT.md` | Prompt de implementación de AI-001 (integrado desde #140). |
| `docs/audit/DOCUMENTATION_AUDIT_AND_RECONCILIATION_2026-12-28.md` | Este informe. |

Los documentos integrados provienen de #144, #138, #148 y #140; la arquitectura AI-001 y el prompt de implementación también se incorporaron desde #140. **Las PR de origen siguen abiertas y no se modificaron.** Los documentos llevan encabezado que distingue decisión, especificación e implementación.

## 4. Documentos actualizados

- `README.md`: corte, estado real, lectura canónica y límites.
- `AGENTS.md`: precedencia documental, estado del corte, reglas de PR y marca.
- `AGENT_GUIDE.md`: precedencia y estado del reloj/movimiento.
- `MASTER_PROMPT.md`: marcado como referencia histórica, sin autoridad paralela.
- `CLAUDE.md`: redirección explícita sin duplicar reglas.
- `docs/README.md`: corte, recuentos, índice ampliado y estados.
- `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`: corte, migraciones, PR y reglas nuevas.
- `docs/status/CURRENT_STATUS.md`: bloque vigente 2026-12-28; historia conservada.
- `docs/DECISION_LOG.md`: supersesión de NC-028 por VIS-002; estado real de NC-101–NC-105; propuestas AI-001.
- `docs/architecture/SERVICE_CATALOG.md`, `SYSTEM_ARCHITECTURE.md`, `DATABASE_ARCHITECTURE.md`: reloj continuo y migraciones.
- `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md`: matriz de implementación real.
- `docs/architecture/AI_ARCHITECTURE.md`: enlace a la propuesta AI-001 y aclaración del diagrama vigente.
- `docs/24_VISUAL_ART_DIRECTION_AND_ASSET_PIPELINE.md`, `docs/01`, `docs/03`, `docs/13`, `docs/21`, `docs/ux/47`, `docs/implementation/49`: supersesión de la cámara 3/4.
- `docs/art/ART_DIRECTION_GENERATED_FOUNDATION.md`: nota de supersesión por VIS-002.
- `brand/BRAND.md`: decisión de emblema e inventario real.
- `db/migrations/README.md`: convención transaccional correcta.
- `docs/testing/TEST_MATRIX.md`: nota histórica sobre «pausa».
- `docs/roadmap/PHASES_AND_ACCEPTANCE.md`: enlace al mapa vigente.
- `docs/status/README.md` y `docs/architecture/README.md`: propósito y fuentes actuales.

## 5. Documentos retirados o movidos

Ninguno. No se eliminó documentación ni evidencia. No se movieron auditorías fechadas. Las contradicciones se corrigieron en el documento vigente o se marcaron como históricas con enlace a la fuente actual.

## 6. Estado por dominio (resumen)

| Dominio | Estado en `main` (base `5231271`; actualización `d1a0ccd5`) | Fuente de evidencia | Pendiente |
|---|---|---|---|
| Monorepo, build y CI | IMPLEMENTED · VERIFIED en CI | `package.json`, `apps/`, `services/`, `packages/`, 25 checks | Deuda de nombres de jobs |
| Identidad, cuentas y privacidad | IMPLEMENTED · VERIFIED | `0004`, `auth.ts`, `tools/auth-lab` | — |
| Portal público y contenido | IMPLEMENTED | `apps/web/src/public`, `portal.ts`, `0025` | — |
| Administración y MFA | IMPLEMENTED · VERIFIED | `apps/admin`, `admin*.ts`, `0026` | — |
| Reloj continuo y siesta | IMPLEMENTED en `main` | `0032`, `game.test.ts`, #114 | Prueba física |
| Movimiento por destino y cámara | IMPLEMENTED en `main` | `0031`, `movement.ts`, #110 | Prueba física y rendimiento |
| Barrio Phaser e interiores | PARCIAL · FASE 2 EN MAIN | #123 + #155 (squash `d1a0ccd5`); `docs/art/INTERIORS_SYSTEM.md` | Interiores de todos los municipios y streaming |
| Geografía nacional jugable | NO IMPLEMENTADA | Solo catálogo/referencia y 16 orígenes | #143, #117, #124–#130, #134, #135 |
| Economía y ledger | IMPLEMENTED · VERIFIED | `0005/0006`, `packages/economy*`, `tools/*lab` | Parámetros `TEST_ONLY` |
| Economía nacional viva | IMPLEMENTED · VERIFIED | `0030`, `economy-world`, worker | Aprobación de parámetros |
| NPC | IMPLEMENTED base · PARCIAL | `0008/0020–0022`, `packages/npc` | Percepción, agregado, diálogo |
| IA nativa sin LLM | APROBADA · SPECIFIED · PARCIAL | `AI_ARCHITECTURE.md`; #142 | Sistema completo |
| Social, chat y notificaciones | IMPLEMENTED · VERIFIED | `0014–0019`, paquetes y labs | PWA offline |
| Misiones y eventos | IMPLEMENTED base | `0009`, `missions.ts`, `events.ts` | Expiraciones |
| Assets y licencias | PIPELINE IMPLEMENTED; recursos NO aprobados | `manifest.json` (12 `draft`), `registry.json` (32 `draft`) | Aprobación de derechos |
| UX full-screen y HUD | SPECIFIED | UX-001; #138 | Implementación |
| Arte isométrico | DIRECCIÓN APROBADA; NO IMPLEMENTADO | VIS-002; #144 | Migración y pruebas |
| APK Android | NO IMPLEMENTADO | No existe `android/` | #118 |
| Staging y despliegue | BLOQUEADO por gate de derechos | Run 52608970590 | Aprobación del titular |

Detalle, rutas y líneas en [DOMAIN_IMPLEMENTATION_MAP](../status/DOMAIN_IMPLEMENTATION_MAP.md).

## 7. Verificación ejecutada

| Comprobación | Comando | Resultado |
|---|---|---|
| Estado de rama y SHA base | `git rev-parse HEAD` | `5231271` antes de crear la rama |
| Alcance del diff | `git diff --stat origin/main...HEAD` + revisión de 52 rutas | 48 Markdown + `package.json`, `.github/workflows/ci.yml` y `tools/ci/check-docs-links.*` para validar documentación. El diff frente a `5231271` incluye el código de #155 ya integrado en `main`, no introducido por esta PR. |
| Enlaces relativos | `npm run docs:check` | PASS local (2026-12-29): 180 enlaces relativos correctos en 253 archivos Markdown |
| Pruebas unitarias del verificador | `npm run test:docs` | PASS local, 4/4 casos: enlaces válidos/directorios, exclusión de externos/anclas/rutas de app, detección de enlace roto y exclusión de `docs/archive/` |
| Formato | `npm run format:check` | PASS local (41 archivos frente a `HEAD~1`) |
| Diseño y verificación visual | `npm run design:check` y `npm run test:design-system` | PASS local (4/4 pruebas) |
| Lint y tipos | `npm run lint`, `npm run typecheck` | PASS local |
| Pruebas | `npm test` | PASS local (workspace tests y validación de assets); CI del HEAD final se consulta en la PR |

> **Nota de honestidad:** este documento no declara PASS de un comando que no se haya ejecutado en la rama. Los resultados reales de la última ejecución se registran al cerrar la entrega y se repiten en la descripción de la PR. Si un comando no se ejecutó, se declara `NOT TESTED`, no `PASS`.

### 7.1 CI observada en `main@5231271`

- 25 `check-runs` sobre el SHA: 24 `success`.
- `success`: Node 22 (formato, diseño, lint, tipos, pruebas y build), laboratorios PG17/PG18, P1/P2 PG17/PG18, economía PG17/PG18, migraciones PG17/PG18, Chromium headless 5 viewports, CodeQL, escaneo de secretos, contenedor/Compose. Aunque el nombre visible del job de actualización conserva la etiqueta histórica `0001 → 0030`, `tools/migrations/run.mjs` carga, valida y ejecuta las migraciones `0031` y `0032`, y sus assertions verifican ruta persistida, restricciones del reloj y normalización de pausas.
- `failure`: «Esperar checks, desplegar y hacer smoke» (run `52381007955`). El gate de distribución bloqueó los packs `buildings-community-v002`, `characters-citizens-v002`, `props-urban-v002`, `terrain-caribbean-v002` y `vehicles-cuban-v001` por `owner-review-required` y `distributionReady=false`. No se compiló, desplegó ni ejecutó smoke.
- Clasificación: **distribución externa bloqueada por aprobación de derechos del titular**, no regresión de producto ni fallo de staging operativo.

### 7.1b CI observada en `main@d1a0ccd5` (actualización 2026-12-29)

- 19 `check-runs`: 18 `success`, 1 `failure`.
- `success`: Node 22, Chromium headless de 5 viewports, SonarCloud, PG17/PG18, P1/P2, economía, migraciones, CodeQL, secretos y contenedor/Compose.
- `failure`: «Esperar checks, desplegar y hacer smoke» (run `52608970590`), por el mismo gate de derechos de assets. No es una regresión de producto.

### 7.2 PR #155 (integrada en `main`)

- #155 (`feat/neighborhood-interiors-phase2-main`, HEAD final `2c8058d96a4cba6c8130f6d99f193e4168f075bf`) se integró en `main` como squash `d1a0ccd544dacbda7a48448fe2db0c02d40f7abc` el 2026-12-29T20:38:19Z. #141 quedó cerrada sin fusión, sustituida por #155.
- Verificación en `main@d1a0ccd5`: 19 `check-runs`, 18 `success`; Chromium headless de 5 viewports en `success`; SonarCloud en `success`; único `failure` el despliegue/staging por derechos de assets (run `52608970590`).
- El fallo E2E de `lugar-caminata (d)` observado en el HEAD `278900f8` es histórico: no se reproduce en el HEAD final ni en `main`. El bloqueo de Docker/PG18 de `e9b29856` también es histórico.
- Alcance integrado: 5 plantillas de interior, puertas derivadas de la geometría, HUD, tecla E y acciones sobre contratos existentes. No incluye interiores de los 168 municipios ni un mundo nacional.
- Clasificación: **IMPLEMENTED · PARCIAL** en `main`. No reabrir, rebasar ni modificar #155/#141.

## 8. Decisiones vigentes reconciliadas

- Reloj mundial continuo 1:1, persistente; nunca se pausa ni se congela por siesta, sueño, desconexión o mantenimiento. El descanso afecta al personaje.
- Movimiento y estado autoritativos del servidor; la proyección gráfica es independiente.
- CUP ficticio principal; NEM y diamantes restringidos; CADECA NEM→CUP-R unidireccional, nunca NEM→CUP; CUP-R distinta de CUP.
- `username` y correo obligatorios; nombre completo y teléfono privados/minimizados; `username` distinto del ID ficticio in-game.
- Emblema oficial: palma centrada con sol detrás, sin letras ni monograma NC. Variantes y propuestas quedan como conceptos, no como marca oficial.
- VIS-002: pixel art 2D con proyección isométrica 2.5D, tiles rombo 2:1, referencia 32×16. TheoTown solo es benchmark; no se copian recursos. **Dirección aprobada, migración no implementada.**
- Geografía real, APK, IA nativa completa, assets con licencia aprobada y staging operativo **no están listos**; cada uno tiene su PR o bloqueo documentado.

## 9. Zonas no inspeccionadas y limitaciones

1. **Lectura íntegra de los 196 documentos activos del SHA base:** no realizada. Se rastrearon por búsqueda dirigida; los documentos no listados en §4 pueden conservar referencias históricas legítimas o contradicciones menores no detectadas.
2. **`docs/archive/` (199 archivos):** no se reescribe ni se audita línea por línea; es archivo histórico no normativo.
3. **Código de producto:** no se revisó cada módulo; el contraste se limitó a rutas, migraciones, pruebas y manifiestos relevantes para las afirmaciones documentales.
4. **Dispositivo físico:** no hay prueba en teléfono real ni medición de FPS; las afirmaciones de rendimiento siguen siendo locales/CI.
5. **Staging:** no se dispone de credenciales ni despliegue; el único dato es el fallo del gate de derechos.
6. **PR #155:** integrada en `main` como squash `d1a0ccd5`. El fallo E2E de `lugar-caminata (d)` del HEAD `278900f8` es histórico y no se reproduce en el HEAD final; la evidencia vigente es el CI de `main` (18/19 success, Chromium success).
7. **Enlaces externos:** no se validaron URLs de terceros; el verificador cubre enlaces relativos del repositorio.
8. **Brand assets:** no se copió ni sustituyó ningún binario; la marca aprobada no tiene archivo vigente en `main`.

## 10. Criterio de cierre

La entrega se considera coherente cuando:

- el diff de esta rama frente a `main` contiene documentación y herramientas/scripts/CI exclusivamente para validar documentación; el diff frente a `5231271` incluye el código de #155 ya integrado en `main`, no introducido por esta PR;
- los enlaces relativos nuevos resuelven;
- no se declara integrada ninguna PR que siga abierta;
- no se declara implementada ninguna capacidad sin evidencia en `main`;
- el SHA final de `main` se verifica tras la fusión y se actualiza este informe si cambia.
