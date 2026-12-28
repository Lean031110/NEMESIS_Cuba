# Metabolismo, alimentación y trabajador

**Fecha:** 2026-12-09.
**Alcance:** necesidades persistentes del personaje, consumo real de alimentos
del inventario y desgaste automático por lotes, sin depender de que el jugador
abra el teléfono.

Este documento distingue explícitamente **implementado**, **probado**,
**parcial** y **pendiente**.

## 1. Necesidades y contrato

El personaje tiene una fila en `game_character_life` con:

| Campo | Significado | Rango |
|---|---|---|
| `energy` | Energía disponible | 0–100 |
| `hunger` | **Saciedad**; `100` = saciado. Disminuye con el tiempo activo | 0–100 |
| `mood` | Estado general derivado de energía y saciedad | texto |
| `siesta_started_ms` / `siesta_ends_ms` | Ventana de siesta real | enteros |
| `time_offset_ms` | Tiempo real excluido del mundo por siestas | entero |
| `last_applied_ms` | Punto de control del metabolismo | entero |
| `version` | Versión optimista de la fila | entero |

Reglas puras en `packages/domain/src/life.ts`:

- `DEFAULT_ENERGY_DECAY_PER_HOUR = 3`.
- `DEFAULT_SATIETY_DECAY_PER_HOUR = 4` (se **resta** de la saciedad).
  `DEFAULT_HUNGER_GAIN_PER_HOUR` queda como alias obsoleto.
- Límites documentados: `MAX_ENERGY_DECAY_PER_HOUR = 20`,
  `MAX_SATIETY_DECAY_PER_HOUR = 20`. El servidor no acepta tasas del cliente.
- `LOW_STAT_THRESHOLD = 25` para los estados visuales de aviso.
- `SIESTA_DURATION_MS = 30_000` y `SIESTA_ENERGY_RECOVERY = 25`.

La función
`advanceLife(state, siesta, lastAppliedMs, nowMs, timeOffsetMs, siestaWorldStartMs, rates)`
es pura y determinista: recibe instantes explícitos, no lee `Date.now()` ni
escribe en PostgreSQL. `clampStat` garantiza 0–100.

## 2. Autoridad temporal

El metabolismo se calcula con el **tiempo autoritativo del servidor** y el
**reloj persistente del mundo** (`game_world_clock`). La ruta HTTP obtiene
`now()` en el servidor; el navegador no envía su reloj. `LifeStore` usa
`characterWorldTimeAt` para descontar la ventana de siesta y `worldTimeAt`
para registrar el inicio de la siesta en tiempo de mundo.

La siesta mantiene su regla actual:

- dura 30 segundos reales;
- recupera 25 puntos de energía una sola vez;
- durante ella no avanza el **tiempo de mundo del personaje** y no se aplica
  desgaste; el reloj global no se detiene para el resto de jugadores, se
  compensa con `time_offset_ms`;
- la recuperación no se duplica tras reiniciar ni por consultas repetidas,
  porque el estado (`siesta_started_ms`, `siesta_ends_ms`, `time_offset_ms`,
  `last_applied_ms`, `version`) se persiste en la misma fila.

## 3. Alimentación con inventario real

Tablas nuevas de la migración aditiva `db/migrations/0023_metabolism_food.sql`:

- `game_food_effect (world_id, product_id)` — efecto del **catálogo base** por
  unidad. Se siembra desde `BASE_FOOD_CATALOG` en `@nemesis/domain` con
  `LifeStore.ensureFoodCatalog`, y solo para productos que ya existen en
  `economy_state_product`. Un producto sin fila aquí **no es comestible**.
  La migración `0024_food_catalog_base.sql` marca como base (`test_only =
  false`) los cuatro alimentos ya sembrados: pan, arroz, frijol y aceite.
- `game_food_consumption` — recibo idempotente y auditable. La clave primaria
  `(world_id, character_id, idempotency_key)` serializa dos peticiones iguales;
  `request_hash` detecta la reutilización de una clave con otro contenido.
- Índice `game_character_life_due_idx (world_id, last_applied_ms)` para que el
  trabajador recorra solo los personajes atrasados.

Productos con efecto en el catálogo base actual: `pan`, `arroz`, `frijol` y
`aceite`. Productos como `jabon` o `papel-higienico` no tienen fila y devuelven
`409 product_not_edible`. No se inventan efectos para otros productos del
catálogo estatal.

`POST /worlds/:worldId/players/me/eat` ejecuta, en **una sola transacción**:

1. deriva el personaje de la sesión autenticada (nunca de `characterId`);
2. valida `productId`, `units` (1–20) y la clave de idempotencia;
3. comprueba que el producto existe, está activo y tiene efecto alimenticio;
4. bloquea la fila de vida con `FOR UPDATE`;
5. verifica las unidades poseídas y descuenta el inventario con
   `UPDATE ... WHERE units >= $n` (sin carreras);
6. aplica saciedad y energía acotadas;
7. escribe el recibo `committed` con el resultado y la auditoría
   (`game.life.eat`);
8. devuelve vida e inventario actualizados.

Si cualquier paso falla, `ROLLBACK` deja intactos alimento y vida. Repetir la
misma clave devuelve el recibo con `replayed: true` sin descontar de nuevo, junto
con la vida y el inventario **actuales**, no una copia congelada del primer
resultado.

Contrato HTTP: `docs/api/METABOLISM_OPENAPI.yaml`.

## 4. Trabajador por lotes

`LifeStore.processMetabolism(worldId, nowMs, { batchSize, minAgeMs })`:

- procesa personajes **desconectados**; no requiere una petición del jugador;
- lee candidatos con
  `WHERE world_id = $1 AND last_applied_ms < $2 ORDER BY last_applied_ms LIMIT $3`,
  apoyado por `game_character_life_due_idx`, sin barrer toda la tabla;
- bloquea cada fila con `FOR UPDATE SKIP LOCKED`, de modo que dos trabajadores
  no procesan el mismo personaje;
- usa `last_applied_ms` como punto de control: no aplica dos veces el mismo
  intervalo y recupera el tiempo de una interrupción; el corte es estricto
  (`<`) para que una fila ya procesada en `nowMs` no vuelva a ocupar el lote;
- una transacción por personaje, para no mantener bloqueos largos ni frenar la
  economía o los NPC;
- devuelve `{ scanned, processed, skipped, errors, lagMs }`.

El trabajador (`services/worker/src/main.ts`) usa un **pool separado** de dos
conexiones para el metabolismo, con su propio intervalo. Variables:

| Variable | Por defecto | Límites |
|---|---:|---|
| `METABOLISM_ENABLED` | `true` | booleano |
| `METABOLISM_BATCH` | `100` | 1–1.000 |
| `METABOLISM_INTERVAL_MS` | `10.000` | 1.000–86.400.000 |
| `METABOLISM_MIN_AGE_MS` | `60.000` | 0–86.400.000 |
| `METABOLISM_SEED_INTERVAL_MS` | `300.000` | 60.000–86.400.000 |
| `METABOLISM_ENERGY_DECAY_PER_HOUR` | `3` | 0–20 |
| `METABOLISM_SATIETY_DECAY_PER_HOUR` | `4` | 0–20 |

`METABOLISM_HUNGER_GAIN_PER_HOUR` se acepta como alias obsoleto si no está
definida la variable canónica. Ambas tasas se acotan en el dominio; el cliente
nunca las envía.

Cada pasada registra `metabolism.batch` con `scanned`, `processed`, `skipped`,
`errors` y `lagMs`; los fallos se registran como `metabolism.batch_failed`. La
siembra periódica (`ensureLifeRows`) crea la vida de quien nunca abrió la app.

## 5. Rendimiento medido

`npm run bench:metabolism` (PostgreSQL 17 local, un trabajador, lote 500,
`last_applied_ms` retrasado 5 min, personajes desconectados):

| Personajes | Lotes | Procesados | Tiempo | Personajes/s | Consultas | Consultas/personaje | RSS antes→después | Heap |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 2 | 100 | 104 ms | 957,3 | 406 | 4,06 | 74→78 MB | 10 MB |
| 1.000 | 3 | 1.000 | 691 ms | 1.446,7 | 4.009 | 4,01 | 79→90 MB | 17 MB |
| 10.000 | 21 | 10.000 | 6.125 ms | 1.632,8 | 40.063 | 4,01 | 90→142 MB | 33 MB |

`lagMs` reportado por el lote es la antigüedad del atraso sembrado (≈300 s),
no la espera real de la cola. Con lote 500 y ≈1.800 personajes/s, el último de
10.000 tarda ≈6,1 s en drenarse en esta máquina. **Esto no demuestra 10.000
usuarios simultáneos**; mide el procesamiento por lotes de registros
desconectados en el contenedor de CI. La medición es reproducible con
`npm run bench:metabolism` y puede variar según CPU, disco y PostgreSQL.

## 6. Estado

- **Implementado:** dominio puro, migración aditiva, inventario real, consumo
  atómico e idempotente, API autenticada con CSRF/origen, trabajador por lotes
  con pool separado, teléfono (Inicio e Inventario) y HUD del barrio.
- **Probado:** 19 pruebas de dominio; 80 pruebas de `tools/game-core/run.mjs`
  contra PostgreSQL real (incluye concurrencia, idempotencia, reinicio,
  trabajadores competidores, recuperación y aislamiento); pruebas de API y web
  (incluido el reintento con la misma clave tras un fallo de red); E2E en
  360×640, 768×1024 y 1280×720; y el benchmark anterior.
- **Parcial:** el catálogo base cubre los cuatro alimentos que ya existen en el
  catálogo estatal (pan, arroz, frijol, aceite); no hay nutrición clínica ni
  recetas. Ampliarlo con productos nuevos exige una versión nueva de la regla
  económica y su migración, porque `economy_world_bootstrap` fija el checksum.
  El HUD y las apps muestran los indicadores, pero no hay animaciones de hambre.
- **Pendiente (fuera de esta misión):** enfermedades, hospitales, instituciones,
  economía NPC, producción empresarial, mapa nacional, multitud de barrios, IA
  generativa, bus WebSocket distribuido y monetización.
