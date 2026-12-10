# Estado real del repositorio — 2026-12-10

**Repositorio:** `Lean031110/NEMESIS_Cuba` (verificado por API con permisos de administración).
**Rama auditada:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075` (2026-12-10).
**Alcance:** inventario de Git/GitHub, revisión de código y documentación, ejecución local de la batería de comprobaciones y clasificación de las 42 ramas no principales.
**Regla de evidencia:** este documento distingue **VERIFIED** (comando ejecutado y PASS), **IMPLEMENTED** (código presente), **SPECIFIED** (solo documentación) y **BLOCKED** (falta permiso, decisión o dependencia). No se declara VERIFIED por compilar ni por existir un documento.

## 1. Resumen ejecutivo

- `main` es la fuente principal de verdad del backend, la economía, el dominio, los laboratorios y la documentación operativa. Su CI remoto está en verde (5/5 workflows) y la batería local completa termina en 0.
- No se ha confirmado ningún defecto **P0** (pérdida de datos, corrupción económica, secreto expuesto o imposibilidad de operar). Los riesgos principales son de **gobierno y seguridad de GitHub**, **deriva documental** y **colisiones de integración** entre líneas de trabajo activas.
- Existen 42 ramas no principales y 27 PR abiertas. La mayor parte del trabajo histórico ya está integrada por squash en `main`; las ramas que conservan contenido exclusivo son pocas y están identificadas en `BRANCH_INVENTORY.md`.
- La rama de assets protegida es `art/visual-foundation-pack-2026-12-04` (PR #2). Contiene 890 archivos exclusivos, 794 de ellos media, y **no se fusiona** en esta operación.
- El repositorio es **público y permite forks**, mientras que `LICENSE` se declara «repositorio privado». Es una contradicción legal/documental que requiere decisión del titular.

## 2. Configuración real de GitHub

| Comprobación | Resultado | Evidencia |
|---|---|---|
| Repositorio | `Lean031110/NEMESIS_Cuba` | `GET /repos/Lean031110/NEMESIS_Cuba` |
| Visibilidad | `private: false`, `visibility: public` | misma consulta |
| Forking | `allow_forking: true` | misma consulta |
| Rama predeterminada | `main` | misma consulta |
| Permisos del token de auditoría | `admin`, `maintain`, `push`, `triage`, `pull` | misma consulta |
| Protección de `main` | **sin protección** (`404 Branch not protected`) | `GET /branches/main/protection` |
| Secret scanning | **disabled** | `GET /repos/Lean031110/NEMESIS_Cuba` → `security_and_analysis` |
| Push protection | **disabled** | misma consulta |
| Dependabot alerts | **disabled** (`404`) | `GET /vulnerability-alerts` |
| Dependabot security updates | **disabled** (`enabled: false`) | `GET /automated-security-fixes` |
| Actions | `allowed_actions: all`, `sha_pinning_required: false`; workflows de `main` fijados a SHA desde #54 | `GET /actions/permissions` |
| Workflows registrados | 11; solo 6 tienen archivo en `main` | `GET /actions/workflows` |
| Workflows huérfanos | `__bootstrap-apply`, `transport-p2`, `transport-sync-p21`, `transport-sync`, `UI-002 CI` | registrados en Actions, sin archivo en `main` |
| Issues | 54 en total (incluye PR); 10 abiertas | `GET /issues?state=all` |
| PR | 44 en total; 30 abiertas (29 en Draft) | `GET /pulls?state=all` |
| Commits de `main` | 105 | `git rev-list --count HEAD` |

Hallazgos asociados: `AUD-001` (visibilidad/forking), `AUD-002` (protección y pinning), `AUD-003` (workflows de transporte), `AUD-004` (dependencias).

## 3. Estado de `main`

`main` contiene, además del corpus documental, un monorepo TypeScript con:

- `apps/web` y `apps/admin`: shells React/Vite; el mundo jugable usa Phaser 4 en un chunk separado.
- `services/api` y `services/worker`: Fastify y worker durable sobre PostgreSQL.
- `packages/`: `runtime`, `domain`, `economy`, `economy-store`, `policy`, `npc`, `game-store`, `kernel`, `contracts`, `config`, `design-system`.
- `db/migrations/0001`–`0017`: runtime, outbox durable, estado de jugador, identidad, economía, ledger, juego, NPC, misiones, social, políticas, siesta, gate, perfiles sociales, integridad social, chat y avisos administrativos.
- `tools/`: laboratorios PostgreSQL, economía, juego, autenticación, ledger, migraciones, E2E, demo y escaneo de secretos.
- `.github/workflows/`: CI, E2E, economía PG17/18, P1, P2 y laboratorio PG17/18.

El diseño visual tiene una autoridad única en `packages/design-system/` y un verificador obligatorio (`npm run design:check`) introducido el 2026-12-10. Ese verificador **no existe** en ramas cuya base es anterior a esa fecha; al integrarlas hay que reejecutarlo.

## 4. Capacidades verificadas en esta auditoría

| Área | Estado | Evidencia local |
|---|---|---|
| Build, tipos, lint, formato y diseño | VERIFIED | `npm ci`, `design:check`, `test:design-system` (4/4), `format:check`, `lint`, `typecheck`, `build` → 0 |
| Pruebas de workspace | VERIFIED | `npm test` → 305/305 en 13 grupos |
| Escaneo de secretos | VERIFIED | `scan-secrets.mjs` → 0 hallazgos en 484 archivos |
| Dependencias de producción | VERIFIED | `npm audit --omit=dev --audit-level=high` → 0 vulnerabilidades |
| P1: API, migraciones y worker | VERIFIED | `test:pg-p1` → 19/19 |
| P2: movimiento autoritativo | VERIFIED | `test:pg-p2` → 18/18 |
| Identidad y sesiones | VERIFIED | `test:auth` → 16/16 |
| Ledger e integridad contable | VERIFIED | `test:ledger` → 17/17 |
| Núcleo económico | VERIFIED | `test:economy-core` → 46/46 (PostgreSQL 17.12) |
| Juego, NPC, misiones, social y chat | VERIFIED | `test:game` → 59/59 |
| Migraciones | VERIFIED | `test:migrations` → 0016 → 0017, datos preservados, checksum reutilizado |
| E2E de navegador | VERIFIED | `test:e2e` → OK en 3 viewports (375×667, 768×1024, 1280×720) |
| Demo vertical con reinicio | VERIFIED | `demo` → 17 migraciones, compra, diario cuadrado, evento persistido y saldo tras reiniciar el pool |
| CI remoto de `main` | VERIFIED | 5 workflows success en `71e9eae`: CI, P1, P2, Economía y PG17/18 |

Detalle de comandos, resultados y límites en `TEST_EVIDENCE_2026-12-10.md`.

## 5. Lo que no está verificado

- **Producción real:** no hay hosting duradero del backend ni despliegue de producción. Neon y Cloudflare se describen en documentación, pero esta auditoría no se conectó a ellos.
- **Carga, soak y concurrencia a escala:** los laboratorios cubren concurrencia funcional, no capacidad de servidor.
- **Accesibilidad y dispositivos modestos:** no se ejecutó una auditoría formal WCAG ni pruebas en hardware real.
- **Assets visuales:** la revisión individual de los 844 recursos del catálogo es la Fase V y no se ha iniciado.
- **Ramas activas:** el CI verde de una rama no se hereda tras un rebase; #39, #40–#43 y #44 deben reejecutar la batería sobre su base final. #37 ya tiene formato corregido y CI 12/12 sobre `e2b5ee8`, pero sigue pendiente de fusión.
- **Docker local:** la imagen y Compose se validaron en CI (`Imagen de contenedor y Compose: success`), no en esta sesión local.

## 6. Hallazgos prioritarios

El registro completo está en `FINDINGS_REGISTER.md`. Resumen:

- **P1:** visibilidad pública/forking y contradicción con `LICENSE` (`AUD-001`); `main` sin protección, aunque las Actions ya están fijadas a SHA en #54 (`AUD-002`); workflows de transporte con `contents: write` (`AUD-003`); colisiones de numeración de migraciones entre líneas activas (`AUD-008`); CSS de notificaciones de #39 fuera del sistema de diseño (`AUD-010`).
- **P2:** deriva documental (`AUD-007`, `AUD-014`, `AUD-017`, resueltos o mitigados en M2); cadena #39 sin CI fresco (`AUD-011`); kernel de entregas con migración colisionada (`AUD-012`); ramas y PR redundantes (`AUD-013`); E2E no se ejecuta en pushes a `main` (`AUD-016`); dependencias de desarrollo con 2 críticas y 5 moderadas, con Dependabot configurado pero alertas y `dependency-review` pendientes (`AUD-004`); pruebas de `tools/world-content` fuera del CI (`AUD-022`); secret scanning, push protection y Dependabot alerts desactivados (`AUD-023`). El formato de #37 (`AUD-009`) quedó resuelto en `e2b5ee8`.
- **P3:** artefacto E2E que puede enmascarar fallos (`AUD-005`); bundle web de 1,63 MB sin code splitting (`AUD-015`); informes CSV grandes versionados (`AUD-018`); `SECURITY.md` y plantilla de PR añadidos en #54, con `CODEOWNERS` pendiente (`AUD-019`).

## 7. Decisión de arquitectura vigente

- `main` sigue siendo la única fuente de verdad para código y documentación operativa.
- La rama de assets permanece separada hasta completar la auditoría visual y de licencias (Fase V).
- No se fusiona ninguna implementación incompleta para «vaciar» el backlog.
- Las ramas integradas por squash no se re-fusionan; se cierran tras autorización y evidencia.
- Las migraciones nunca se renumeran una vez publicadas; las ramas activas deben reservar bloques nuevos antes de integrarse.

## 8. Siguiente paso

Se ejecutaron `M1 — Registro central de auditoría y evidencia` (PR #52), `M2 — Verdad documental de main` (PR #53, stacked), `M3 — Integrar #37` (PR #37, `e2b5ee8`) y `M4a — Línea base de seguridad` (PR #54, `fc1bbf6`). M1 dejó el estado, inventario, hallazgos, plan y evidencia; M2 alineó README, índice, estado vigente, checklist 42 y matriz de pruebas con `main` @ `71e9eae`, y etiquetó los informes históricos como CONTEXTO; M3 formateó los 67 archivos del registro de contenido mundial, mantuvo la regeneración byte-idéntica, actualizó README/CHANGELOG y dejó el PR #37 (`e2b5ee8`) con CI 12/12 y merge limpio; M4a añadió `SECURITY.md`, plantilla de PR, Dependabot y pinning de Actions, sin tocar la configuración de GitHub. Las misiones siguientes y sus dependencias están en `MASTER_PLAN.md`.
