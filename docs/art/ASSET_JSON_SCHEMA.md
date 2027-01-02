# Esquemas JSON

Los esquemas viven en `tools/assets/schemas/` y se validan con el motor sin
dependencias de `tools/world-content/src/json-schema.mjs` (el mismo que valida
el catálogo del mundo). No se añadió Ajv ni un servicio externo.

| Esquema | Valida | Validador semántico |
| --- | --- | --- |
| `krea-delivery.schema.json` | Entrega artística | `contract.mjs` |
| `art-library.schema.json` | Manifiesto de arte | `registry.mjs` |
| `animation-set.schema.json` | Animaciones | `animation.mjs` |
| `city-plan.schema.json` | Plan de ciudad | `city.mjs` |

Regla: **el esquema es estructural; el validador JS es la autoridad para reglas
cruzadas.** Por ejemplo, «ancla y regla de ancla a la vez» o «un rechazado no
puede estar integrado» dependen de dos objetos y se comprueban en código, no en
JSON Schema.

## 1. Entrega de Krea

Ruta recomendada: `assets/incoming/krea/<lote>/delivery.json`.
Ejemplo válido: `assets/incoming/krea/delivery.example.json`.

```json
{
  "format": "nemesis.krea-delivery/1",
  "id": "nem.building.residential.medium.house_001",
  "name": "Casa cubana de clase media",
  "category": "building",
  "source": "krea",
  "status": "waiting_for_krea_art",
  "image": "house_001.png",
  "license": "pending_verification",
  "provenance": {
    "author": "Krea Agent",
    "originUrl": "https://…/house_001",
    "licenseId": "LicenseRef-Pending",
    "licenseFile": "LICENSE.txt"
  },
  "styleReference": "docs/art/ART_DIRECTION_BIBLE.md#arquitectura-colonial",
  "dimensions": [128, 160],
  "render": {
    "projection": "top_down_oblique_3_4",
    "anchor": [64, 120],
    "footprint": [2, 2]
  },
  "variants": [],
  "animations": []
}
```

`provenance` es obligatorio porque sin autor, origen y licencia exacta no se
puede registrar el recurso (doc 21 §2). Si no hay dato técnico, se declara
`null` y el informe lo marca como pendiente; no se rellena a ojo.

## 2. Biblioteca de arte

`assets/catalog/art-library.json`. Cada entrada declara
`render.anchor` **o** `render.anchorRule`, nunca ambos. `files` admite rutas
relativas al repositorio y `sha256` opcional; si el hash está, debe coincidir.

## 3. Animaciones

`assets/animations/<conjunto>.animation.json`. Cada fotograma declara una única
fuente: `file`, o `atlas` + `frame`. Los tamaños y anclas se comparan entre
fotogramas de la misma animación.

## 4. Plan de ciudad

Salida de `planCity`. `nodes[].mask` es una máscara de 4 bits (N=1, E=2, S=4,
W=8) y `piece` debe ser coherente con ella.

## 5. Cómo ejecutar la validación

```bash
npm run test:assets     # incluye schema.test.mjs
npm run assets:check    # esquema + semántica + deriva
```
