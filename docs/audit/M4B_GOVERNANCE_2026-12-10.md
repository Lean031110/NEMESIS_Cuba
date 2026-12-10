# M4b — Licencia, visibilidad y gobierno de GitHub

**Fecha:** 2026-12-10 (America/Havana).
**Estado:** implementada; configuración aplicada y verificada. PRs #53, #54 y #55 en Draft, pendientes de autorización de fusión.
**Decisiones:** `docs/DECISION_LOG.md` → `LEG-001` a `LEG-005`.

## 1. Decisiones aplicadas

| Decisión | Implementación | Evidencia |
|---|---|---|
| Repositorio público | Sin cambio de visibilidad; forking sigue habilitado | `GET /repos/Lean031110/NEMESIS_Cuba` → `visibility: public`, `allow_forking: true` |
| PolyForm Strict 1.0.0 | `LICENSE` contiene el texto oficial; `NOTICE.md` identifica titular, software y alcance | `LICENSE`, `NOTICE.md` |
| Derechos creativos reservados | Marca, personajes, narrativa, ilustraciones, música y recursos audiovisuales reservados por separado | `NOTICE.md` |
| Documentación sin contradicciones | README, CURRENT_STATUS, MIGRATION, BRAND, MASTER_PROMPT, docs/03 y PRODUCT_VISION alineados | PR #53 |
| Protección de `main` | PR obligatorio, 12 checks, 0 aprobaciones, conversaciones resueltas, `enforce_admins`, sin force-push ni borrado | `GET /branches/main/protection` |
| Sin aprobación humana todavía | `required_approving_review_count: 0`; `require_code_owner_reviews: false` | misma consulta |
| Secret scanning y push protection | Ambos `enabled`; escáner propio conservado | `GET /repos/...` → `security_and_analysis` |
| Dependabot alerts y security updates | Alerts `204`; security updates `enabled: true`; actualizaciones semanales en `.github/dependabot.yml` | `GET /vulnerability-alerts`, `GET /automated-security-fixes` |
| Vulnerabilidades de desarrollo | Vitest y coverage 5.1.2; `npm audit` 0 en raíz y laboratorios | PR #55 |
| Dependency Review | Workflow añadido con `fail-on-severity: high`; **no obligatorio todavía** | `.github/workflows/dependency-review.yml` |
| CODEOWNERS | Todas las rutas, incluido el propio archivo, a `@Lean031110` | `.github/CODEOWNERS` |
| E2E | PR, nocturno 03:00 UTC, `workflow_dispatch` y `workflow_call`; sin push a `main` | `.github/workflows/e2e-browser.yml` |
| CI en `main` | `ci.yml` conserva `push: branches: [main]` | `.github/workflows/ci.yml` |
| GitHub Free | Sin servicios de pago; limitaciones documentadas abajo | este documento |

## 2. Evidencia de configuración

```text
GET /repos/Lean031110/NEMESIS_Cuba/branches/main/protection  -> 200
  required_status_checks.strict                            -> false
  required_status_checks.contexts                          -> 12
  required_pull_request_reviews.required_approving_review_count -> 0
  required_pull_request_reviews.require_code_owner_reviews -> false
  enforce_admins.enabled                                   -> true
  allow_force_pushes.enabled                               -> false
  allow_deletions.enabled                                  -> false
  required_conversation_resolution.enabled                 -> true

GET /repos/Lean031110/NEMESIS_Cuba
  visibility                                               -> public
  allow_forking                                            -> true
  secret_scanning.status                                   -> enabled
  secret_scanning_push_protection.status                   -> enabled
  dependabot_security_updates.status                       -> enabled

GET /repos/Lean031110/NEMESIS_Cuba/vulnerability-alerts    -> 204
GET /repos/Lean031110/NEMESIS_Cuba/automated-security-fixes -> enabled: true
GET /repos/Lean031110/NEMESIS_Cuba/dependency-graph/sbom   -> 200
```

`required_status_checks.strict` queda en `false` para no bloquear las PR abiertas que aún no están rebasadas. El CI de `main` sigue ejecutándose en cada push; el seguimiento para activar `strict: true` queda registrado.

## 3. Cambios por PR

### PR #53 — licencia y documentación

- `LICENSE`: PolyForm Strict 1.0.0.
- `NOTICE.md`: titularidad, licencia del software, reserva separada de derechos creativos, terceros y visibilidad.
- `README.md`: sección «Licencia y derechos».
- `docs/status/CURRENT_STATUS.md`: estado de gobierno y licencia.
- `MIGRATION.md`, `brand/BRAND.md`, `MASTER_PROMPT.md`, `docs/03_TECHNICAL_ARCHITECTURE.md`, `docs/PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md`: referencias de visibilidad/titularidad.
- `docs/implementation/46`, `48`, `49`, `51`, `53` y `54`: se actualizaron las instrucciones vigentes y se añadieron notas de vigencia a los informes históricos para que «repositorio privado» no se lea como política actual.
- `docs/DECISION_LOG.md`: `LEG-001` a `LEG-005`.

### PR #54 — línea base de seguridad

- `SECURITY.md`.
- `.github/pull_request_template.md`.
- `.github/dependabot.yml` (npm semanal y GitHub Actions).
- Actions de los 6 workflows fijadas a SHA.

### PR #55 — gobierno, E2E y dependencias

- `.github/CODEOWNERS`.
- `.github/workflows/e2e-browser.yml`: triggers y `if-no-files-found: warn`.
- `.github/workflows/dependency-review.yml`.
- `vitest` y `@vitest/coverage-v8` `^5.1.2` en 13 paquetes.
- `package.json`: `"license": "SEE LICENSE IN LICENSE"`.
- `package-lock.json` regenerado.

## 4. Pruebas

| Comprobación | Resultado |
|---|---|
| `npm ci` | 0 errores |
| `npm audit --audit-level=high` (raíz) | 0 vulnerabilidades |
| `npm audit` en `tools/economy-lab` y `tools/runtime-hardening-pg17` | 0 vulnerabilidades |
| `npm run lint` | 0 errores |
| `npm run typecheck` | 0 errores |
| `npm test` | suite completa en verde con Vitest 5.1.2 |
| `npm run build` | 0 errores |
| `npm run design:check` | OK |
| Escaneo de secretos | 0 hallazgos en el árbol de la PR |
| CI #53 | 12/12 checks en success |
| CI #55 | 13/13 checks en success (incluye Dependency Review) |

## 5. Limitaciones y seguimiento

- **GitHub Free:** no se introducen servicios de pago. La protección clásica y los servicios activados están disponibles en el plan actual.
- **Aprobación humana:** no exigida hasta que exista un segundo mantenedor de confianza con escritura. `CODEOWNERS` queda preparado; `require_code_owner_reviews` sigue en `false`.
- **Dependency Review:** añadido y verde en #55, pero no obligatorio para no bloquear #37/#53/#54, que no contienen el workflow. Debe añadirse a los checks obligatorios después de integrar y rebasar esas PR.
- **E2E nocturno:** la primera ejecución programada se verificará tras el merge de #55; el workflow usa `schedule` sobre la rama predeterminada.
- **Workflows huérfanos:** `AUD-003` sigue abierto; requiere permiso de workflows/administración.
- **Secret scanning no proveedor y validity checks:** siguen desactivados; no formaban parte de la decisión.
- **`strict`:** en `false` para no bloquear PR abiertas; activar cuando el backlog esté rebasado.

## 6. Rollback

Si alguna configuración debe revertirse:

- Protección de `main`: `DELETE /repos/Lean031110/NEMESIS_Cuba/branches/main/protection`.
- Secret scanning/push protection: `PATCH /repos/Lean031110/NEMESIS_Cuba` con `security_and_analysis` en `disabled`.
- Dependabot alerts: `DELETE /repos/Lean031110/NEMESIS_Cuba/vulnerability-alerts`.
- Security updates: `DELETE /repos/Lean031110/NEMESIS_Cuba/automated-security-fixes`.

El rollback de código se hace por PR inverso; no se reescribe el historial.
