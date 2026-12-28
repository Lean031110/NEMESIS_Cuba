# Evidencia — Neon PostgreSQL y borde Cloudflare (2026-12-08)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Este documento conserva el estado, SHA, ramas, PR, pruebas y resultados del momento descrito en su contenido. No representa el estado actual de `main` ni autoriza a repetir acciones de integración/despliegue. Consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y la fuente normativa del dominio antes de actuar.


Este documento registra lo que se ejecutó y se observó. No contiene la
contraseña de la base ni la clave de la API de Neon.

**SHA de origen:** no registrado. La versión del Worker (`98ded529-…`) identifica un despliegue, no un commit del repositorio; la atribución al código queda sin verificar.

## 1. Recurso Neon

| Campo | Valor |
| --- | --- |
| Proyecto | `crimson-mode-01412023` |
| Rama | `main` |
| Base | `neondb` |
| Motor | PostgreSQL 17.12 |
| Región | `aws-us-east-1` |
| Plan | Free |
| Rol de aplicación | `neondb_owner` (propietario del proyecto) |

La contraseña se mantuvo fuera del repositorio y se usó solo desde el entorno
del proceso.

## 2. Migraciones desde base vacía

```text
{"event":"migrations.done","applied":[
  "0001_runtime_core.sql",
  "0002_outbox_durable_lease.sql",
  "0003_player_state.sql",
  "0004_account_identity.sql",
  "0005_economy_core.sql",
  "0006_ledger_integrity.sql"
],"alreadyApplied":[],"pending":[]}
```

## 3. Demo contra Neon

Comando:

```bash
NEMESIS_DEMO_DATABASE_URL="$NEON_DIRECT_URL" npm run demo
```

Resultado observado:

```text
[demo] usando base externa configurada (NEMESIS_DEMO_DATABASE_URL)
[demo] migraciones aplicadas: 0
[demo] economía inicializada (bootstrap atómico)
[demo] jugador demo_player y personaje ... creados
[demo] sesión emitida (token de 43 caracteres, no se imprime)
[demo] saldo inicial CUP: 5000
[demo] ajuste auditado: +10000 CUP, diario ...
[demo] compra: 1 × aceite, impuesto 600, total 12600
[demo] saldo final CUP: 2400
[demo] diario ...: 3 líneas, suma 0
[demo] evento persistido: world.demo.purchase (...)
[demo] tras reiniciar el pool: saldo CUP 2400
[demo] eventos recuperados: 1, cabeza ...
[demo] OK: flujo vertical completo y persistente
```

## 4. API contra Neon

La API arrancó con `WORLD_ID=nemesis-cuba`, `NODE_ENV=development` y
`MAIL_TRANSPORT=capture`.

```text
GET /health  -> 200 {"status":"ok","service":"nemesis-cuba-api"}
GET /ready   -> 200 {"status":"ready","database":"ok","migrations":{"applied":6,"expected":6}}
```

Flujo autenticado observado:

```text
POST /auth/register       -> 201
GET  /auth/test/mailbox   -> 200 (solo loopback)
POST /auth/verify-email   -> 200
POST /auth/login          -> 200; personaje en worldId "nemesis-cuba"
GET  /auth/session        -> 200
GET  /worlds/nemesis-cuba/economy/me -> 200; CUP 5000
POST /worlds/nemesis-cuba/economy/state-market/purchases -> 200; total 210; CUP 4790
POST .../purchases (misma Idempotency-Key) -> 200; replayed=true; CUP 4790
POST /worlds/nemesis-cuba/players/me/movement -> 200; version 2; sequence 1
GET  /worlds/nemesis-cuba/players/me/position -> 200; x=5000, y=2000
```

## 5. Reconciliación contable

Consulta directa a Neon:

```text
worlds: nemesis-cuba (4 journals), nemesis-cuba-demo (5 journals)
unbalanced journals: []
journals: 9
postings: 20
accounts: 20
operations: 3
suma de postings por moneda: CUP = 0
```

## 6. Borde Cloudflare

Worker `nemesis-cuba-edge`, versión `98ded529-c888-496a-af2e-e19262879a6f`,
enlazado temporalmente a la API de la sesión.

```text
GET https://nemesis-cuba-edge.lean031110-lba.workers.dev/            -> 200 (assets)
GET .../api/health                                                   -> 200
GET .../health/ready                                                 -> 200
GET .../api/worlds/nemesis-cuba/economy/state-market/products        -> 200
POST .../api/auth/login                                              -> 200 (cookie + CSRF)
GET .../api/auth/session                                             -> 200
GET .../api/worlds/nemesis-cuba/economy/me                           -> 200; CUP 4790
POST .../api/worlds/nemesis-cuba/economy/state-market/purchases      -> 200; total 105
POST ... (misma Idempotency-Key)                                     -> 200; replayed=true
```

## 7. Límites

- El enlace del Worker apunta al proceso de API de esta sesión. Si el proceso
  termina, `/api/*` devuelve 502 `backend_unavailable`; no es un backend
  duradero.
- El plan Free de Neon puede suspender el cómputo por inactividad. La primera
  conexión después de la suspensión puede tardar; no se midió como SLA.
- No se activó ningún recurso de pago.
- No se declara producción: faltan dominio, hosting duradero del backend,
  secretos gestionados, backups verificados y revisión de seguridad de
  despliegue.
