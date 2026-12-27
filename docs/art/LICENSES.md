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
    "id": "LicenseRef-Nemesis-Proprietary",
    "version": "1.0",
    "commercialUse": true,
    "modification": true,
    "redistribution": false,
    "attribution": false,
    "file": "LICENSE"
  },
  "file": null,
  "sha256": null,
  "status": "draft"
}
```

`assets/catalog/art-library.json` **no** repite la licencia: solo referencia el
id. Si un recurso aparece en arte y no en el registro, la validación falla
(`UNREGISTERED_ASSET`).

## 2. Estados de licencia

| Estado | Significado | ¿Permite aprobar arte? |
| --- | --- | --- |
| `pending_verification` | Sin autor/origen/licencia confirmados | No |
| `verified` | Autor, origen y licencia revisados | Sí |
| `rejected` | Licencia incompatible o dudosa | No |

`approved` con licencia no verificada es un error de validación, no un aviso.

El validador exige además que el registro canónico esté en `status: approved`,
que `redistribution` sea `true` y que existan archivo de licencia y de imagen
(`APPROVED_BUT_REGISTRY_DRAFT`, `APPROVED_WITHOUT_REDISTRIBUTION`,
`APPROVED_WITHOUT_LICENSE`, `APPROVED_WITHOUT_FILE`).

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

Ningún script escribe `verified` ni `approved`.

## 5. Recursos de terceros

- Prohibido usar arte de terceros sin licencia verificada.
- `LicenseRef-Nemesis-Proprietary` es válida solo para material producido por el
  proyecto.
- Una licencia dudosa se registra como `pending_verification` y el recurso queda
  en `needs_revision`. No se usa «mientras tanto».
- La marca vive en `brand/`; no se registra como asset de juego.

## 6. Baja de un recurso

Retirar un recurso exige: comprobar referencias en manifiestos y escenas,
actualizar el registro, regenerar `asset-library.json` y documentar el motivo.
El pipeline no borra arte automáticamente.
