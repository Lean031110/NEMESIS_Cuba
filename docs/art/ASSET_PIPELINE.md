# Pipeline de assets

## 1. Recorrido de un recurso

```
Krea entrega                Herramientas                     Motor
─────────────               ────────────                     ─────
assets/incoming/krea/  →  contrato + análisis + normalización  →  assets/catalog/art-library.json
   delivery.json             (tools/assets)                        │
   imagen.png                      │                              ├→ apps/web/src/game/assets/data/asset-library.json
   LICENSE.txt                     ├→ assets/library/originals/    │      (solo approved/integrated)
                                   ├→ assets/library/normalized/  │
                                   ├→ assets/reports/  (ignorado) │
                                   └→ propuestas de licencia ─────┘  (revisión humana)
```

## 2. Directorios

| Ruta | Contenido | ¿Se versiona? |
| --- | --- | --- |
| `assets/incoming/krea/` | Entregas tal cual llegan | Sí, mientras estén en revisión |
| `assets/library/originals/` | Copia inmutable por SHA-256 | Sí |
| `assets/library/normalized/` | Recorte + manifiesto de normalización | Sí |
| `assets/library/thumbs/` | Miniaturas de revisión | Sí |
| `assets/reports/` | Informe, hoja de contacto, propuestas | No (se regenera) |
| `assets/catalog/art-library.json` | Manifiesto de arte versionado | Sí |
| `assets/animations/` | Manifiestos de animación | Sí |
| `artifacts/assets/` | Muestras procedurales | No |

## 3. Comandos

```bash
npm run assets:ingest:dry      # analiza el lote sin escribir
npm run assets:ingest          # importa, normaliza y genera informe
npm run assets:check           # valida manifiestos, licencias y deriva
npm run assets:sync            # regenera los datos que consume el motor
npm run assets:generate        # muestras procedurales en artifacts/assets
npm run test:assets            # pruebas del pipeline
```

`assets:check` es el gate: falla si un `assetId` no existe en el registro de
licencias, si una ruta declarada no está, si un hash no coincide, si el JSON
generado del motor tiene deriva o si una animación referencia algo inexistente.
CI lo ejecuta en el paso «Recursos gráficos sin deriva».

## 4. Estados

La cola es la de `contract.mjs`:

| Estado | Significado | ¿Llega al motor? |
| --- | --- | --- |
| `pending_review` | Importado y limpio; espera decisión humana | No |
| `approved` | Arte final aprobado y con licencia verificada | Sí |
| `needs_revision` | Problema técnico, duplicado o licencia pendiente | No |
| `rejected` | No se usará | No |
| `integrated` | Placeholder de código conectado al motor | Sí |

Ningún comando aprueba arte. El importador escribe
`assets/reports/staged-art-entries.json` y
`assets/reports/proposed-registry-entries.json`; una persona los revisa y los
fusiona. Así una licencia no se «aprueba» por accidente al ejecutar un script.

## 5. Idempotencia

El mismo lote produce el mismo informe, los mismos nombres (SHA-256) y los
mismos bytes normalizados. `assertIdempotent` lo comprueba en las pruebas. No
hay sellos de tiempo en los archivos versionados; el CLI añade `generatedAt`
solo al informe.

## 6. Qué no hace el pipeline

- No redimensiona por interpolación.
- No sustituye la autoridad del servidor ni toca colisiones, movimiento,
  economía o persistencia.
- No descarga recursos de Internet ni usa APIs de pago.
- No borra activos existentes: una retirada es una decisión humana.
