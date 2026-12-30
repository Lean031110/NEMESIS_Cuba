# 52 — Matriz de trazabilidad de requisitos (RTM)
> **Reconciliación 2026-12-29:** REQ-E-007 y REQ-E-008 pasan a VERIFIED en `main@d1a0ccd5` por la integración de `0032_continuous_world_clock.sql` y las pruebas de reloj/vida de los módulos indicados. No reutilizar los estados `IN_PROGRESS (rama v0.1; no en main)` de snapshots previos.


**Estado:** VIGENTE y canónica para el inventario de requisitos.
**Regla de gobierno:** ninguna historia se implementa sin un ID de requisito existente aquí (o añadido aquí primero). Cada fila se actualiza al cambiar su implementación o su prueba.
**Fuentes:** prompt maestro/49, docs 42, 44, 45, 47, 48 y DECISION_LOG. Ante contradicción: precedencia del docs/README §4.

## 1. Convenciones

- **IDs estables:** `REQ-<DOMINIO>-<NNN>`. Dominios: `A` fundación, `B` núcleo servidor/datos, `C` ledger, `D` scheduler, `E` tiempo real, `SEC` transversal, `UI` interfaz, `SYS` sistemas post-fundación.
- **IDs de prueba:** `T-<DOMINIO>-<NNN>` o ruta del archivo de prueba existente. Una prueba trazable puede ser unitaria, contract, integración, property/fuzz, E2E, seguridad, carga o inspección con evidencia.
- **Estados** (doc 42): NOT_STARTED / SPECIFIED / IN_PROGRESS / VERIFIED / BLOCKED / DEFERRED.
- Columnas: requisito → módulo (dueño, doc 48 §5) → API/comando/evento → permiso → parámetro (doc 44) → prueba.
- Los requisitos SYS posteriores se registran con fuente canónica; sus APIs/parámetros se concretan al diseñar cada módulo con la ficha del doc 45.

## 2. Fase A — Fundación de repositorio y CI

| ID | Requisito | Módulo / dueño | API / evento | Permiso | Parámetro | Prueba | Estado |
|---|---|---|---|---|---|---|---|
| REQ-A-001 | Monorepo separado: apps/web, apps/admin, services/api, services/worker, packages/domain, packages/contracts, packages/config, db/migrations, tests, docs, assets | tooling (repo) | — | — | — | `npm run build` por workspace en CI | IN_PROGRESS |
| REQ-A-002 | TypeScript estricto en todos los workspaces (strict + noUncheckedIndexedAccess + verbatimModuleSyntax) | tooling | — | — | — | `npm run typecheck` (tsc por workspace) | IN_PROGRESS |
| REQ-A-003 | Lint y formato uniformes (ESLint 9 flat + Prettier) | tooling | — | — | — | `npm run lint`, `npm run format:check` | IN_PROGRESS |
| REQ-A-004 | Validación de entorno en el arranque de servicios; fallo con mensaje exacto, nunca valores por defecto silenciosos de secretos | services/api + packages/config | — | — | — | `services/api/src/env.test.ts`, `packages/config/src/env.test.ts` | IN_PROGRESS |
| REQ-A-005 | CI en cada PR: formato, lint, typecheck, unit, contract (cuando existan contratos), migration/integration (cuando exista DB) y build | .github/workflows/ci.yml | — | — | — | ejecución verde del workflow en el PR | IN_PROGRESS |
| REQ-A-006 | Docker Compose local reproducible con PostgreSQL y datos sintéticos; reset documentado | infra local | — | — | — | ejecución local documentada (pendiente de máquina con Docker) | NOT_STARTED |
| REQ-A-007 | README de instalación, guía de contribución, licencia/avisos con derechos reservados y threat model inicial | docs/operations + raíz | — | — | — | revisión en PR (archivos presentes y coherentes) | IN_PROGRESS |
| REQ-A-008 | Base de pruebas por workspace (Vitest) con al menos una prueba real por paquete | todos los workspaces | — | — | — | `npm run test` (31 pruebas, 7 archivos) | IN_PROGRESS |
| REQ-A-009 | Secretos fuera del repo; .env ignorado; .env.example sin secretos reales | tooling | — | — | — | inspección de .gitignore/.env.example en CI (revisión) | IN_PROGRESS |
| REQ-A-010 | Lockfile comprometido para reproducibilidad completa de instalación | tooling | — | — | — | `npm ci` en CI | BLOCKED (ver NC-078) |
| REQ-A-011 | Dominio puro sin dependencias de red/motor, probado sin navegador | packages/domain | — | — | — | `packages/domain` (money, havanaClock) | IN_PROGRESS |
| REQ-A-012 | Contratos versionados de eventos (envelope del doc 45 §5) con guardia tipada | packages/contracts | envelope `EventEnvelope` | — | — | `packages/contracts/src/eventEnvelope.test.ts` | IN_PROGRESS |
| REQ-A-013 | API HTTP mínima con endpoint de salud y arranque validado (semilla de la API versionada) | services/api | `GET /health` | público (sin datos) | — | `services/api/src/app.test.ts` | IN_PROGRESS |
| REQ-A-014 | Auditoría del prototipo con matriz KEEP/REFACTOR/REWRITE/DISCARD antes de reutilizar nada | docs 51 | — | — | — | documento 51 entregado | IN_PROGRESS |
| REQ-A-015 | Migración documental verificada: corpus 01–50 presente, enlaces resueltos, READMEs de subcarpeta restaurados | docs | — | — | — | comparación de árbol origen↔destino registrada en MIGRATION.md | IN_PROGRESS |

## 3. Fase B — Núcleo de servidor y datos

| ID | Requisito | Módulo / dueño | API / evento | Permiso | Parámetro | Prueba | Estado |
|---|---|---|---|---|---|---|---|
| REQ-B-001 | Modelo de dominio con ownership por módulo; sin tablas compartidas entre dueños | módulos 1–23 (doc 48 §5) | — | — | — | integración: escritura solo desde el dueño | SPECIFIED |
| REQ-B-002 | Migraciones SQL versionadas reversibles; expand/contract para cambios incompatibles | db/migrations | — | — | — | migración desde vacío y desde versión anterior | SPECIFIED |
| REQ-B-003 | Identidad: registro, credenciales con hashing moderno, sesiones y recuperación segura | módulo 1 (Identidad) | `POST /api/v1/auth/*` | público autenticado | — | unit + integración + E2E; fuzz de input | SPECIFIED |
| REQ-B-004 | RBAC con MFA obligatorio para administración y separación de privilegios | módulos 1 y 22 | comandos admin | `role:admin` + MFA + reauth | — | permisos cruzados negativos, MFA obligatorio | SPECIFIED |
| REQ-B-005 | Autorización deny-by-default por operación y objeto en HTTP y WebSocket | todos los módulos | — | por objeto | — | IDOR, permisos cruzados, rate abuse | SPECIFIED |
| REQ-B-006 | Logs estructurados saneados, correlation IDs, métricas y trazas | módulo 22 / infra | — | — | — | unit + revisión de saneamiento (sin PII/secretos) | SPECIFIED |
| REQ-B-007 | Rate limits por identidad, sesión, endpoint y riesgo | módulo 1 / 22 | — | — | — | abuso automatizado, ráfagas | SPECIFIED |
| REQ-B-008 | Telemetría cliente opcional con consentimiento; incidentes agrupados; crash no banea | módulo 22 | evento `client.incident.reported` | usuario autenticado | — | unit + revisión de política | SPECIFIED |

## 4. Fase C — Dinero y transacciones

| ID | Requisito | Módulo / dueño | API / evento | Permiso | Parámetro | Prueba | Estado |
|---|---|---|---|---|---|---|---|
| REQ-C-001 | Ledger append-only de doble partida separado para CUP, NEM y CUP-R | módulo 6 (Ledger) | comando `ledger.post`; evento `ledger.transaction.posted` | interno de módulos | — | integración PostgreSQL: invariantes por asiento | SPECIFIED |
| REQ-C-002 | Idempotencia exacta: misma key + mismo payload → recibo original; misma key + payload distinto → rechazo tipado | módulo 6 | `idempotency_key` en comando | — | — | replay, doble clic, carreras concurrentes | SPECIFIED |
| REQ-C-003 | Restricciones: enteros seguros, moneda única por asiento, cuentas válidas, transaction ID único, saldo no negativo donde corresponda | módulo 6 | — | — | — | property/fuzz + límites | SPECIFIED |
| REQ-C-004 | Prohibida la edición de saldo: toda corrección es asiento compensatorio con motivo y actor autorizado | módulo 6 | comando `ledger.correct` | admin + doble control | — | negativo: no existe API de edición; auditoría de corrección | SPECIFIED |
| REQ-C-005 | Tesorería, BCN y Némesis Bank son instituciones con cuentas separadas | módulos 6–9 | — | — | — | integración: separación de libros | SPECIFIED |
| REQ-C-006 | Pruebas de carreras, replay, caída a mitad de transacción, rollback y reconciliación | módulo 6 | — | — | — | integración dedicada | SPECIFIED |
| REQ-C-007 | Sin pagos reales ni NEM activo; la compra manual de NEM queda en solicitud pendiente | módulo 23 | `POST /api/v1/monetization/nem-request` | usuario autenticado | PAYMENT-001 (DISABLED) | negativo: rechazo de activación | SPECIFIED |
| REQ-C-008 | Cada fuente de CUP declara emisor, presupuesto, tope y prueba anti-inflación | módulos 6/9 | — | — | ECON-003, ECON-004, ECON-005 (PENDING) | simulación macro antes de activar | SPECIFIED |
| REQ-C-009 | Saldo nunca calculado ni confirmado por el cliente | módulo 6 + API | — | — | — | E2E con cliente manipulado | SPECIFIED |

## 5. Fase D — Scheduler y persistencia del mundo

| ID | Requisito | Módulo / dueño | API / evento | Permiso | Parámetro | Prueba | Estado |
|---|---|---|---|---|---|---|---|
| REQ-D-001 | Jobs durables con lock/claim (SKIP LOCKED), idempotencia, retries/backoff, dead-letter, expiración y recuperación tras reinicio | módulo 5 (Tiempo/scheduler) | comando interno `job.claim` | interno | — | caída y reinicio de worker, duplicación, retraso | SPECIFIED |
| REQ-D-002 | Outbox transaccional e inbox/receipts con consumidores idempotentes | módulos 5/6 | eventos via outbox | interno | — | entrega duplicada, reordenación, replay | SPECIFIED |
| REQ-D-003 | UTC interno y presentación America/Havana; period IDs explícitos por día/semana | módulo 5 | — | — | TIME-001 (LOCKED) | cambio de día/horario, period IDs | IN_PROGRESS (port en packages/domain) |
| REQ-D-004 | El mundo avanza sin cliente conectado: viajes, turnos, remesas, bodega, misiones y eventos simulados | módulos 5/16/31 | eventos `world.*` | interno | REM-001/002 (LOCKED frecuencia), RATION-001 | simulación offline + reloj manipulado en cliente | SPECIFIED |
| REQ-D-005 | Remesa cada 3 horas con ventana de 30 min sin acumulación; importe PENDING | módulo 5 | evento `remittance.issued` | jugador receptor | REM-003/004 (PENDING) | no activar crédito hasta simulación | SPECIFIED |
| REQ-D-006 | El reloj del cliente jamás decide tiempos del servidor | módulo 5 | — | — | — | fuzz de reloj manipulado | SPECIFIED |

## 6. Fase E — Simulación y networking

| ID | Requisito | Módulo / dueño | API / evento | Permiso | Parámetro | Prueba | Estado |
|---|---|---|---|---|---|---|---|
| REQ-E-001 | API HTTP versionada (`/api/v1`) con contratos por comando y query | todos | HTTP | autenticado | — | contract tests | SPECIFIED |
| REQ-E-002 | WebSocket autenticado con heartbeats, reconexión y cursor de eventos | módulo 5/22 | WS | autenticado | — | reconexión, cursor, duplicados | SPECIFIED |
| REQ-E-003 | Snapshot/delta y resync tras desconexión con conflicto tipado | todos | eventos `sync.*` | por jugador | — | resync, conflicto, versión de agregado | SPECIFIED |
| REQ-E-004 | Cliente envía solo intenciones; servidor valida identidad, permiso, propiedad, ubicación, estado y límites | todos | comandos | — | — | cliente manipulado, teleport, abuso | SPECIFIED |
| REQ-E-005 | Fallback HTTP degradado cuando WS cae; sin confirmación de economía offline | apps/web | — | — | — | pérdida de WS simulada | SPECIFIED |
| REQ-E-006 | Stress test multisesión con desconexiones simultáneas | infra | — | — | SERVER-001 (PENDING) | carga/soak | SPECIFIED |
| REQ-E-007 | Reloj mundial continuo 1:1 sin pausa; cuenta el tiempo de desconexión, reinicio, mantenimiento y siesta | packages/game-store | `GET /worlds/:id/world-clock` | — | REST-001 (LOCKED, siesta 30 s) | `tools/game-core/run.mjs`, `packages/game-store/tests/clock.test.ts`, `db/migrations/0032_continuous_world_clock.sql`; CI main Node22 + PG17/PG18 | VERIFIED (main@d1a0ccd5) |
| REQ-E-008 | Siesta como actividad de 30 s reales: no congela necesidades ni reloj y la recuperación se aplica una sola vez | packages/domain + packages/game-store | `POST /worlds/:id/players/me/rest`, `GET .../life` | jugador | REST-001, REST-003 | `packages/domain/src/life.test.ts`, `packages/game-store/tests/life.test.ts`, `tools/game-core/run.mjs`; migración 0032 y CI main | VERIFIED (main@d1a0ccd5) |

## 7. Requisitos transversales de seguridad (SEC)

| ID | Requisito | Fuente | Prueba | Estado |
|---|---|---|---|---|
| REQ-SEC-001 | Deny-by-default y autorización por objeto/operación en cada endpoint HTTP/WS | doc 48 §9 | IDOR + permisos cruzados | SPECIFIED |
| REQ-SEC-002 | Protección CSRF/XSS/SQLi/SSRF/replay y validación de input en cada superficie | doc 48 §9 | suite de seguridad por endpoint | SPECIFIED |
| REQ-SEC-003 | Sin secretos en repo/frontend (nunca `VITE_*` para secretos); entornos separados | doc 48 §2.5 | revisión + inspección de bundle | IN_PROGRESS |
| REQ-SEC-004 | Sanciones: revisión humana, apelación y evidencia; nunca baneo automático por crash | doc 48 §9 | flujo de moderación | SPECIFIED |
| REQ-SEC-005 | Backups cifrados y restore drills con RPO/RTO medidos antes de producción | doc 48 §9 | drill documentado | SPECIFIED |
| REQ-SEC-006 | LLM sin autoridad sobre saldos, precios, impuestos, sanciones, propiedad, elecciones ni política | prompt 49 §3 | revisión de arquitectura + tests de límites de módulos | SPECIFIED |
| REQ-SEC-007 | Moderación con reporte, bloqueo, filtros, rate limits, apelación y preservación de evidencia mínima | doc 48 §9 / módulo 22 | flujo completo | SPECIFIED |

## 8. Requisitos de interfaz (UI) — resumen ejecutivo

Fuente canónica única: **documento 47**. Los criterios de aceptación completos están en 47 §17; se listan aquí como filas de trazabilidad y se prueba cada una al implementar la superficie correspondiente.

| ID | Requisito | Superficie | Prueba | Estado |
|---|---|---|---|---|
| REQ-UI-001 | Portal público sin motor cargado, con estado honesto del producto y sin promesas de sistemas inexistentes | portal | visual + E2E + contenido | SPECIFIED |
| REQ-UI-002 | Carga con estados reales (BOOT…FATAL), sin spinner infinito ni porcentajes inventados | entrada | estados de doc 39 | SPECIFIED |
| REQ-UI-003 | HUD del mundo con prioridades de información (estado crítico → secundario) y medidores con número+etiqueta | mundo | visual regression móvil/PC | SPECIFIED |
| REQ-UI-004 | Teléfono como centro de servicios con plantilla única por app (propósito, estados, acciones, requisitos, frescura) | teléfono | por app + responsive 360×800 | SPECIFIED |
| REQ-UI-005 | Accesibilidad: teclado, foco visible, AA, escala 200%, alternativas al color, reduced-motion, superficie DOM alternativa al canvas | todas | revisión manual + automatizada | SPECIFIED |
| REQ-UI-006 | Confirmaciones con coste/requisitos/consecuencias antes de ejecutar; recibo verificable después | diálogos | E2E de acciones | SPECIFIED |

## 9. Sistemas posteriores a la fundación (SYS)

Orden obligatorio del doc 48 §11 (pasos 7–19). Cada sistema abre su ficha 45 y sus filas de detalle aquí al iniciarse; hoy se registran como SPECIFIED con su fuente canónica.

| ID | Sistema | Módulo (doc 48 §5) | Fuente canónica | Gate notable |
|---|---|---|---|---|
| REQ-SYS-001 | Shell React/Phaser con carga diferida del motor y un distrito compacto | 3/4 | docs 47, 48, 26 | benchmark móvil (F0-022) |
| REQ-SYS-002 | Fachadas compartidas, unidades privadas instanciadas y colisiones server-side | 12 | doc 30 | NC-039 |
| REQ-SYS-003 | NPC cercanos con rutinas deterministas; simulación agregada por eventos | 17 | docs 26, 32 | presupuesto de coste |
| REQ-SYS-004 | Necesidades, descanso, empleo, nómina, banco básico, inventario y tienda NPC | 10/11/7 | docs 02, 14, 07 | ECON-003 PENDING |
| REQ-SYS-005 | Vivienda, electricidad, consumo, apagones, solar/baterías | 13/11 | doc 30 | ECON-005 PENDING |
| REQ-SYS-006 | Negocios, producción, Revolico con escrow y Mercado Estatal | 14/15 | docs 31, 25 | NC-040 |
| REQ-SYS-007 | Transporte, bodega semanal y remesas 3 h/30 min | 4/5 | docs 16, 31 | REM-003 PENDING |
| REQ-SYS-008 | Misiones, eventos, social, feed, grupos, dominó | 16/18/19 | docs 29, 36 | EVENT-001 PENDING |
| REQ-SYS-009 | Encuestas, elecciones ficticias, ranking provincial, ahorro y préstamos | 20/7 | docs 29, 36, 37 | ELECTION-001/BANK-002 PENDING |
| REQ-SYS-010 | Dashboard de soporte y operación completa | 22 | doc 33 | RBAC/MFA (Fase B) |
| REQ-SYS-011 | Radio y monetización real (NEM, donaciones, publicidad) | 23/21 | docs 38, 41 | PAYMENT-001/AUDIO-001 DISABLED |

## 9.1 P1.1 y P2 (2026-12-06)

| ID | Requisito | Módulo | Prueba / evidencia | Estado |
|---|---|---|---|---|
| REQ-SYS-001 | Shell React/Phaser 4 con HUD y zona de prueba | apps/web | build + 8 pruebas del controlador; sin revisión visual | IMPLEMENTED (cliente verificado solo por build) |
| REQ-SYS-002 | Colisiones y posición server-side con aislamiento por mundo | API + PostgreSQL | `tools/p2-movement/run.mjs` 15/15 en PG17 y PG18 | VERIFIED (laboratorio) |
| REQ-SYS-007 | Movimiento como intención; el cliente nunca fija posición/velocidad/tiempo | API | pruebas de identidad, manipulación, límites, idempotencia y concurrencia | VERIFIED (laboratorio) |
| REQ-A-010 | Migraciones transaccionales y verificables | runtime | 18/18 PG17 y PG18; fallo a mitad y checksum | VERIFIED (laboratorio) |

La autenticación real del jugador sigue **BLOCKED**: sin proveedor, `/movement` responde 401.

## 9.2 Territorio nacional y frontend territorial (2026-12-09)

| ID | Requisito | Módulo | Prueba / evidencia | Estado |
|---|---|---|---|---|
| REQ-TERR-001 | Catálogo territorial con 15 provincias, 1 municipio especial, 167 municipios y 168 contando el especial, con ids y códigos únicos | `tools/world-content` | `npm --prefix tools/world-content run verify` 173/173 | VERIFIED |
| REQ-TERR-002 | Paquete de cliente validado en la construcción, versionado y sin APIs de Node | `tools/world-content/src/territory-export.mjs`, `apps/web/src/territory/` | `territory-export.test.mjs` + `npm run territory:check` | VERIFIED |
| REQ-TERR-003 | Explorador país → provincia o municipio especial → municipio con fichas y navegación de regreso | `apps/web/src/territory/TerritoryExplorer.tsx` | `catalog.test.ts` + `TerritoryExplorer.test.tsx` (22 pruebas) + pasos `territorio-*` del E2E | VERIFIED (interfaz y navegador; escena piloto no verificada) |
| REQ-TERR-004 | Estados de disponibilidad separados; estar registrado no implica ser jugable | `catalog.ts` | pruebas de disponibilidad y fichas | VERIFIED |
| REQ-TERR-005 | Plantillas de escena configurables y prefabs compartidos por arquetipo (VIS-001) | `apps/web/src/game/territory/` | `sceneModel.test.ts` (21 pruebas, banco Camagüey/La Habana) | IMPLEMENTED Y PROBADO (VIS-001 parcial: vivienda pendiente) |
| REQ-TERR-006 | Escena piloto vinculada al catálogo, declarada sintética y no verificada | `pilotScene.ts`, `sceneLinks.ts` | prueba de enlace territorio→escena | IMPLEMENTED (sin E2E de navegación) |
| REQ-TERR-007 | Selector de territorio de origen con validación y recuperación ante error | `OriginTerritorySelector.tsx` | `OriginTerritorySelector.test.tsx` (5 pruebas) + `TerritoryExplorer.test.tsx` | IMPLEMENTED Y PROBADO |
| REQ-TERR-008 | Persistir el territorio de origen en el servidor con campo tipado, migración aditiva y CSRF | `db/migrations/0023_character_origin_territory.sql`, `services/api/src/auth.ts`, `packages/domain/src/origin-territory.ts` | `auth.test.ts` (11 pruebas) + `catalog.test.ts` (paridad de ids) + paso E2E `selector-origen` | IMPLEMENTED Y PROBADO (E2E en CI) |
| REQ-TERR-009 | Geometría administrativa real para el mapa nacional | contenido + licencias | — | BLOCKED: sin fuente con licencia compatible |
| REQ-TERR-010 | Escenas por municipio más allá del piloto | contenido | — | DEFERRED: requiere geometría y lotes de contenido |
| REQ-TERR-011 | Integridad del origen: lista cerrada, FK y rechazo en PostgreSQL de municipios subordinados, ids inventados y valores malformados | `db/migrations/0024_origin_territory_reference.sql`, `packages/domain/src/origin-territory.ts` | `tools/migrations/run.mjs` (paridad de 16 ids + rechazos + NULL preservado) | VERIFIED (laboratorio PG; CI) |
| REQ-TERR-012 | Inmutabilidad del origen: idempotencia, `409 origin_already_set`, sin mover al personaje y sin sobrescritura concurrente | `services/api/src/auth.ts` | `tools/auth-lab/run.mjs` (dos solicitudes simultáneas) + `authApi.ts` | VERIFIED (laboratorio PG; CI) |
| REQ-TERR-013 | Onboarding territorial obligatorio tras verificar la cuenta y antes del mundo, con reintento y conservación de la selección | `apps/web/src/territory/OriginOnboarding.tsx`, `App.tsx` | `OriginTerritorySelector.test.tsx` + paso E2E `login`/`onboarding-personaje-antiguo` | VERIFIED (interfaz y E2E en CI) |
| REQ-TERR-014 | Parsing `unknown` y huellas visuales compartidas (edificio, parque, decoración, muelle, marcador y etiqueta) | `packages/domain/src/scene.ts`, `drawTerritoryScene.ts` | `sceneModel.test.ts` (huellas y parsing) | VERIFIED |
| REQ-TERR-015 | Escenas desde el registro de contenido con exportación, hash y detección de deriva; piloto por `visualId` | `tools/world-content/src/scene-export.mjs`, `playableScenes.ts` | `scene-content.test.mjs` (7) + `npm run scenes:check` en CI | VERIFIED |
| REQ-TERR-016 | Registro de activos con procedencia, licencia y estado; placeholders separados del arte final | `tools/world-content/src/assets.mjs` + `content/assets/registry.json` | `scene-content.test.mjs` | IMPLEMENTED (solo placeholders `draft`) |
| REQ-TERR-017 | Cinco categorías visuales de vivienda con perfil, huella y reglas de colocación | `packages/domain/src/housing-visual.ts` | pruebas de contrato visual | IN_PROGRESS: falta arte aprobado y prefab final |
| REQ-TERR-018 | Cobertura nacional, rendimiento y regresión visual en tres resoluciones | `coverage-report.mjs`, E2E | informe 89 + capturas + medición de paquetes | IN_PROGRESS: sin umbral de rendimiento aprobado |

## 10. Gobernanza de esta matriz

1. Toda PR declara los REQ IDs cubiertos y el estado resultante.
2. Un REQ pasa a VERIFIED solo con pruebas reproducibles PASS y evidencia enlazada (doc 42).
3. Nuevos requisitos se añaden con ID nuevo; los IDs no se renumeran ni se reutilizan.
4. Cobertura objetivo (NC-073): ≥85% sentencias general, ≥95% en economía, identidad/permisos, scheduler y propiedad.
5. La fundación no se declara completa hasta que las Fases A–E estén implementadas, integradas, documentadas y verificadas en CI (prompt 49 §5).

## 9b. Cuarta pasada territorial (2026-12-10)

| REQ | Requisito | Implementación | Prueba | Estado |
| --- | --- | --- | --- | --- |
| REQ-TERR-019 | Conflicto de onboarding detectado por código, con consulta del origen guardado y continuación solo con ese valor | `OriginOnboarding.tsx`, `originApi.ts` | `OriginOnboarding.test.tsx` (3) + E2E `origen-conflicto-dos-contextos` | IMPLEMENTED; E2E pendiente de CI |
| REQ-TERR-020 | Contratos separados de origen (16) y contenido (183 administrativos) | `territory-content.ts`, `territory-catalog.generated.ts`, `scene.ts` | `scene-content.test.mjs` (municipio válido, origen no) | VERIFIED |
| REQ-TERR-021 | Verificación de integridad del sobre: formato, versión, ids únicos y SHA-256 | `scene-bundle.ts`, `playableScenes.ts` | `scene-content.test.mjs` (hash manipulado) | VERIFIED |
| REQ-TERR-022 | Resolución tipada de prefab, huella y plantilla para las cinco categorías VIS-001 | `housing-visual.ts`, `prefabs.ts`, registro | `validateHousingVisualProfiles` + `scene-content.test.mjs` | IMPLEMENTED; arte `draft` |
| REQ-TERR-023 | Publicación bloqueada por prefab/asset/líquido/estado | `scene-export.mjs`, `assets.mjs` | `scene-content.test.mjs` (prefab ausente, registry inválido) | VERIFIED |
| REQ-TERR-024 | Cobertura evolutiva derivada y reproducible | `coverage-report.mjs` | `scene-content.test.mjs` + `coverage:report --as-of` | VERIFIED |
| REQ-TERR-025 | Fuente territorial única y paridad con #44 | `territory-export.mjs`, `territory-ids-gen.mjs`, `territory-parity/check.mjs` | paridad 184 = 184, hash coincide | VERIFIED (cuando #44 está presente) |

## 9c. Consolidación de staging (2026-12-17)

| REQ | Requisito | Implementación | Prueba | Estado |
| --- | --- | --- | --- | --- |
| REQ-MIG-001 | Reconciliar el historial legado 0018_public_portal/0019_admin_presence_editorial sin editar migraciones ni checksums | `packages/runtime/src/migrations.ts` (`reconcileLegacyPortalHistory`, `LEGACY_PORTAL_RECONCILIATION`), `migrate-cli.ts` | `tools/migrations/run.mjs` escenario `legacyPortalScenario` con fixtures exactos (PG17 PASS) | IMPLEMENTED Y PROBADO EN PG17; PG18 en CI; no aplicado a staging |
| REQ-MIG-002 | Archivar las filas legadas completas y reparar `character_origin.province_id` antes de aplicar 0025 | `schema_migration_legacy`, migración de origen y retirada de columna en transacción única | `tools/migrations/run.mjs`: datos preservados, 167 municipios, trigger y columna `resolution` | IMPLEMENTED Y PROBADO EN PG17 |
| REQ-OPS-001 | Deploy de staging alineado con `main` y checks de migración 0027–0030 | `render.yaml` rama `main`; `pg-lab.yml` y `deploy-cloudflare.yml` con `Actualización 0001 → 0030` | revisión de diff; sin despliegue real por bloqueo de credenciales/copia | IMPLEMENTED; despliegue bloqueado |
| REQ-UX-001 | Acceso móvil: formulario antes que descripción y título sin guiones | `AuthLayout.tsx`, `layouts.css` (rescatado de #99) | `npm test` PASS; E2E no ejecutado (Chromium no instalable aquí) | IMPLEMENTED; E2E pendiente en CI |
| REQ-UX-002 | Foco/scroll de Misiones y contraste de Avisos | rescate de `4e4e896` (#102) | `npm test` PASS; E2E pendiente en CI | IMPLEMENTED; E2E pendiente en CI |
