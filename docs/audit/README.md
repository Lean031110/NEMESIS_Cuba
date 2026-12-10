# Auditoría e integración — índice

**Última actualización:** 2026-12-10. **Base:** `main` @ `71e9eaeb981a7027ad5f6744954c4d604479e075`.

| Documento | Función | Estado |
|---|---|---|
| `REPOSITORY_STATUS.md` | Estado real del repositorio, configuración de GitHub, capacidades verificadas y límites. | Vigente |
| `BRANCH_INVENTORY.md` | Inventario de las 42 ramas históricas, 4 ramas de mantenimiento y 45 PR, con clasificación A–G, riesgos y orden de integración. | Vigente |
| `FINDINGS_REGISTER.md` | Registro estable de hallazgos `AUD-001`–`AUD-023`, prioridad, evidencia, solución y aceptación. | Vigente |
| `MASTER_PLAN.md` | Plan maestro de misiones `M1`–`M10`, dependencias y criterios de terminación. | Vigente |
| `MISSION_M3_2026-12-10.md` | Evidencia de la misión M3: formato de #37, generadores JSON y pruebas. | Evidencia |
| `M4A_SECURITY_BASELINE_2026-12-10.md` (PR #54) | Evidencia de la línea base de seguridad: `SECURITY.md`, plantilla de PR, Dependabot y pinning de Actions. | Evidencia |
| `M4B_GOVERNANCE_2026-12-10.md` | Evidencia de licencia, protección de `main`, secret scanning, Dependabot, CODEOWNERS, E2E y corrección de dependencias. | Evidencia |
| `TEST_EVIDENCE_2026-12-10.md` | Comandos, resultados locales, CI remoto y limitaciones de la auditoría. | Evidencia |
| `ASSET_AUDIT_SCOPE.md` | Alcance de la Fase V sobre la rama protegida de assets. | SPECIFIED |
| `PR_COMMENTS_2026-12-10.md` | Comentarios de auditoría publicados en PR, con URL y tema. | Evidencia |
| `INTEGRATION_EVIDENCE_2026-12-07.md` | Evidencia histórica de la integración del backend. | CONTEXTO |
| `NEON_EDGE_EVIDENCE_2026-12-08.md` | Evidencia histórica de Neon/Cloudflare. | CONTEXTO |

## Reglas

- `main` no se modifica sin autorización del propietario; los cambios de mantenimiento van por rama y PR.
- `REPOSITORY_STATUS.md` y `CURRENT_STATUS.md` deben coincidir; si discrepan, prevalece la evidencia ejecutada y se corrige la documentación.
- Los documentos históricos no se borran: se etiquetan como `CONTEXTO` o `SUPERSEDIDO`.
- La rama de assets `art/visual-foundation-pack-2026-12-04` está protegida y no se fusiona.
- Cada hallazgo se cierra solo con evidencia reproducible y referencia a la PR/commit.
