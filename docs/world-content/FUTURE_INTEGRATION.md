# Integración futura (parcialmente implementada)

**Actualización 2026-12-09:** el cliente web ya consume el catálogo mediante un
paquete estático validado en la construcción, con explorador, fichas, estados de
disponibilidad y una escena piloto configurable. El detalle y la evidencia están
en [CLIENT_INTEGRATION.md](CLIENT_INTEGRATION.md).

Esta misión **no** conecta el catálogo a la base de datos ni modifica el
servidor. Lo que sigue es el plan de conexión, escrito para que otro agente
pueda hacerlo sin modificar los internals del registro.

## 1. Camino previsto

```text
data/camaguey-demo/*.json
        │  (build / carga)
        ▼
World Content Registry (este paquete)
        │  contentHash + registros validados
        ├──────────────► backend: tabla/colección de contenido de solo lectura
        └──────────────► Phaser: escenas, colisiones, portales, puntos de interacción
```

Los tres consumidores leen el **mismo** bundle validado. Nadie reimplementa la
jerarquía ni el grafo.

## 2. Fase A — Empaquetado (fuera de este módulo)

1. `node tools/world-content/src/cli.mjs export --out dist/world/camaguey-demo.bundle.json`
   (solo escribe si el catálogo es válido).
2. Guardar `contentHash` junto al bundle.
3. En el backend, cargar el bundle al arrancar o sembrarlo en una migración
   **separada** (esta misión no toca `db/migrations`). El contenido es de solo
   lectura para el juego.

## 3. Fase B — Backend

- Servicio `WorldContentService` construido una vez con `createWorldService`.
- Endpoints de lectura: localización, jerarquía, dimensiones de escena, entradas
  y salidas, conexiones, rutas, metadatos de edificio, referencias de contenido.
- Los sistemas existentes (energía, hambre, siesta, reloj, inventario,
  movimiento, NPC, misiones, social, economía) **resuelven** el lugar por `id` y
  piden al registro solo lo que es geografía. No se duplica aquí.
- Validación al arrancar: si `contentHash` no coincide con el esperado, el
  servicio no arranca (contenido desactualizado).

## 4. Fase C — Phaser

- `preload`: el bundle ya está en memoria; no hay imágenes en este paquete.
- El servicio se construye **solo** con un catálogo validado:
  `createWorldService(await loadValidatedCatalog(ruta))`. Pasar un bundle crudo
  lanza `UNVALIDATED_CATALOG`.
- Para navegar use `getNeighbours` (salidas transitables) y `findPath`; una calle
  de un solo sentido no se recorre al revés. `getUndirectedNeighbours` existe
  solo para diagnóstico de conectividad.
- `create`: por cada escena, recorrer `layers` en orden de `z`:
  - `walkable` → zonas de movimiento;
  - `blocked` → colisión;
  - `building` → huellas de edificios;
  - `gateway` → sensores de transición con `metadata.portalId`;
  - `interaction-point` → zonas interactivas enlazadas a un `locationId`.
- Conversión: `worldToScene` para posicionar, `resolvePosition(...).pixels` para
  el render. No se guardan píxeles en el catálogo.
- Portales: al cruzar una pasarela, buscar la conexión `portal` con ese
  `portalId` en `getSceneConnections(sceneId)` y cargar la escena destino por su
  `toSceneId`, colocando al actor en la pasarela lejana.
- Movimiento: el motor decide. El registro solo dice qué es transitable.

Ejemplo de pseudocódigo (no es código de producción):

```js
const scene = world.getSceneDimensions(sceneId);
for (const gateway of world.getSceneEntrances(sceneId)) {
  const portal = world.getSceneConnections(sceneId).find((p) => p.portalId === gateway.portalId);
  if (portal) registerPortalZone(gateway, portal);
}
```

## 5. Fase D — Recursos gráficos

- `assets.json` solo contiene ids y estado. Cuando el propietario apruebe arte,
  los archivos irán a la carpeta de assets del juego, no a este paquete.
- Ningún recurso se marca `approved` desde un agente. `ASSET_REVIEW_PENDING`
  seguirá apareciendo como pendiente hasta la revisión del propietario.
- No se integran los recursos de la PR #2 en esta misión.

## 6. Qué falta antes de conectar

| Dependencia | Estado |
| --- | --- |
| Aprobación del propietario de la fase de implementación del motor | pendiente |
| Catálogo validado y versionado | hecho (`schemaVersion` 2, contrato 2.0.0) |
| Paquete de referencia administrativa de Cuba | hecho: `reference/cuba-administrative/` (184 unidades, sin geometría) |
| Migración de contenido en el backend | **no implementada** (fuera de alcance) |
| Paquete territorial estático para el cliente | hecho: `apps/web/src/territory/data/cuba-territories.json` (184 registros, hash reproducible) |
| Explorador, fichas y estados de disponibilidad | hecho: app «País» del teléfono |
| Plantillas de escena y prefabs compartidos | hecho: `apps/web/src/game/territory/`; el barrio piloto ya se dibuja desde el config |
| Integración Phaser de escenas nuevas por municipio | **no implementada** (sin geometría ni escenas por municipio) |
| Recursos gráficos aprobados | bloqueado por revisión del propietario |
| Datos geográficos oficiales | no usados; ver `CUBAN_GEOGRAPHY_SOURCES.md` |

## 7. Riesgos a vigilar

- **Duplicación de reglas**: si el backend revalida jerarquías con su propia
  tabla, aparecerán divergencias. Debe consumir los contratos.
- **Coordenadas**: mezclar píxeles y unidades de mundo rompe la conversión. El
  catálogo no guarda píxeles por diseño.
- **Ciclos**: un atajo nuevo puede cerrar un ciclo que el catálogo prohíbe;
  `validate` lo detectará antes de exportar.
- **Escala**: el benchmark reproducible (`reports/benchmark.md`) mide fases
  separadas para 250, 2 000 y 10 000 localizaciones. La validación de 10 000
  tarda ~0,57 s y el hash ~0,18 s en la máquina de referencia; la carga en el
  navegador debe medirse aparte.
- **Inmutabilidad**: no guarde referencias a objetos devueltos por el servicio
  esperando que se actualicen; cada consulta devuelve una copia nueva.

## Three-layer model (reference / spatial / playable)

The World Content Registry deliberately keeps three independent states:

1. **Administrative reference** — provinces, municipalities, special municipalities, codes,
   parents, sources. It is data, not geometry: a municipality can exist here without any scene.
2. **Spatial / geographic content** — geometry, bounds, scenes, portals, coordinates.
3. **Playable content** — identities, territories, scenes, traversable connections, approved
   assets, access rules, navigation tests.

A place present in layer 1 is **not** automatically in layer 2 or 3. A place with geometry is
**not** automatically playable. Promoting a record across layers is an explicit authoring step
and must be validated; the registry never invents geometries, scenes or assets.

## Integration proposal with the NÉMESIS CUBA backend (no production changes)

This is a proposal only. No kernel, social, chat or ledger service is modified.

- **Contracts:** consumers import `loadValidatedCatalog` + `createWorldService` from
  `tools/world-content/src/index.mjs`. The service is the only supported read surface.
- **Identifiers:** world ids (`worldId`), location ids and scene ids are stable strings. The
  administrative reference uses `administrativeCode` separately; it is never used as an id.
  The source of truth for territory is the catalog, never the editable `city`/`province`
  fields of a user profile.
- **World ids:** a playable catalog declares one or more worlds; reference catalogs use
  `worldId: null` and `catalogRole: 'reference'`.
- **Catalog versioning:** `schemaVersion` (1 or 2) and `contentVersion` (semver) travel with
  the bundle. `contentHash` (SHA-256 of the normalized bundle) identifies an immutable
  snapshot. Consumers should store the hash they loaded and compare on update.
- **Loading strategy:** load once at boot via `loadValidatedCatalog(path)`, build one
  `createWorldService`, share it. Re-validation on every request is not required.
- **Persistence:** the catalog is read-only reference data. Persist only the loaded hash and
  the chosen catalog path/version; do not persist derived graph state.
- **Cache:** the service memoises graph findings and shortest paths internally; keep a single
  instance per process. For multi-process deployments, each process loads its own instance
  from the same file.
- **Catalog update:** replace the file, re-run `validate --strict`, rebuild/restart. Compare
  `contentHash`; on mismatch, reload. Never mutate a loaded service in place.
- **Compatibility:** schema v1 bundles remain readable and are flagged `SCHEMA_VERSION_LEGACY`
  (pending). Export (re-export) upgrades them to v2. Unknown schema versions are rejected.
- **Backend boundaries:** no migrations are introduced; D1/R2 or any store may hold the file
  bytes, but validation runs in the Worker before use. Secrets and credentials stay out of
  the catalog.
