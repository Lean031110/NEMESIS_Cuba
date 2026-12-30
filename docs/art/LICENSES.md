# Licencias de recursos

> Regla vigente: `docs/21_ASSETS_CONTENT_AND_FUTURE_EXPANSION.md` §2 y
> `AGENT_GUIDE.md` §5. Este documento explica cómo la cumplen las herramientas;
> no la sustituye.

## 1. Fuente única

El registro canónico es `tools/world-content/content/assets/registry.json`
(`nemesis.asset-registry/1`). Contiene, por recurso:

```json
{
  "assetId": "prefab-vivienda-economy",
  "kind": "code-drawn-placeholder",
  "author": "NÉMESIS CUBA",
  "originUrl": "https://github.com/Lean031110/NEMESIS_Cuba",
  "license": {
    "id": "LicenseRef-Nemesis-Cuba-Assets-1.0",
    "version": "1.0",
    "scope": "nemesis-cuba-game-only",
    "commercialUse": true,
    "modification": true,
    "attribution": false,
    "file": "LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md",
    "embeddedDistribution": true,
    "standaloneRedistribution": false,
    "thirdPartyReuse": false,
    "aiTraining": false
  },
  "licenseStatus": "owner-review-required",
  "file": null,
  "sha256": null,
  "status": "draft"
}
```

`assets/catalog/art-library.json` **no** repite la licencia: solo referencia el
id. Si un recurso aparece en arte y no en el registro, la validación falla
(`UNREGISTERED_ASSET`).

## 2. Estados de licencia

| `licenseStatus` | Significado | ¿Permite aprobar arte? |
| --- | --- | --- |
| `owner-review-required` | Autor/origen declarados, derechos pendientes de revisión humana | No |
| `rights-cleared` | Autor, origen y derechos revisados | Sí |

El campo `license.redistribution` está obsoleto y la validación lo rechaza
(`PROJECT_ASSET_LICENSE_LEGACY_FIELD`). La licencia del proyecto usa
`embeddedDistribution: true` y `standaloneRedistribution: false`.

El validador exige que el registro canónico esté en `status: approved`, con
`licenseStatus: rights-cleared`, `distributionReady: true`, evidencia de
derechos, archivo, SHA-256, revisor, fecha y licencia con uso comercial y
distribución integrada (`APPROVED_BUT_REGISTRY_DRAFT`,
`APPROVED_WITHOUT_RIGHTS`, `APPROVED_WITHOUT_DISTRIBUTION_READY`,
`APPROVED_WITHOUT_FILE`, `APPROVED_WITHOUT_HASH`, `APPROVED_WITHOUT_EVIDENCE`,
`APPROVED_WITHOUT_EMBEDDED_DISTRIBUTION`, `APPROVED_WITH_STANDALONE_REDISTRIBUTION`,
`APPROVED_WITHOUT_COMMERCIAL_USE`).

## 3. Entrega de Krea

Cada entrega declara en `delivery.json`:

```json
"provenance": {
  "author": "Krea Agent",
  "originUrl": "https://…",
  "licenseId": "LicenseRef-…",
  "licenseFile": "LICENSE.txt"
}
```

- `author` y `originUrl` son obligatorios (`MISSING_AUTHOR`).
- `licenseFile` debe existir si se declara.
- Si el recurso es una variación de una obra de terceros, la licencia base debe
  estar en `THIRD_PARTY_NOTICES.md` antes de usar la variante.

## 4. Flujo de alta

1. `npm run assets:ingest` calcula SHA-256 y escribe una propuesta de entrada de
   registro en `assets/reports/proposed-registry-entries.json`.
2. Una persona verifica autoría y licencia; completa `licenseId` y
   `licenseFile`.
3. Se fusiona en el registro canónico con `status: "draft"`.
4. Solo entonces puede el manifiesto de arte apuntar al recurso y, tras
   revisión visual, pasar a `approved`.

Ningún script escribe `rights-cleared` ni `approved`.

## 5. Recursos de terceros

- Prohibido usar arte de terceros sin licencia verificada.
- `LicenseRef-Nemesis-Cuba-Assets-1.0` es la licencia del material original del
  proyecto; autoriza solo la distribución integrada dentro del juego oficial.
- Una licencia dudosa se registra como `owner-review-required` y el recurso queda
  en `needs_revision`. No se usa «mientras tanto».
- La marca vive en `brand/`; no se registra como asset de juego.

## 6. Baja de un recurso

Retirar un recurso exige: comprobar referencias en manifiestos y escenas,
actualizar el registro, regenerar `asset-library.json` y documentar el motivo.
El pipeline no borra arte automáticamente.
