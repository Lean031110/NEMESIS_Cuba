# P0 — Correcciones del lease, CI reproducible e integración de ramas

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, migraciones, checks y resultados descritos corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-05
**Rama:** `hardening/outbox-lease-expiry-heartbeat` (desde `hardening/outbox-durable-lease-pg17`, HEAD `47039078`)
**Alcance:** respuesta al Issue #10 (P0) y a la revisión del PR #9.
**Estado:** implementado y probado localmente contra PostgreSQL 17 y 18. **No fusionado, no desplegado.** Los workflows se publicaron correctamente (la GitHub App sí escribe `.github/workflows/`, ver §5). El HEAD final de la rama es `362d3c9`; CI y la matriz PG17/18 terminaron en success sobre ese commit. P1 (#15) desciende de este HEAD; las correcciones P1.1 están en el doc 69.

---

## 1. Defectos del lease corregidos

La revisión del PR #9 identificó cuatro bloqueantes de semántica temporal. Todos están corregidos en `packages/runtime/src/postgres.ts` y `worker.ts`.

### 1.1 Un lease vencido ya no puede confirmar ni liberar

| Operación | Antes | Ahora |
|---|---|---|
| `renewOutboxLease` | `lease_until_ms >= nowMs` | `lease_until_ms > nowMs` |
| `markOutboxDelivered` | sin comprobación de vencimiento | `lease_until_ms > nowMs`; escribe `published_at_ms = nowMs` |
| `releaseFailedOutboxLease` | sin comprobación de vencimiento | `lease_until_ms > nowMs` |
| `claimOutboxMessage` | vencido si `<= nowMs` | sin cambios (referencia de la frontera) |

Frontera única documentada: **activo si `lease_until_ms > nowMs`; vencido si `lease_until_ms <= nowMs`**.

`markOutboxDelivered` ya no acepta `publishedAtMs` como dato libre: recibe `nowMs`, de modo que no se puede escribir una hora antigua. La prueba «un lease vencido con el mismo token…» demuestra que, sin reclamación intermedia, renovar/confirmar/liberar en el instante de vencimiento devuelven `false`/`'lost'` y **no escriben la fila**; en `lease_until_ms - 1` sí funcionan.

### 1.2 Reloj inyectable en el publicador

`drainOutboxLeased` ya no recibe un `nowMs` congelado. Su nueva firma es:

```ts
drainOutboxLeased(options: OutboxLeaseDrainOptions): Promise<OutboxLeaseDrainReport>
```

`options.clock?: () => number` se consulta en el reclamo, en cada renovación, al liberar y al confirmar. La prueba de backoff usa un reloj manual y verifica que `published_at_ms` es la hora de la confirmación (2.000), no la del primer reclamo (1.000).

### 1.3 Validación de parámetros

Antes de llegar a SQL se rechazan: `leaseMs <= 0`, `leaseMs` no entero, `nowMs` negativo o no entero, vencimiento que desborda `Number.MAX_SAFE_INTEGER`, `maxMessages < 0`, `baseBackoffMs < 0`, `maxBackoffMs < baseBackoffMs`, `heartbeatIntervalMs <= 0`, reloj que devuelve valores inválidos, `owner`/`token` vacíos y ausencia de `publish`. Un parámetro inválido no consume intentos ni modifica filas (probado con 11 combinaciones).

### 1.4 Heartbeat real

Mientras `publish()` está pendiente, el publicador renueva el lease cada `heartbeatIntervalMs` (por defecto `leaseMs / 3`, mínimo 1 ms):

- las renovaciones se serializan en una cadena de promesas (nunca dos en paralelo);
- `publish(message, signal)` recibe un `AbortSignal` que se aborta al perder el lease o al fallar PostgreSQL;
- `clearInterval` + `await` de la renovación en vuelo limpian los temporizadores aunque `publish()` lance (probado contando `Timeout`/`Immediate` activos antes y después);
- si la renovación devuelve `false`, se cuenta `leasesLost`, **no** se confirma ni libera y se corta el drenaje para no reclamar en caliente el mensaje que otro acaba de tomar;
- un fallo de PostgreSQL en el heartbeat se propaga como `PersistenceError` (no como fallo de transporte) y el lease queda para que venza.

### 1.5 Concurrencia real demostrada

La prueba de claim concurrente crea un trigger `BEFORE UPDATE` con `pg_sleep(0.12)` sobre `runtime_outbox`, de modo que el servidor retiene cada reclamo. Con 2 publicadores y 12 mensajes se verifica:

- 12 mensajes reclamados, 12 ids únicos, `attempts = 1` en cada fila;
- ambos publicadores obtienen trabajo;
- **las ventanas de reclamo de publicadores distintos se solapan** (comparación de intervalos, no un bucle ocupado).

### 1.6 Bug adicional encontrado al pasar el lint

`rng.ts` calculaba `t = s1 << 9` y no lo aplicaba: la implementación **no era xoshiro128\*\*** (una variante no documentada). Se corrigió a `s2 ^= s0 ^ t`. No hay valores dorados dependientes; las pruebas comparan determinismo y restauración, y siguen pasando.

---

## 2. Laboratorio

- `lib/pg.mjs`: modo local (binarios `PGBIN` o `embedded-postgres`) y modo externo `NEMESIS_TEST_PG_URL` (servicio de CI). El modo externo recrea y borra sus propias bases desechables.
- La limpieza del cluster se garantiza **dentro** de `startPostgres()` cuando falla `initdb`, `pg_ctl` o la conexión inicial.
- `NEMESIS_PG_FSYNC=on` activa `fsync`/`full_page_writes` en modo local; por defecto siguen apagados y la evidencia lo declara.
- `NEMESIS_PG_MAJOR` fija la versión mayor esperada; la prueba A falla si el servidor no coincide (evita que un servicio equivocado pase desapercibido).
- Las migraciones se descubren de `db/migrations`, no de una lista fija.
- La evidencia JSON incluye `version`, `serverSource`, `fsync`, `node`, migraciones aplicadas y el resultado por prueba.
- `NEMESIS_EVIDENCE_FILE` permite un archivo por versión en la matriz de CI.

---

## 3. Evidencia ejecutada (local, 2026-12-05)

Árbol de esta rama, Ubuntu 24.04, Node 24.22.1 (CI usa Node 22):

```
npm run build                        -> exit 0
npm run typecheck                    -> exit 0
npm run format:check                 -> All matched files use Prettier code style
npm run lint                         -> exit 0
npm test                             -> 60 passed (4 archivos, PGlite)
PG17 (17.7): node run.mjs            -> RESULTADO: 41 passed, 0 failed, 41 total
PG18 (18.0): node run.mjs            -> RESULTADO: 41 passed, 0 failed, 41 total
node tools/security/scan-secrets.mjs -> sin secretos (191 archivos)
```

Los binarios de PostgreSQL 17.7 y 18.0 se extrajeron de los paquetes oficiales
`io.zonky.test.postgres:embedded-postgres-binaries-linux-amd64`; el modo
`embedded-postgres` del laboratorio usa 17.12. Ambos son PostgreSQL reales, no
PGlite. La versión concreta queda en el JSON de evidencia.

**No se había ejecutado** ningún workflow en el momento de escribir §3. El estado real de las ejecuciones se registra a continuación y en el informe del PR.

### 3.1 Ejecuciones reales de GitHub Actions

| Ejecución | Resultado | Observación |
|---|---|---|
| CI (run [47575676213](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/47575676213)) | rojo | `actions/setup-node` con `cache: npm` falla al no existir `package-lock.json` raíz en el commit; tampoco existían `tools/security/scan-secrets.mjs` ni los scripts de `package.json`. **Causa corregida publicando el inventario P0 completo.** |
| PostgreSQL 17/18 (run [47575676163](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/47575676163)) | rojo | Los servicios PG17 y PG18 arrancan, pero la preparación de Node falla por lo mismo; las pruebas no llegan a ejecutarse. |

Ambas causas eran de publicación incompleta, no de los workflows. La corrección es
publicar los archivos que faltaban; no se relajó ninguna comprobación.

## 3.2 Evidencia de CI (se actualiza tras cada ejecución)

La evidencia local de §3 y la evidencia de GitHub Actions son distintas: la local se
ejecutó en este entorno, la de GitHub en runners oficiales. Ninguna sustituye a la otra.

---

## 4. Grafo real de ramas (verificado con `git merge-base`)

`main` = `62fd86a2`. Todas las ramas de código parten de `272cd91` (ancestro de
`main`) y están **4 commits por detrás** de `main`; esos 4 commits son solo
documentación. No hay conflictos de código con `main`, pero la base de los PRs
está desactualizada.

| Rama | HEAD | Base común | Adelante / detrás de `main` |
|---|---|---|---|
| `feature/phase-a-foundation` | `3d48639` | `272cd91` | 39 / 4 |
| `feature/foundation-phase1-runtime` | `ef69810` | `272cd91` | 71 / 4 |
| `hardening/runtime-pg17-evidence` | `487928c` | `272cd91` | 72 / 4 |
| `hardening/outbox-durable-lease-pg17` | `4703907` | `272cd91` | 80 / 4 |
| `infra/neon-cloudflare-foundation` | `8a52ab2` | `272cd91` | 43 / 4 |
| `art/visual-foundation-pack-2026-12-04` | `57eb634` | `272cd91` | 79 / 4 |
| `docs/national-economy-world-foundation` | `a51e317` | `272cd91` | 69 / 4 |
| `docs/provincial-institutions-and-release-roadmap` | `c0f453b` | `272cd91` | 102 / 4 |
| `feature/economy-simulation-lab` | `92695e2` | `272cd91` | 2 / 4 |
| `governance/nc-reconciliation` | `641c4b8` | `62fd86a` | 1 / 0 |

Ancestros comprobados:

- `feature/phase-a-foundation` → `hardening/runtime-pg17-evidence` → `hardening/outbox-durable-lease-pg17` (**sí**).
- `feature/phase-a-foundation` → `feature/foundation-phase1-runtime` (**sí**).

### 4.1 Secuencia de integración recomendada (no ejecutada)

> Actualizada y ampliada con la auditoría verificada de todas las PRs abiertas, conflictos
> simulados y correcciones al grafo: **`docs/status/67_BRANCH_INTEGRATION_PLAN.md`**. Ese es
> el documento vigente; §4.1 se conserva como resumen histórico.

Nada se fusiona automáticamente. El propietario decide.

1. **PR #1** (`feature/phase-a-foundation` → `main`): base de código, licencias, Docker Compose y pruebas. Es la raíz de todo el código.
2. **Esta rama P0** → PR #1 (o a la rama que resulte de él): corrige el lease y añade CI.
3. **PR #6** (`feature/foundation-phase1-runtime`) → PR #1: runtime determinista. Alternativa: absorberlo en la rama de runtime endurecido, porque comparte ancestro.
4. **PR #8** (`hardening/runtime-pg17-evidence`) → PR #6: evidencia PG17 y laboratorio.
5. **PR #9** (`hardening/outbox-durable-lease-pg17`) → PR #8; sustituido por esta rama P0, que ya incluye su contenido y las correcciones.
6. **PR #7** (`infra/neon-cloudflare-foundation`) → PR #1, solo documentación; no conecta código.
7. **PR #2** (arte) → PR #1: rama independiente de assets/documentación; no toca backend.
8. **PRs #4/#5** (docs de gobernanza/economía) → `main`: documentación; pueden integrarse en cualquier momento sin tocar código.
9. **PRs P1 y P2** (servidor y Phaser) → base P0 ya integrada.

Cada paso debe volver a ejecutar CI sobre la base real; no se hereda el verde de
un PR anterior.

---

## 5. CI

Se añadieron dos workflows, con `permissions: contents: read`, sin secretos y
sin servicios de pago:

- `.github/workflows/ci.yml` — Node 22 desde `.nvmrc`, `npm ci`, formato, lint, tipos, build, pruebas y escaneo de secretos. Falla ante cualquier error.
- `.github/workflows/pg-lab.yml` — matriz PostgreSQL **17 y 18** con el servicio `postgres:<major>-alpine`, bases desechables, `NEMESIS_PG_MAJOR` fijado y evidencia subida como artefacto (`if: always()`).

También se versionó `package-lock.json` en la raíz para que `npm ci` sea
reproducible, y `tools/security/scan-secrets.mjs` como comprobación local y de CI.

**Estado de publicación:** la GitHub App usada para publicar **sí puede escribir bajo
`.github/workflows/`**. El commit `512e818` (ambos workflows) fue aceptado por la API, de
modo que el bloqueo de permisos que se temía en una revisión previa no existe y queda
descartado. La CI está activa en el PR; lo que faltaba era el resto del inventario P0,
no el permiso.

Ningún workflow usa secretos, `continue-on-error`, `|| true` ni pruebas omitidas. Las
bases de `pg-lab.yml` son el servicio `postgres:<major>-alpine` del runner y nunca Neon.

---

## 6. Escaneo de secretos

- Árbol de esta rama: 191 archivos, 0 hallazgos.
- Todas las ramas remotas (`git grep` sobre `refs/remotes/origin/*`): sin URIs de PostgreSQL con contraseña embebida, claves privadas ni claves de AWS.
- El repositorio es **público**: no hay `.env` reales; `.env.example` solo contiene valores locales (`nemesis_local`) y el Compose usa credenciales locales documentadas.
- No se imprimieron ni rotaron credenciales.

---

## 7. Limitaciones declaradas

- La primera ejecución de CI falló por publicación incompleta; ver §3.1. La CI debe quedar verde en GitHub antes de considerar P0 cerrado; mientras no lo esté, el estado es «implementado y probado localmente», no «validado en CI».
- El fallo de PostgreSQL durante el heartbeat se simula en el límite del cliente SQL, no cortando la red real.
- No hay broker real: el envío es un callback/marcador.
- `fsync=off` en el modo local (configurable): no es evidencia de durabilidad física.
- No se probó Neon; no se usó ningún entorno de producción.
- Nada de esto equivale a `APPROVED_FOR_RELEASE`.
