# Desarrollo local

**Requisitos:** Node.js 22+ (probado con 24), npm 10+, PostgreSQL 17/18 o Docker.
**No se necesita Neon ni Cloudflare para ejecutar el backend.**

## 1. Instalación

```bash
git clone https://github.com/Lean031110/NEMESIS_Cuba.git
cd NEMESIS_Cuba
npm ci
cp .env.example .env
```

Edita `.env` solo con credenciales locales desechables. Nunca confirmes `.env`.

## 2. Base de datos

Con Docker:

```bash
docker compose up -d postgres
npm run migrate
```

Sin Docker, usa un PostgreSQL local y ajusta `DATABASE_URL`. El migrador lee
`db/migrations/0001..0032` en el corte de `main` inspeccionado el 2026-12-28. La lista real son los archivos `.sql` de `db/migrations/`; `README.md` describe convenciones. El migrador registra checksums y falla si una migración cambió. No aplicar una versión candidata de una PR sin revisar su base y autorización.

Comprobación rápida:

```bash
psql "$DATABASE_URL" -c "select version, name from schema_migrations order by version"
```

## 3. Arrancar API y worker

```bash
npm run build
npm run start -w @nemesis/api
npm run start -w @nemesis/worker
```

API por defecto: `http://localhost:3000`.

```bash
curl -s http://localhost:3000/health
curl -s http://localhost:3000/ready
curl -s http://localhost:3000/health/kernel
```

`/ready` devuelve 503 si faltan migraciones, la base no responde o el kernel
falló. `/health/kernel` publica el estado de cada módulo registrado, su tipo
(`critical`, `optional`, `declarative`), los intentos de arranque y el último
error. El servidor reintenta cada `KERNEL_RECOVERY_INTERVAL_MS`; los parámetros
`KERNEL_START_ATTEMPTS`, `KERNEL_RETRY_DELAY_MS` y `KERNEL_RETRY_MAX_DELAY_MS`
controlan el backoff inicial.

### Chat

El chat está activo en `development`/`test` y desactivado por defecto en
`staging`/`production`. Para probarlo en local:

```bash
CHAT_ENABLED=true
CHAT_PRIVATE_ENABLED=true
CHAT_NATIONAL_WRITE_ENABLED=false
CHAT_ALLOW_LINKS=false
CHAT_MAX_MESSAGE_LENGTH=1000
CHAT_RATE_LIMIT_PER_MINUTE=20
CHAT_NEW_ACCOUNT_MIN_AGE_MS=0
CHAT_TEST_CHANNELS_ENABLED=true
```

El canal nacional `country/CU` se crea al arrancar en solo lectura. Los canales
territoriales se crean como `test_only` y no deben mostrarse en producción. El
WebSocket está en `ws://localhost:3000/ws/chat?worldId=nemesis-cuba` y usa la
misma sesión HTTP. Si el proceso se reinicia, el historial sigue en PostgreSQL;
el hub en memoria solo pierde las suscripciones y el cliente debe reconectar con
`afterSeq`.

No
expone credenciales.

### 3.1. Administración

Sin `ADMIN_TOKEN`, los endpoints `/worlds/:worldId/admin/*` y los de economía
administrativa responden 403. Para habilitarlos en local, define un token de
32-256 caracteres en `.env` (nunca lo confirmes):

```bash
ADMIN_TOKEN='local-admin-token-de-32-caracteres'
```

```bash
curl -s -H "Authorization: Bearer $ADMIN_TOKEN" \
  http://localhost:3000/worlds/nemesis-cuba/admin/audit
```

### 3.2. Vida, siesta e inventario

```bash
curl -s -b cookies.txt http://localhost:3000/worlds/nemesis-cuba/players/me/life
curl -s -b cookies.txt -X POST -H "X-CSRF-Token: $CSRF" \
  http://localhost:3000/worlds/nemesis-cuba/players/me/rest
curl -s -b cookies.txt http://localhost:3000/worlds/nemesis-cuba/players/me/inventory
```

**Nota de compatibilidad:** los nombres `time_offset_ms` y `siesta_world_start_ms` aparecen en el esquema histórico, pero 0032 los normaliza y prohíbe que generen una segunda hora. NC-101/NC-102 requieren que `worldTimeMs` continúe avanzando para todos durante la siesta; ésta bloquea solo las acciones incompatibles y aplica recuperación una vez al completar. Consulta `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` y la migración `db/migrations/0032_continuous_world_clock.sql`. No implementes congelación individual.

## 4. Demostración reproducible

```bash
npm run demo
```

Arranca PostgreSQL real, aplica migraciones, crea jugador/personaje/sesión,
inicializa la economía, acredita saldo con un ajuste auditado, compra en el
mercado estatal, verifica el diario, persiste un evento y reinicia el pool para
comprobar la persistencia. No usa mocks.

**Salida histórica del demo al corte 2026-12-08 (no es el número de migraciones actual):**

Salida registrada entonces (resumen):

```text
[demo] migraciones aplicadas: 14
[demo] economía inicializada (bootstrap atómico)
[demo] saldo inicial CUP: 5000
[demo] ajuste auditado: +10000 CUP, diario ...
[demo] compra: 1 × aceite, impuesto 600, total 12600
[demo] saldo final CUP: 2400
[demo] diario ...: 3 líneas, suma 0
[demo] evento persistido: world.demo.purchase (...)
[demo] tras reiniciar el pool: saldo CUP 2400
[demo] OK: flujo vertical completo y persistente
```

### 4.1. Demo contra Neon u otro PostgreSQL gestionado

El demo usa PostgreSQL embebido por defecto. Para ejecutarlo contra una base
externa hay que pedirlo de forma explícita:

```bash
export NEMESIS_DEMO_DATABASE_URL='postgresql://USER:PASSWORD@HOST/DB?sslmode=require'
npm run demo
```

Nunca se toma `DATABASE_URL` por accidente. La URL contiene una credencial:
no la escribas en el repositorio ni en un archivo versionado.

Verificado el 2026-12-08 contra el proyecto Neon `crimson-mode-01412023`:
migraciones 6/6, compra, diario balanceado, evento y persistencia tras reiniciar
el pool.

## 4.2. Experiencia web de dos personas

La web está en `apps/web` (React 19 + Vite + Phaser 4). Con la API y
PostgreSQL arriba:

```bash
npm run dev -w @nemesis/web
```

Abre `http://localhost:5173`. Vite reenvía `/auth`, `/worlds`, `/health`,
`/ready` y `/ws` al API de `http://localhost:3000`; el WebSocket usa
`ws: true`.

Prueba con dos personas:

1. Abre la web en dos navegadores distintos (o una ventana normal y otra
   privada). Cada sesión tiene su propia cookie.
2. Crea una cuenta en cada navegador. El registro crea el personaje; no hay
   editor visual todavía.
3. En desarrollo (`MAIL_TRANSPORT=capture`) el botón **“Verificar
   automáticamente (bandeja local)”** lee `GET /auth/test/mailbox` y activa la
   cuenta. Ese endpoint solo responde desde loopback y fuera de producción.
4. Inicia sesión, entra en **Gente** y busca por nombre de personaje o usuario.
   El buscador no devuelve correo ni datos privados.
5. Envía la solicitud desde una sesión y acéptala en la otra. Después abre el
   chat privado desde la ficha de amistad.
6. El canal nacional es solo lectura. Los privados exigen amistad bilateral y
   el servidor vuelve a comprobarla en cada lectura y envío.

Si usas otro puerto para Vite, `APP_ORIGIN` del API debe coincidir exactamente
con el origen del navegador; si no, el WebSocket y las mutaciones se rechazan.

La UI no calcula saldos, precios, impuestos, permisos ni secuencias. Si una
operación falla, muestra el código del servidor y no inventa un resultado.

## 5. Pruebas

```bash
npm run test:game       # reloj, vida, siesta, inventario y auditoría
npm run test:all
```

Incluye build, 333 pruebas de workspace, escáner de secretos, laboratorios
PostgreSQL (P1, P2, auth, ledger, economía y juego), E2E de navegador en tres
viewports, E2E de dos jugadores y `npm run demo`.

Laboratorios individuales:

```bash
npm run test:pg-p1
npm run test:pg-p2
npm run test:auth
npm run test:ledger
npm run test:economy-core
npm run test:e2e
# solo dos jugadores (más rápido, un viewport):
E2E_VIEWPORTS=360x640 npm run test:e2e
```

Los laboratorios usan PostgreSQL embebido y bases desechables. Si el binario
embebido no está disponible, define `NEMESIS_TEST_PG_URL` con un PostgreSQL
externo. El wrapper añade `LD_LIBRARY_PATH` automáticamente.

## 6. Regla de descanso vigente y compatibilidad histórica

NC-101/NC-102 prevalecen sobre la implementación heredada descrita en esta guía: el reloj mundial nunca se pausa, ni global ni individualmente. La siesta dura **30 segundos reales** como actividad del personaje; bloquea movimiento/acciones incompatibles, pero el mundo, los NPC, el calendario y las necesidades continúan avanzando. La recuperación configurada se aplica una sola vez al completar. `time_offset_ms` y `siesta_world_start_ms` permanecen como columnas de compatibilidad histórica: la migración 0032 las fija a cero/NULL y añade `game_character_life_no_time_offset` para impedir futuras compensaciones. `paused_at_ms` y `pause_reason` se normalizan a NULL y `game_world_clock_never_paused` rechaza pausas futuras. No significa que esas columnas se hayan eliminado físicamente. Fuente normativa: `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` y `docs/07_REAL_TIME_AND_SCHEDULING.md`.

## 7. Problemas frecuentes

| Síntoma | Causa | Solución |
|---|---|---|
| `world_not_bootstrapped` | falta la marca de bootstrap | arranca API/worker o `npm run demo`; no fuerces lecturas |
| `rule_set_mismatch` | API y worker usan reglas distintas | usa la misma versión/checksum |
| `ECONNREFUSED` | PostgreSQL no está arriba | `docker compose up -d postgres` |
| `migrations_pending` en ready | faltan migraciones | `npm run migrate` |
| Error de librería `libpq` | binario embebido sin `LD_LIBRARY_PATH` | usa el wrapper actualizado o exporta `.../native/lib` |
| `email_unavailable` en registro | `MAIL_TRANSPORT=disabled` | usa `capture` en local o configura SMTP |


## 8. Docker Compose reproducible

```bash
docker compose config -q
docker compose up -d --build
curl -sS http://127.0.0.1:3000/health/live
curl -sS http://127.0.0.1:3000/health/ready
docker compose logs -f api
docker compose down -v
```

La imagen se construye desde la raíz con todos los espacios de trabajo del
lockfile (`packages/economy`, `economy-store`, `game-store`, `kernel`, `npc`,
`policy` incluidos). El runtime corre como usuario `nemesis`, sin privilegios y
sin dependencias de desarrollo. `/health/live` no toca la base;
`/health/ready` comprueba conexión y que las 32 migraciones del corte de main coincidan por
versión, nombre y checksum.

El 2026-12-08 se verificó el ciclo completo: `docker compose up -d --build`,
migración `0001`–`0014` (evidencia histórica de 2026-12-08; main hoy tiene `0001`–`0032`), API `healthy`, kernel `READY`, worker emitiendo ticks y
`docker compose down -v`.
