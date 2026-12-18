<!-- coderabbit-ai-generated:v1 -->

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.


<!-- coderabbit-ai-generated-section:v1:e55768849ab3352186ff4f1e7a2e1e0f3a24d74b5423d7fd8bef72982b6e13f4 -->

# Misión M4a — Línea base de seguridad en el repositorio

> Registro histórico del 10 de diciembre. La política vigente está en `SECURITY.md`. Dependabot programado no acredita la activación de alertas, correcciones de seguridad, análisis de secretos ni protección de envíos; verificar esas funciones por separado en GitHub.

**Atribución:** los resultados locales de este informe no registran un SHA de árbol probado verificable; se conservan como evidencia de su fecha y ambiente, no como PASS atribuible a un commit concreto.

<!-- /coderabbit-ai-generated:v1 -->

**Fecha:** 2026-12-10.
**Estado:** COMPLETADA en lo que no requiere decisiones del titular; M4b bloqueada por configuración de GitHub.
**Rama:** `maintenance/security-baseline-2026-12-10`.
**Base:** `main` @ `71e9eae`.

## 1. Objetivo

Reducir la superficie de riesgo del repositorio con cambios versionados y reversibles: política de
seguridad, plantilla de PR, actualizaciones de dependencias y fijación de Actions a SHA. Las
decisiones de visibilidad, licencia, protección de `main` y activación de funciones de seguridad de
GitHub quedan para M4b.

## 2. Estado real de GitHub (consulta de solo lectura)

| Comprobación | Resultado |
|---|---|
| Visibilidad | `public`; `allow_forking: true` |
| Protección de `main` | **sin protección** (`404 Branch not protected`) |
| Secret scanning | **disabled** |
| Secret scanning push protection | **disabled** |
| Dependabot alerts | **disabled** (`vulnerability-alerts` 404) |
| Dependabot security updates | **disabled** |
| Actions | habilitadas; `allowed_actions: all`; `sha_pinning_required: false` |
| Permisos por defecto del workflow | `read`; sin aprobación automática de reviews |

## 3. Cambios realizados

- `SECURITY.md`: política de reporte privado, alcance, compromiso de respuesta, investigación de
  buena fe y prohibición de secretos reales.
- `.github/pull_request_template.md`: checklist de verificación, sistema de diseño, migraciones,
  seguridad y divulgación de autoría IA.
- `.github/dependabot.yml`: actualizaciones semanales para npm en la raíz, `tools/economy-lab` y
  `tools/runtime-hardening-pg17`, y para GitHub Actions.
- `.github/workflows/*.yml`: `actions/checkout`, `actions/setup-node` y `actions/upload-artifact`
  fijadas a SHA de commit con la versión en comentario:
  - `actions/checkout@11d5960... # v4.4.0`
  - `actions/setup-node@49933ea... # v4.4.0`
  - `actions/upload-artifact@ea165f8... # v4.6.2`

No se modificaron `main`, la licencia, la visibilidad, la protección de ramas ni las funciones de
seguridad de GitHub.

## 4. Verificación

| Comprobación | Resultado |
|---|---|
| `FORMAT_BASE=origin/main npm run format:check` | 7 archivos correctos; 0 fallos |
| `npm run lint` | 0 errores |
| `npm run typecheck` | 0 errores |
| `npm test` | 212/212 pruebas de los workspaces |
| `npm run build` | 0 errores |
| `npx prettier --check` sobre YAML y Markdown nuevos | OK |
| Escaneo de secretos | 0 hallazgos en 493 archivos |
| CI del PR sobre `a0636b1` | 12/12 checks en success |

## 5. Bloqueado por decisión del titular o administrador (M4b)

1. **Visibilidad y licencia (AUD-001/AUD-021).** Decidir si el repositorio sigue público y con qué
   licencia. No se cambia `LICENSE` sin autorización.
2. **Protección de `main` (AUD-002).** Requiere aprobación del titular. Propuesta: exigir PR,
   una revisión, checks verdes y prohibir force-push y borrado.
3. **Secret scanning y push protection.** Activar en la configuración de seguridad del repositorio.
4. **Dependabot alerts y security updates.** Activar; el archivo `dependabot.yml` solo habilita
   actualizaciones de versión, no alertas ni parches de seguridad automáticos.
5. **CODEOWNERS.** Requiere decidir qué personas o equipos revisan cada área.
6. **Dependency review.** No se añadió como gate porque las dependencias de desarrollo tienen
   vulnerabilidades conocidas; primero hay que remediarlas para no bloquear todos los PR.
7. **E2E en pushes a `main` (AUD-016).** Requiere decidir si se acepta el coste de ejecutar
   Chromium en cada push a `main`.

## 6. Comandos propuestos para el administrador

No ejecutados. Sustituir el propietario si cambia.

```sh
# Protección mínima de main (ejemplo; ajustar los checks requeridos)
gh api -X PUT repos/Lean031110/NEMESIS_Cuba/branches/main/protection \
  --input protection.json

# Habilitar Dependabot alerts y security updates
gh api -X PUT repos/Lean031110/NEMESIS_Cuba/vulnerability-alerts
gh api -X PUT repos/Lean031110/NEMESIS_Cuba/automated-security-fixes

# Habilitar secret scanning y push protection (payload JSON)
gh api -X PATCH repos/Lean031110/NEMESIS_Cuba --input security.json
```

`protection.json` y `security.json` deben prepararse y revisarse antes de ejecutar; no se versionan
con valores de producción.

## 7. Criterios de aceptación de M4a

- [x] `SECURITY.md` existe y describe un canal privado real.
- [x] Plantilla de PR con checks de seguridad, migraciones y diseño.
- [x] Dependabot configurado para npm y GitHub Actions.
- [x] Actions fijadas a SHA en todos los workflows.
- [x] Sin cambios en `main`, licencia, visibilidad ni protección de ramas.
- [x] CI del PR en verde (`a0636b1`, 12/12).
- [ ] Fusionar tras autorización.

## 8. Siguiente paso

Revisar y fusionar este PR. Después, M4b con las decisiones de configuración de GitHub; o M6 si el
titular prefiere avanzar con la integración de #44 y dejar M4b para el final.
