# Fuente única de verdad territorial — comparación y decisión

**Fecha:** 2026-12-10
**Alcance:** catálogo administrativo nacional de #43 frente al paquete
`@nemesis/territory` de #44 (`feature/frontend-progressive-development`).

## 1. Las dos representaciones

| Dimensión | #43 — `tools/world-content` | #44 — `packages/territory` |
| --- | --- | --- |
| Origen de datos | `tools/world-content/reference/cuba-administrative/cuba-administrative.json`, validado por esquema | `catalogData.ts`, generado a partir del mismo catálogo (su comentario lo declara) |
| Formato de salida | `nemesis.territory-client/1` en JSON | objeto TypeScript `TERRITORY_DATA` |
| Tipos | Validación en runtime + `@nemesis/domain` | tipos TypeScript propios (`TerritoryRecord`, `TerritoryFicha`) |
| Ids | 184 (incluye país) | 184 (incluye país); `src-onei-dpa` es un id de fuente, no un territorio |
| Jerarquía | `parentId` y consultas del servicio | `parentId`, `childrenByParent` |
| Códigos | `administrativeCode` | iguales |
| Descripciones | `description` + `nameNote` | iguales |
| Hash | `contentHash` | `contentHash` copiado |
| Escenas | paquete `playable-scenes` con hash | `sceneLinks.ts` mantenido a mano (un enlace) |
| Origen | lista cerrada de 16 + FK PostgreSQL | no hay contrato de escritura; usa el catálogo |
| Servidor | no consume el paquete web | la API de #44 usa `@nemesis/territory` |

## 2. Verificación de paridad ejecutada

`node tools/territory-parity/check.mjs --against <catalogData.ts de #44>`:

- ids canónicos: **184**
- ids del catálogo consumidor: **184**
- faltantes: **0**
- sobrantes: **0**
- hash: **coincide** (`f2b59924…1547`)

Conclusión: hoy no hay divergencia de datos. El riesgo es de mantenimiento: dos
archivos generados y un `sceneLinks.ts` manual pueden separarse en la próxima
actualización.

## 3. Decisión

**La fuente canónica es el pipeline de `tools/world-content`.** No se elige por
comodidad: es el único que valida el catálogo con esquema, calcula el hash,
comprueba conteos y exporta un artefacto reproducible. `packages/territory` es un
consumidor útil, pero no debe ser la autoridad.

Consecuencias:

1. El JSON `apps/web/src/territory/data/cuba-territories.json` sigue siendo el
   artefacto cliente generado.
2. `packages/domain/src/territory-catalog.generated.ts` se genera desde ese JSON
   con `tools/world-content/src/territory-ids-gen.mjs`; el dominio no mantiene
   una lista a mano.
3. #44 debe sustituir su `catalogData.ts` por una importación del paquete
   compartido o por un archivo generado en su build. No se modifica su rama en
   esta pasada; el cambio se documenta para cuando se autorice la integración.
4. `sceneLinks.ts` de #44 debe derivarse del paquete `playable-scenes` (o de un
   adaptador), no mantenerse a mano.
5. `npm run territory:parity` comprueba la paridad cuando el catálogo consumidor
   está presente; en CI de #43 no falla si #44 aún no está integrado.

## 4. Contrato de origen

El origen del personaje no se amplía: sigue siendo la lista cerrada de 16 y la
FK `origin_territory_reference`. El catálogo de contenido sí admite provincias,
municipio especial y municipios. Son dos tipos y dos validaciones distintas:

- `OriginTerritoryId` — 16 ids, escritura única e inmutable.
- `ContentTerritoryId` — 183 ids administrativos (sin el nodo país), solo para
  referenciar contenido.

Un municipio puede ser `ContentTerritoryId`; nunca `OriginTerritoryId`.
