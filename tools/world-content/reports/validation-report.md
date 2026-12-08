# World Content — validation report

Catalog: `camaguey-demo` (content version 1.0.0)

- Source: `chats/e4c6a8677242b4bd5d771041/tools/world-content/data/camaguey-demo`
- Data provenance: `synthetic`
- Schema version: 1
- SHA-256 (content): `22ea9c047b0538c9ff369aa9073ad4b0d2c49d08a2e1c1b1ac88b13203d1ae43`

## Result

**VALID** — no blocking errors.

| Metric | Count |
| --- | ---: |
| Files | 5 |
| Worlds | 1 |
| Locations | 23 |
| Scenes | 3 |
| Connections | 22 |
| Errors (blocking) | 0 |
| Warnings | 0 |
| Pending | 7 |

## Route graph

- Nodes: 26
- Connections: 22 (21 passable)
- Components: 5
  - 1 node(s): cu
  - 1 node(s): cu-camaguey
  - 1 node(s): cu-camaguey-camaguey
  - 22 node(s): demo-banco-plaza, demo-barrio-almendros, demo-barrio-centro, demo-bodega, demo-casa-cultura, demo-casa-familia, demo-casa-vecino, demo-consultorio, demo-escena-barrio, demo-escena-centro, demo-escena-escuela, demo-escuela-primaria, demo-mercado, demo-mostrador-bodega, demo-panaderia, demo-pizarra-aula, demo-plaza, demo-puerta-consultorio, demo-puerta-escuela, demo-puerta-mercado, demo-reparto-almendros, demo-taller
  - 1 node(s): demo-distrito-norte

## ERROR (0)

_None._

## WARNING (0)

_None._

## PENDING (7)

| Code | Location | Detail |
| --- | --- | --- |
| `ASSET_REVIEW_PENDING` | `locations.json.locations[7].assets[0]` | location "demo-casa-familia" references asset "asset-icono-casa" which is not owner-approved (registry status "pending") |
| `ASSET_REVIEW_PENDING` | `locations.json.locations[9].assets[0]` | location "demo-escuela-primaria" references asset "asset-tileset-escuela" which is not owner-approved (registry status "pending") |
| `ASSET_REVIEW_PENDING` | `locations.json.locations[10].assets[0]` | location "demo-consultorio" references asset "asset-icono-salud" which is not owner-approved (registry status "pending") |
| `ASSET_REVIEW_PENDING` | `locations.json.locations[11].assets[0]` | location "demo-bodega" references asset "asset-icono-bodega" which is not owner-approved (registry status "pending") |
| `ASSET_REVIEW_PENDING` | `locations.json.locations[14].assets[0]` | location "demo-plaza" references asset "asset-icono-plaza" which is not owner-approved (registry status "pending") |
| `ASSET_REVIEW_PENDING` | `locations.json.locations[15].assets[0]` | location "demo-mercado" references asset "asset-icono-mercado" which is not owner-approved (registry status "pending") |
| `ROUTE_PLANNED` | `routes.json.connections[19]` | connection "ruta-casa-cultura-taller" is planned and not passable yet |

## How to reproduce

```sh
node tools/world-content/src/cli.mjs validate
```
