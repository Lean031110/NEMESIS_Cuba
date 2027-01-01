# Auditoría de assets: procedencia, licencia y derechos (corte 2026-12-31 UTC)

**Estado:** informe de auditoría. **No aprueba ningún recurso, no modifica
estados de licencia y no abre el gate de distribución, publicación ni
staging.** La aprobación legal y artística corresponde al titular de los
derechos.

Base auditada inicialmente: `main` en `7e4ddd9a3555d18075461bd0fd29fbf6903a0628`.
Revisión posterior sobre `main` en `bbbbcb440c40a44ce4df1d15738c19b1fdd64075`
(#160–#163, #159, #179 y #174 aplicadas). La autorización del titular de #170
y el motor procedural de #149/#172 se revisaron en sus ramas abiertas; no están
integrados en `main`.
Fuentes leídas: `tools/world-content/content/assets/registry.json` (registro
canónico), `tools/assets-gallery/manifest.json` (catálogo visual),
`tools/assets-gallery/owner-approvals.json`, `LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`,
`ASSET_LICENSE.md`, `docs/art/ASSET_RIGHTS_GENERATED_FOUNDATION.md`,
`docs/art/ASSET_PRODUCTION_LOG_2026-12-25.md` y los PNG/SVG reales.

## 1. Resumen ejecutivo

| Hecho | Valor comprobado |
|---|---|
| Recursos en el registro canónico | 32: 12 `sprite-sheet` (4 SVG v001 + 8 PNG de atlas) y 20 `code-drawn-placeholder` |
| Recursos en el catálogo visual | 12 (8 PNG, 4 SVG) |
| Recursos `approved` | 0 |
| Recursos `distributionReady=true` | 0 |
| Estado de licencia | `owner-review-required` en los 32 |
| Estado de arte | `draft` en los 32 |
| `licenseEvidence` | `null` en los 32 del registro y en los 12 del manifiesto |
| `reviewedBy` / `reviewedAt` en manifiesto y registro | `null` en todos |
| Gate de distribución | **BLOQUEADO** (exit 1; 96 condiciones `BLOQUEADO` para los 12 recursos del catálogo) |
| Aceptación visual provisional | 8 atlas PNG aceptados para V0.1 por `Lean031110` el 2026-12-26 (`owner-approvals.json`, comentario de PR #122), con texto explícito: «no implica aprobación legal ni abre el gate de distribución» |

Ningún recurso se ha marcado como aprobado en esta auditoría. Todos los estados
anteriores siguen exactamente igual.

## 2. Licencia declarada y alcance de derechos

Licencia declarada por el proyecto: **`LicenseRef-Nemesis-Cuba-Assets-1.0`**
(texto en `LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`, resumen en
`ASSET_LICENSE.md`). Campos declarados en registro y manifiesto:

| Campo | Valor | Lectura |
|---|---|---|
| `embeddedDistribution` | `true` | Distribución integrada dentro del juego oficial. |
| `standaloneRedistribution` | `false` | Redistribución independiente de archivos prohibida. |
| `commercialUse` | `true` | Uso comercial solo dentro del producto oficial. |
| `modification` | `true` | Modificación por colaboradores autorizados dentro del proyecto. |
| `thirdPartyReuse` | `false` | Reutilización en otros proyectos prohibida. |
| `aiTraining` | `false` | Entrenamiento de IA prohibido. |
| `scope` | `nemesis-cuba-game-only` | Ámbito exclusivo del juego oficial. |

Estos campos describen la política declarada por el proyecto. **No son una
concesión de derechos firmada por un titular identificado**: el propio registro
los mantiene en `owner-review-required` y `distributionReady=false`.

## 3. Procedencia común

- **4 SVG v001** (`procedural-svg`): primera tanda de la biblioteca visual,
  generada por código determinista del proyecto. `integrationStatus=not-integrated`.
- **8 PNG de atlas** (`procedural-png`): atlas producidos por
  `tools/asset-production/produce.mjs` con arte original dibujado por código
  determinista (formas, paletas y composición propias del proyecto). Los
  registros de producción (2026-12-22 a 2026-12-25) no declaran descargas,
  capturas, sprites ni iconos de terceros, ni herramientas de IA externas.
- **20 placeholders de prefab** (`code-drawn-placeholder`): dibujo por código
  en el cliente, sin archivo propio (`file=null`, `sha256=null`).

La afirmación «sin recursos de terceros» se apoya en la documentación y en los
generadores deterministas del repositorio, no en una revisión legal externa.
Falta una declaración de autoría/titularidad firmada o verificable que
identifique quién ostenta los derechos y bajo qué condiciones.

## 4. Derechos por recurso del catálogo (12)

Todos: autor declarado `NÉMESIS CUBA`; licencia declarada
`LicenseRef-Nemesis-Cuba-Assets-1.0`; estado `draft`,
`licenseStatus=owner-review-required`, `distributionReady=false`;
`reviewedBy=null`, `reviewedAt=null`, `licenseEvidence=null` en manifiesto y
registro.

| Recurso | Archivo | Procedencia | Modificación | Redistribución | Evidencia pendiente |
|---|---|---|---|---|---|
| `generated-ground-tileset-v001` | `assets/generated/tilesets/caribbean-ground-v001.svg` | Código determinista, primera tanda (v001) | Política: permitida en el proyecto; sin aprobación | Integrada en el juego solo si se aprueba; independiente prohibida | Aprobación del titular, evidencia de derechos, decisión de uso (hoy no integrado) |
| `generated-urban-props-v001` | `assets/generated/props/urban-props-v001.svg` | Código determinista, primera tanda (v001) | Igual | Igual | Igual |
| `generated-cuban-buildings-v001` | `assets/generated/buildings/community-buildings-v001.svg` | Código determinista, primera tanda (v001) | Igual | Igual | Igual |
| `generated-citizens-v001` | `assets/generated/characters/citizens-front-v001.svg` | Código determinista, primera tanda (v001) | Igual | Igual | Igual |
| `terrain-caribbean-v002` | `assets/generated/tilesets/caribbean-terrain-v002.png` | Código determinista, atlas PNG; integrado | Política: permitida; sin aprobación de derechos | Integrada al juego pendiente de gate; independiente prohibida | Evidencia de derechos firmada, revisor/fecha, aprobación final; aceptación visual provisional 2026-12-26 no basta |
| `props-urban-v002` | `assets/generated/props/urban-props-v002.png` | Código determinista, atlas PNG; integrado | Igual | Igual | Igual |
| `buildings-community-v002` | `assets/generated/buildings/community-prefabs-v002.png` | Código determinista, atlas PNG; parcialmente integrado (7/23 prefabs) | Igual | Igual | Igual; además aprobación de las fachadas VIS-001 |
| `characters-citizens-v002` | `assets/generated/characters/citizens-atlas-v002.png` | Código determinista, atlas PNG; parcialmente integrado | Igual | Igual | Igual |
| `vehicles-cuban-v001` | `assets/generated/vehicles/vehicles-v001.png` | Código determinista, atlas PNG; parcialmente integrado (8/32 celdas, solo decoración) | Igual | Igual | Igual |
| `interiors-furniture-v001` | `assets/generated/interiors/furniture-atlas-v001.png` | Código determinista, atlas PNG; integrado | Igual | Igual | Igual |
| `effects-ambient-v001` | `assets/generated/effects/ambient-fx-v001.png` | Código determinista, atlas PNG; parcialmente integrado | Igual | Igual | Igual |
| `ui-icons-v001` | `assets/generated/ui/icons-v001.png` | Código determinista, atlas PNG; parcialmente integrado | Igual | Igual | Igual |

SHA-256 completos en `tools/assets-gallery/manifest.json` (validados contra los
archivos reales por `validate.mjs`). La aceptación provisional de
`owner-approvals.json` cubre los 8 PNG con el SHA-256 vigente, no los 4 SVG.

## 5. Placeholders de prefab (20)

Todos: `kind=code-drawn-placeholder`, autor declarado `NÉMESIS CUBA`,
licencia declarada `LicenseRef-Nemesis-Cuba-Assets-1.0`, `file=null`,
`sha256=null`, `status=draft`, `licenseStatus=owner-review-required`,
`distributionReady=false`, `reviewedBy=null`, `reviewedAt=null`,
`licenseEvidence=null`. Procedencia: dibujo por código en el cliente; no son
arte aprobado. Derechos de modificación y redistribución: los de la política
declarada; ninguno aprobado. Evidencia pendiente: aprobación artística y de
derechos, identificación del titular y decisión de sustituirlos por arte final.

| AssetId | Uso declarado |
|---|---|
| `prefab-vivienda-economy` | Fachada VIS-001 compartida, categoría ECONOMY |
| `prefab-vivienda-standard` | Fachada VIS-001 compartida, categoría STANDARD |
| `prefab-vivienda-family` | Fachada VIS-001 compartida, categoría FAMILY |
| `prefab-vivienda-upper` | Fachada VIS-001 compartida, categoría UPPER |
| `prefab-vivienda-luxury` | Fachada VIS-001 compartida, categoría LUXURY |
| `prefab-bodega` | Prefab de bodega |
| `prefab-cadeca` | Prefab de CADECA |
| `prefab-mercado` | Prefab de mercado |
| `prefab-escuela` | Prefab de escuela |
| `prefab-consultorio` | Prefab de consultorio |
| `prefab-hospital` | Prefab de hospital |
| `prefab-farmacia` | Prefab de farmacia |
| `prefab-postal` | Prefab de correo postal |
| `prefab-delegacion` | Prefab de delegación |
| `prefab-banco` | Prefab de banco |
| `prefab-restaurante` | Prefab de restaurante |
| `prefab-cafeteria` | Prefab de cafetería |
| `prefab-casa` | Prefab de casa |
| `prefab-parque` | Prefab de parque |
| `prefab-transporte` | Prefab de transporte |

## 5b. Autorización del titular en #170 (revisada, no integrada)

La PR #170 (`legal/assets-owner-rights-clearance-2026-12-30`) registra la
autorización expresa `NEMESIS-ASSET-RIGHTS-2026-12-30-01` del titular
`Lean031110` (cuenta de GitHub 100109036, propietaria del repositorio), tomada
del comentario `8236350541` de la PR #122. El registro
`tools/assets-gallery/owner-rights-authorizations.json` enumera 12 archivos
concretos: 8 atlas PNG `procedural-png` y 4 SVG `procedural-svg`.

Verificación ejecutada de forma independiente el 2027-01-01 UTC: se calcularon
de nuevo los SHA-256 de los 12 archivos en `main` y coinciden los 12 con los
hashes declarados en el registro de #170 (`12/12`). La autorización cubre solo
esos 12 archivos: uso, modificación e integración y distribución comercial
únicamente dentro del juego oficial. Excluye los 20 placeholders sin archivo y
cualquier recurso nuevo o modificado. Marca `licenseStatus=rights-cleared`,
pero **no** cambia `status=draft`, **no** pone `distributionReady=true`, **no**
aprueba visualmente los 4 SVG y **no** abre el gate de distribución. #170 sigue
abierta sin fusionar; mientras no se integre, el estado de `main` continúa con
`licenseStatus=owner-review-required` en los 12.

La PR #149 (`feat/procedural-asset-engine`, borrador, sin integrar) mantiene su
propio registro de 41 recursos, todos `draft` y `owner-review-required`, con
0 aprobados. La PR #172 (`assets/mvp-runtime-packs-rights-2026-12-30`, abierta)
propone linaje de derechos de packs MVP y #170 es su predecesora funcional; no
se ha duplicado ni fusionado aquí.

## 6. Evidencia pendiente del titular

Para cada recurso que se quiera aprobar (`status=approved`), el propio contrato
del proyecto exige:

1. Identidad del titular de los derechos y declaración firmada o verificable
   de autoría/titularidad (no consta en el repositorio).
2. `licenseStatus=rights-cleared` y `distributionReady=true` en manifiesto y
   registro.
3. `integrationStatus=integrated` y `validationStatus=validated` (los recursos
   `partially-integrated` o `not-integrated` no cumplen todavía).
4. `reviewedBy`, `reviewedAt` y `licenseEvidence` con evidencia documental
   suficiente en manifiesto y registro.
5. Superar `tools/assets-gallery/distribution-gate.mjs` (hoy exit 1).
6. Decisión del propietario sobre los 4 SVG v001 no integrados y sobre los 20
   placeholders de prefab.

La aceptación visual provisional de `owner-approvals.json` (PR #122,
comentario `8097483198`, 2026-12-26, `holder=Lean031110`,
`status=accepted-for-mvp`) sirve como evidencia de revisión visual de los 8 PNG,
pero el propio documento dice que no es aprobación legal ni abre el gate. No se
ha convertido en `licenseEvidence` ni en `approved`.

## 7. Verificación ejecutada en esta auditoría

| Comando | Resultado |
|---|---|
| `node tools/assets-gallery/validate.mjs` | PASS — 12 assets (8 PNG, 4 SVG), hashes, atlas, animaciones, alpha, repetición 3×3, licencias y registro válidos |
| `node tools/assets-gallery/distribution-gate.mjs` | **BLOCKED**, exit 1, 96 condiciones `BLOQUEADO` (esperado: ningún recurso aprobado) |
| `node tools/asset-production/verify-determinism.mjs` | PASS — 22 archivos con SHA-256 idéntico en dos ejecuciones |

No se modificó ningún asset, metadato, manifiesto, registro, estado de licencia
ni gate. No se desplegó ni publicó nada.

## 7b. Revisión posterior

Tras revisar #170, #149 y #175 de forma conjunta: el gate
`node tools/assets-gallery/distribution-gate.mjs` sigue **BLOQUEADO** en `main`
porque ningún recurso está `approved`; la autorización de #170 no se extiende a
placeholders, recursos nuevos ni archivos cuyo hash cambie. No se modificó
ningún asset, metadato ni estado.

## 8. Próxima tarea concreta

El titular debe aportar la identificación y declaración de derechos; hasta
entonces la acción técnica posible es mantener el gate cerrado y, si se quiere
avanzar, preparar la plantilla de evidencia (`licenseEvidence`) y la decisión
sobre SVG v001 y placeholders sin marcarlos como aprobados.
