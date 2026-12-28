# Metabolismo, alimentación y trabajador

**Fecha:** 2026-12-09.
**Alcance:** necesidades persistentes del personaje, consumo real de alimentos
del inventario y desgaste automático por lotes, sin depender de que el jugador
abra el teléfono.

Este documento distingue explícitamente **implementado**, **probado**,
**parcial** y **pendiente**.

## 1. Necesidades y contrato

El personaje tiene una fila en `game_character_life` con:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3111e6c7f27f31d2161e84948613d6903209a6c1f36839097686c3f6c9c08d13 -->

| Campo | Significado | Rango |
|---|---|---|
| `energy` | Energía disponible | 0–100 |
| `hunger` | **Saciedad**; `100` = saciado. Disminuye con el tiempo activo | 0–100 |
| `mood` | Estado general derivado de energía y saciedad | texto |
| `siesta_started_ms` / `siesta_ends_ms` | Ventana de siesta real | enteros |
| `time_offset_ms` | Tiempo que avanzó el mundo durante las siestas; no incluye las pausas del mundo | entero |
| `last_applied_ms` | Punto de control del metabolismo | entero |
| `version` | Versión optimista de la fila | entero |

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:6e817bd136951cb8fb8b59f225384bf1301207816cfceb46dddfa2c61f3d53f0 -->

Tablas nuevas de la migración aditiva `db/migrations/0027_metabolism_food.sql`:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bf17c0b644e87e3189a103472f91d4007c839d7e71973cd675f5a5874569aded -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9ede65fd99320452adf64dd228e6ae06e28a93b863f4f42d08e101404c10d237 -->

- `0028_food_catalog_base.sql` instala pan, arroz, frijol y aceite en el mundo por defecto y los mundos existentes. PostgreSQL crea el efecto al insertar un SKU conocido en `game_food_default`. Tanto API como worker leen el efecto persistido del mundo; el reinicio no restablece precios, stock ni efectos personalizados.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->
- `game_food_consumption` — recibo idempotente y auditable. La clave primaria
  `(world_id, character_id, idempotency_key)` serializa dos peticiones iguales;
  `request_hash` detecta la reutilización de una clave con otro contenido.
- Índice `game_character_life_due_idx (world_id, last_applied_ms)` para que el
  trabajador recorra solo los personajes atrasados.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1eae8a24197208ac1f04e34e01ebf31722bb23f7a81005556286ad038184f346 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ce3c254546f822a47da0c436441804efd8a1454cb8a672682453bc1191ebead4 -->

0028 añade los productos base que falten y crea efectos únicamente para los SKU conocidos de `game_food_default`. Conserva filas, precios, existencias y efectos existentes. Antes de migrar desde 0026/0027, aislar el tráfico, verificar las siestas y ejecutar [la consulta previa del catálogo](../../tools/migrations/food-preflight.sql). Devuelve cuatro filas por mundo: incluye `nemesis-cuba` aunque esté vacío, los mundos con personajes y los que ya tienen algún producto. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:68e45ecfb3b249e509000d35bc782d6ce5e43622235323c5e74f2347761c9c0c -->

Para cada SKU muestra si falta y compara nombre, categoría, unidad, precio, existencias, reposición, máximo por comprador y estado activo de la semilla con el catálogo persistido. También muestra la marca de bootstrap si existe.

<!-- /coderabbit-ai-generated:v1 -->

Comparar cada fila con las reglas operativas de ese mundo. <!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:797faf2efa304c2ebdfdcee7aaa21817bf7a61ef5a6925e55b48e82434c0f25f -->

Si falta un producto y cualquier campo de la semilla (incluso sólo el máximo por comprador) no coincide con sus reglas,

<!-- /coderabbit-ai-generated:v1 --> inicializar con `EconomyStore.bootstrap(worldId)` y las reglas autorizadas **antes de aplicar 0028**. Volver a ejecutar la consulta y verificar precios, existencias y marca. Si el bootstrap existente es incompleto, falla o deja un SKU incompatible, detener el corte e investigar; no completar ni corregir datos a mano. Si 0028 ya se aplicó, el precio no prueba su procedencia: no sobrescribir filas existentes.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:010193bc0ec8bc039fdc0f5a0e71cd2dde5e6e80969427a70b928a7a35c1c65f -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0638fa5e326e5c7b65d7ea271c78fdd655b5a236881b9fe13429aeeaad0664ef -->

Si cualquier paso falla, el rollback deja intactos alimento y vida. Repetir la misma clave devuelve el recibo con `replayed: true` sin descontar de nuevo. El servidor devuelve vida e inventario actuales si puede refrescarlos. Si no puede refrescarse el estado actual (por ejemplo, por política o por tiempo de espera agotado), `snapshotSource: committed_receipt` indica que vida, inventario y reloj corresponden al consumo confirmado; no usarlos como existencias actuales.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Contrato HTTP: `docs/api/METABOLISM_OPENAPI.yaml`.

## 4. Trabajador por lotes

`LifeStore.processMetabolism(worldId, nowMs, { batchSize, minAgeMs })`:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:43862cca48aae4728e3cc3119016bcb04e6f8f940caed9dffe14c8b50e448804 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:3d90f56dbd7ac8334e3083a14bdded9910d78f93ac805a09de689861b1218ed7 -->

- procesa personajes **desconectados**; no requiere una petición del jugador;
- lee candidatos por antigüedad; a igualdad de checkpoint elige una fila desbloqueada con
  `WHERE world_id = $1 AND last_applied_ms < $2 ORDER BY last_applied_ms LIMIT 1 FOR UPDATE SKIP LOCKED`,
  apoyado por `game_character_life_due_idx`, sin barrer toda la tabla;
- bloquea cada fila con `FOR UPDATE SKIP LOCKED`, de modo que dos trabajadores
  no procesan el mismo personaje;
- usa `last_applied_ms` como punto de control: no aplica dos veces el mismo
  intervalo y recupera el tiempo de una interrupción; el corte es estricto
  (`<`) para que una fila ya procesada en `nowMs` no vuelva a ocupar el lote;
- una transacción por personaje, para no mantener bloqueos largos ni frenar la
  economía o los NPC;
- devuelve `{ scanned, processed, skipped, errors, lagMs }`.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:0db6a03f2ee6c7b68d8b590c9daf470cf9a15db1d439d003f8f14493f5e3e316 -->

`METABOLISM_HUNGER_GAIN_PER_HOUR` se acepta como alias obsoleto si no está
definida la variable canónica. Ambas tasas se acotan en el dominio; el cliente
nunca las envía.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:54c9baedaffa03d9bf68b27b0f1bdb08ee967d65226c5d18f4170377e0071b13 -->

API y worker leen el ajuste persistente de **la base**, `nemesis.metabolism_rates`. Su valor es un objeto JSON: cada clave es un mundo y cada valor es el par [energía, saciedad] por hora. El mundo sin entrada usa 3/4. Ejemplo de configuración por el propietario de una base desechable: `ALTER DATABASE laboratorio SET nemesis.metabolism_rates TO '{"mundo-de-prueba":[1,1]}';`. Los ajustes de sesión o de rol no sustituyen esta política. Un valor fuera de rango o una tasa de entorno no predeterminada incompatible impiden escribir el checkpoint.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4e51269ef245599f9afce44ffe0b012f3c3a62d702967df5ab6cb70cb684e11d -->

Antes de actualizar un mundo con tasas propias, aislar el tráfico y detener los escritores; registrar sus tasas vigentes en el ajuste de la base antes de devolver tráfico. Para cambiar las tasas, liquidar primero los intervalos anteriores con la política vigente. Guardar el ajuste completo en la copia de recuperación. La secuencia consolidada utiliza 0027–0029 para metabolismo, alimentos e instituciones, `0030_economy_production.sql` para OMEGA y `0031_mission_windows.sql` para misiones. La fase experimental de NPC no tiene versión reservada. Si una copia contiene una versión experimental incompatible, detener la actualización, conservar el manifiesto original y conciliar los datos mediante una migración aditiva. No borrar filas ni alterar checksums. Véase el [procedimiento de migración](../../db/migrations/README.md).

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

Cada pasada registra `metabolism.batch` con `scanned`, `processed`, `skipped`,
`errors` y `lagMs`; los fallos se registran como `metabolism.batch_failed`. La
siembra periódica (`ensureLifeRows`) crea la vida de quien nunca abrió la app.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1d55ebac033f186856cc0df70a3c7cd937b977245a8ddf266139407baa86c063 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:aadfbf1c30e5ee6201547844df8ea67922aa8f6983895723cc85b293f43639c3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ef173627e1ca16aa0fa50134b00fc35101fce65b4d7eb592d3673a7fa50d51b2 -->

## Primera instalación con reglas económicas propias

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:92afd5571d3263f9cd46cde70b79b7108fbc887ee859fd083c733e19758c92be -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:e9c10a30810f4b13db6263f4aecab68084ddd907c3ea393ca3316b7e42b78b45 -->

Antes de arrancar Compose, Render, el API o el worker sobre la base nueva y aislada, ejecutar `node packages/runtime/dist/migrate-cli.js --prepare-food-bootstrap` con la conexión directa del migrador y el manifiesto completo. Este modo aplica los archivos originales hasta 0027 y rechaza una base que ya pasó 0028. Inicializar con `EconomyStore.bootstrap('nemesis-cuba')` y el mismo conjunto de reglas autorizado que usará el servicio; comprobar precio, límite por comprador, existencias y marca con el preflight. Entonces completar explícitamente dentro de la ventana aislada con `node packages/runtime/dist/migrate-cli.js --apply` y verificar readiness antes de habilitar escritores. No ejecutar el arranque automático entre los dos pasos. La instalación ordinaria con catálogo predeterminado puede continuar en un solo paso. <!-- coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c032f8199c1b18b0ac18627438d3faadc2b8fcf34fd7c4f1875cea4b329bd84f -->

Si la base ya tiene productos, no sobrescribirlos para aceptar una política distinta.

Si la primera preparación se interrumpe antes de 0027, comprobar los checksums y demostrar que la base nueva ha permanecido aislada desde su creación, sin API, worker ni escrituras de juego. Solo en esa ventana de mantenimiento ejecutar `node packages/runtime/dist/migrate-cli.js --prepare-food-bootstrap --resume-isolated-food-bootstrap`: reanuda el prefijo original sin llegar a 0028. Continuar con el bootstrap personalizado y las verificaciones anteriores. Si no se puede demostrar el aislamiento o falta historial, detenerse; no usar esta opción para el arranque automático ni para reconstruir datos.

<!-- /coderabbit-ai-generated:v1 -->

## Corte de 0026 a 0027

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bdc8968a0ee5df409d18daa674d6f362868ed955822883dc77ec628dd273666a -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:bddc311526d99a0b0890525de483760f2bcdd3275f8a952368c9dd439f0e3901 -->

Aislar el tráfico y detener todos los procesos capaces de liquidar siestas o modificar el reloj, incluidos los workers. Obtener una copia consistente y enumerar todas las filas con `siesta_started_ms IS NOT NULL`, también las de jugadores desconectados. Una lectura de vida en 0026 puede modificar la fila: empezar por una inspección SQL de solo lectura.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:9e377583104b7bb0e45a08c39e6acdafd8396036d7a0d783a8e6038ff2f64db0 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5141c4e70ce977248cc7e13df18700707fa8cd78ce08c286d29682f86a294dd9 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:47e129856734e45951fde7641ccaf82de332e6af775107bf2d8cf44780d32836 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5345797517f6c910132768d8ef702c0702b1e0571f9b8a365d5e0a46b631d775 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:820ed35022633234acff0c00b7f43ba5cb4287e8a5d60c363e5e45e219d2a1ce -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:5a5c83545806af8c437a52be20ae79cecd5883561d6e275e232a46ab5b0fdc87 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:72d2c81388b26e4ed560621cbd71cfe6efc2633e08d4d7f5a26447653ca23477 -->

El arranque propuesto de Render y el servicio `migrate` de Compose usan `--service-start`: solo admiten el historial completo y compatible. También después de preparar el catálogo en 0027 se requiere completar la actualización explícita. Antes de 0031 aislar todos los escritores anteriores, incluso los de 0030, investigar el historial y ejecutar el control de cambio de escritores descrito abajo. La versión 0031 marca aquí el relevo de procesos, no modifica el reloj. El bloqueo del migrador no detiene a un proceso antiguo. Impedir que los escritores de 0026 se reconecten y aplicar el migrador explícito con `--apply` sólo desde la ventana aislada. Si el checksum de una migración ya aplicada no corresponde al manifiesto, detenerse y conservar ambos para diagnóstico; no reemplazar el archivo ni editar el historial. Una discrepancia entre el reloj y su pausa abierta detiene las nuevas liquidaciones, pero esa comprobación no puede reconstruir una pausa cerrada que nunca se registró. Si una instalación nueva se interrumpe después de confirmar un archivo y antes de 0027, el siguiente arranque también se detiene. Ese esquema parcial no demuestra que nunca haya tenido escritores antiguos. No resetear la base. Si se necesita un catálogo personalizado y el proceso se interrumpió antes de 0027, no ejecutar `--apply`: verificar el historial y demostrar aislamiento continuo antes de usar `--prepare-food-bootstrap --resume-isolated-food-bootstrap`. Detenerse en 0027, instalar y verificar el catálogo autorizado antes de permitir 0028. Sin evidencia suficiente, detener el corte. En Compose, solo para una base local desechable y aislada con catálogo predeterminado o con el catálogo autorizado ya verificado en 0027, ejecutar `docker compose run --rm -e MIGRATION_DATABASE_URL=postgres://nemesis:nemesis_local@postgres:5432/nemesis_cuba migrate node packages/runtime/dist/migrate-cli.js --apply`. En todos los entornos se exige conexión directa de mantenimiento.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:234a367fd9df226d3ba785504046d110af011fda3b0598b4fb55a7877ed64bf0 -->

**Cambio de escritores, incluso sobre 0030.** Revisar qué versiones escribieron en la base desde el inicio de cada siesta pendiente. Si alguna no registraba todas las pausas o se desconoce su procedencia, aislar el tráfico, impedir la reconexión de los escritores anteriores y obtener una copia verificable. Antes de admitir al nuevo runtime, ejecutar `psql -X -v ON_ERROR_STOP=1 -f tools/migrations/check-clock-handoff.sql` con una conexión de solo lectura al esquema ya migrado. Exigir salida cero y mantener el aislamiento hasta completar el relevo. Este control operativo no se ejecuta en cada reinicio ordinario: una siesta legítima puede sobrevivir al reinicio de escritores compatibles. El manifiesto y `--service-start` por sí solos no certifican el historial.

Si falla el control, detener el relevo. No cerrar pausas ni liquidar siestas automáticamente. Aplicar el criterio de reconstrucción siguiente también al escritor anterior de 0030: contrastar su cálculo real en una copia con los intervalos acreditados. Si falta evidencia, conservar la copia y las filas originales y exigir una recuperación revisada. Repetir la comprobación después de la conciliación.

0026 no conservaba las pausas cerradas. Para cada siesta pendiente, reconstruir con evidencia externa completa y fiable qué intervalos del mundo estuvieron en marcha entre su inicio y su fin. Contar solo el solapamiento con esa ventana, incluida cualquier pausa que ya estuviera abierta al inicio. Si falta el estado inicial o algún intervalo, **detener la actualización sin modificar la fila**. El reloj actual y la mera espera de 30 segundos no prueban el historial.

<!-- /coderabbit-ai-generated:v1 -->

Con un instante fijo posterior al fin, comparar ese tiempo demostrado con el incremento que calcularía 0026: la diferencia entre el reloj del mundo en ese instante y el reloj guardado al inicio, limitada a entre cero y la duración de la siesta. Ensayar primero en la copia con el mismo instante. Solo si coinciden para todas las filas, ejecutar bajo el mismo bloqueo operativo `GameStore.getLife(worldId, characterId, nowMs)` de 0026 con ese instante y verificar los offsets y que no quede ninguna siesta pendiente. Si difieren, parar y preparar una recuperación específica revisada; no borrar campos ni corregir offsets a mano. La migración 0027 rechaza las filas pendientes y revierte la transacción.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:465ce6af2c72c7a6965c7fadca18234793af61e98de9dda5854a91a0ba852d88 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:1c682ba06c10965911a89f3a7eabdf7c837caa57ed57fe5fff1598e37cf2e996 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:97ef29c5aa3631d2b11720d0400bff4700887e871e01d72c98e39805cd4ab3a5 -->

Para revertir la aplicación mediante otra PR, conservar el manifiesto y todos los archivos de migración aplicados, incluidos 0027–0029. Conservar también los escritores del historial de pausas y los lectores que liquidan las siestas usando ese historial. Si se necesita retirar esos lectores, impedir nuevas siestas y cambios de reloj y liquidar primero **todas** las pendientes con el runtime nuevo; verificar los offsets y el recuento cero antes del cambio. No reactivar siestas sobre un lector antiguo que no respete los intervalos. No mezclar versiones. Ensayar readiness, pausa, reanudación y liquidación tardía sobre una copia desechable antes de devolver tráfico. Conservar también el escritor de vida que consulta la política de metabolismo de la base. Antes de una reversión, contrastar las tasas y el avance de un intervalo de prueba en una copia de cada mundo personalizado. Si el reemplazo solo usa los valores predeterminados, mantener bloqueados los escritores de vida, incluidas las lecturas que liquidan intervalos. Reiniciar la versión correcta no recalcula un checkpoint ya confirmado con tasas incorrectas.

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

## 5. Verificación

<!-- /coderabbit-ai-generated:v1 -->

`npm run test:game` prueba el consumo y el avance del reloj en PostgreSQL. `npm run bench:metabolism` mide el coste de los lotes de personajes desconectados. Para reproducir los resultados se debe registrar la versión de PostgreSQL y el SHA del candidato.

<!-- /coderabbit-ai-generated:v1 -->
