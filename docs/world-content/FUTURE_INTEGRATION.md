# Integración futura (no implementada en esta misión)

Esta misión **no** conecta el catálogo a la base de datos, al servidor ni al
motor. Lo que sigue es el plan de conexión, escrito para que otro agente pueda
hacerlo sin modificar los internals del registro.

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
| Integración Phaser real | **no implementada** (fuera de alcance) |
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
