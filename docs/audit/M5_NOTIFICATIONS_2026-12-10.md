# Misión M5 — Consolidación de la entrega de notificaciones (PR #39)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.

**Atribución:** los resultados locales de este informe no registran un SHA de árbol probado verificable; se conservan como evidencia de su fecha y ambiente, no como PASS atribuible a un commit concreto.



**Fecha:** 2026-12-10
**Estado:** COMPLETADA en el alcance de notificaciones. CI remoto verde en `9957a2f` (6/6 workflows, incluido E2E y PostgreSQL 17/18). Queda abierto el hallazgo de seguridad M5-09 (P1).
**Rama:** `feature/notification-system-completion`
**Commits de código:** `9a421e1` (merge de `main`), `435d167` (formato de los controles de diseño).

## Objetivo

Dejar la entrega de notificaciones, teléfono, barrio y NPC en un estado integrable
sobre `main`, sin conflictos, sin violaciones del sistema de diseño y con evidencia
ejecutada. No se fusionó `main` ni se modificó la rama de assets.

## Hallazgos y resolución

| ID | Problema | Evidencia | Resolución |
|---|---|---|---|
| M5-01 | La rama no se podía integrar: conflictos en `App.tsx`, `AuthPanel.tsx`, `GameView.tsx`, `styles.css` y `package.json` | `git merge main` devolvía `UU` en esos archivos | Merge resuelto conservando la funcionalidad de notificaciones/teléfono y las mejoras de `main`; `PageLayout`, `Button`, `Badge` y `Section` se usan desde `packages/design-system` |
| M5-02 | 679 violaciones del control visual: colores literales, medidas y estilos inline | `npm run design:check` antes de la corrección | CSS tokenizado a `--nc-*`; `HomeApp`/`MissionsApp` usan `<progress>` en vez de `style={{ width }}`; control en verde |
| M5-03 | `phone/phone.css` duplicaba reglas ya presentes en `styles.css` y no se importaba | `git grep phone.css` | Eliminado; una sola hoja para el teléfono |
| M5-04 | `package.json` había perdido `design:check` y `test:design-system` al resolver el conflicto | Inspección del bloque `scripts` | Restaurados y conservado el `typecheck` con `@nemesis/notifications` |
| M5-05 | Las migraciones de notificaciones ocupan `0018`–`0019` y las de NPC `0020`–`0022`; la PR #44 propone también `0018`–`0019` | `db/migrations/` y ramas `#40`–`#44` | Se conserva `0018`–`0022` para no romper la cadena NPC. Si #39 entra antes que #44, #44 debe renumerar a `0023`–`0024`. Si #44 entra primero, #39 debe renumerar. La decisión queda registrada en `docs/notifications/README.md` |
| M5-06 | Alias locales (`--ink`, `--panel`, `--amber`, etc.) y reset propio en `styles.css` | Inspección de la hoja | Eliminados; se consumen tokens compartidos y `base.css` conserva el reset común |
| M5-07 | Colores de estado claros usados como fondo con texto claro (badges y símbolos) | Revisión de contraste de `notificationCenter.css`, `notifications.css` y `styles.css` | Se añadieron superficies semánticas `--nc-color-*-soft` y texto semántico para mantener contraste |
| M5-08 | El laboratorio de migraciones no arranca en este contenedor | `npm run test:migrations`: `libpq.so.5`/`libicuuc.so.60` ausentes | Bloqueo de entorno, no del repositorio. CI instala el PostgreSQL embebido y ejecuta el laboratorio; se registra como no validado localmente |
| M5-09 | 21 alertas Dependabot abiertas en la rama predeterminada: 2 críticas y 19 medias | API de Dependabot (`state=open`): `tinypool` RCE por prototype pollution (GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr); `vitest`, `@vitest/mocker`, `glob` y `minimatch` con avisos medios | **No resuelto en M5.** Afecta a dependencias de desarrollo de Vitest 3.2.7. Requiere actualizar `vitest` a `>=4.1.12` (y `tinypool >=2.1.2`) en las 14 workspaces y revalidar la batería. Se propone como misión M5.1 (P1) |

## Cambios principales

- `apps/web/src/App.tsx`, `auth/AuthPanel.tsx`, `game/GameView.tsx`: conflictos resueltos; componentes compartidos y flujo de notificaciones conservados.
- `apps/web/src/styles.css`: 1.604 líneas tokenizadas; sin paleta local; `progress.meter` accesible.
- `apps/web/src/notifications/notificationCenter.css` y `apps/web/src/phone/notifications.css`: colores, radios, espacios y tipografía desde tokens.
- `apps/web/src/phone/HomeApp.tsx` y `MissionsApp.tsx`: medidores con `<progress>` y `aria-label`, sin estilos inline.
- `packages/design-system/tokens.css`: extensiones semánticas y de teléfono:
  `--nc-color-*-soft`, `--nc-font-size-2xs`, `--nc-space-12`, `--nc-radius-xs`,
  `--nc-border-width-strong`, `--nc-control-height-compact`, `--nc-phone-*`,
  `--nc-overlay-max-height`.
- `packages/design-system/base.css`: reset compartido de `h1`–`h3` y `p`.
- `package.json`: scripts de diseño restaurados.
- `docs/design/DESIGN_SYSTEM.md`: extensión documentada.

## Pruebas ejecutadas

| Comando | Resultado |
|---|---|
| `npm run design:check` | ✅ 0 violaciones |
| `npm run test:design-system` | ✅ 4/4 |
| `npm run typecheck` | ✅ todas las workspaces |
| `npm run lint` | ✅ ESLint sin errores |
| `npm run format:check` | ✅ 19 archivos contra `HEAD~1` |
| `npm run build` | ✅ web, admin, api y paquetes |
| `npm test` | ✅ 443 pruebas en 56 archivos |
| `npm run test:tools` | ✅ 8/8 |
| `node tools/security/scan-secrets.mjs --root .` | ✅ sin secretos en 571 archivos |
| `npm run test:migrations` | ⛔ bloqueado localmente por `libpq.so.5`/`libicuuc.so.60` ausentes; **CI PostgreSQL 17/18 pasó** |
| CI remoto `9957a2f` | ✅ 6/6 workflows: CI, E2E navegador real, PostgreSQL 17/18, P1, P2 y Economía 17/18 |

## Regresiones y riesgos

- No se ejecutó E2E de navegador en este contenedor; el workflow E2E de GitHub pasó en `9957a2f` (Chromium headless, 3 viewports).
- La validación visual real de los assets no forma parte de esta misión.
- El cambio de colores literales a tokens puede alterar matices visuales; el control automático y el build pasan, pero la revisión visual en navegador queda pendiente.
- La fusión de #39 antes que #44 exige renumerar las migraciones de #44; está documentado y no se silencia.

## Integración

La rama queda lista para PR contra `main` y CI verde en GitHub, pero **no se ha
fusionado**. Se requiere autorización del propietario. La rama de assets no se tocó.

## Siguiente misión

**M5.1 — Saneamiento de dependencias de pruebas (P1):** actualizar Vitest a
`>=4.1.12` y `tinypool` a `>=2.1.2` en todas las workspaces, regenerar el
lockfile, ejecutar typecheck, lint, build y la batería completa, y confirmar el
cierre de las 21 alertas Dependabot. Después, **M6 — Portal público y
administración editorial (PR #44):** rebasar sobre `main` con #39 ya integrado,
renumerar migraciones a `0023`–`0024` si corresponde, resolver los conflictos de
`apps/web/src/App.tsx`, `styles.css` y los nuevos componentes de portal, y
ejecutar la misma batería.
