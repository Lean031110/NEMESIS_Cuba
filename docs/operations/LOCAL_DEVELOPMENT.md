# Desarrollo local

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ac3351d0b7adb92db5846125e7ad3dfb13d5ae413a6c173dd1aa7c294c478185 -->

**Requisitos:** Node.js según `engines` (probado con 22.24.0), npm 10+, PostgreSQL 17/18 o Docker. Exportar las variables en cada terminal; copiar `.env` no exporta el entorno de Node.

<!-- /coderabbit-ai-generated:v1 -->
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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:fa313669bdd6a15ec2a23669c2ff7e151f15ea535c4a5b4c7bb65427eb7a94d3 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4def27cb6eceb8fbb763a6e2ee5d32f502a1287aa50db0b07eae2c124c97af72 -->

```bash
docker compose up -d postgres
MIGRATION_DATABASE_URL=postgres://nemesis:nemesis_local@127.0.0.1:5432/nemesis_cuba npm run migrate -- --apply
```

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:ff68e5f1bdb860b01f7549c41287f6f600d41fc15c6a894d6c21751fd9d8e45d -->

Sin Docker, configura `DATABASE_URL` para la aplicación y `MIGRATION_DATABASE_URL` directa para mantenimiento en la misma base local. El migrador lee

<!-- /coderabbit-ai-generated:v1 -->
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:33aefbb0279dce5f3c53b4030f0287f0b6025b0d8cff3a55d5493cb7a15b4583 -->

`db/migrations`, registra checksums y falla si una migración cambió. Antes de actualizar datos existentes, consultar el [procedimiento de corte](../../db/migrations/README.md).

<!-- /coderabbit-ai-generated:v1 -->

Comprobación rápida:

```bash
psql "$DATABASE_URL" -c "select version, name from schema_migrations order by version"
```

## 3. Arrancar API y worker

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d461d349a1ca4bec0262c4f14f2ec2bd12ba4eeac844be190373a84669c92539 -->

```bash
npm run build
# Desde la raíz en terminales distintas, con DATABASE_URL configurada:
MIGRATIONS_DIR="$PWD/db/migrations" npm run start -w @nemesis/api
MIGRATIONS_DIR="$PWD/db/migrations" npm run start -w @nemesis/worker
```

<!-- /coderabbit-ai-generated:v1 -->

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

La siesta dura 30 s; durante esa ventana `worldTimeMs` no avanza para el
personaje. Repetir `rest` mientras está activa no duplica la recuperación.

## 4. Demostración reproducible

```bash
npm run demo
```

Arranca PostgreSQL real, aplica migraciones, crea jugador/personaje/sesión,
inicializa la economía, acredita saldo con un ajuste auditado, compra en el
mercado estatal, verifica el diario, persiste un evento y reinicia el pool para
comprobar la persistencia. No usa mocks.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:4fcc47cc6e0eb61f2e2ea7a0bb50700800ab53c4f39e1e0a2606c009b2ff8c06 -->

Ejemplo histórico de la demo con 14 migraciones. El número actual depende del manifiesto:

<!-- /coderabbit-ai-generated:v1 -->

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

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:473669a5d4d59d9177ff2ab50b8ee2dfab4574990324b9e44a4de60e4fe1165e -->

Incluye build, pruebas de workspaces y herramientas, laboratorios PostgreSQL, recorrido individual en cinco tamaños y `npm run demo`. Ejecutar además `node tools/security/scan-secrets.mjs --root .` y `npm run test:e2e:two-player`.

<!-- /coderabbit-ai-generated:v1 -->

Laboratorios individuales:

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:253431f6518ea7dea27a53c4d6497e8b6c35aa11de972a2fd1e4b009c0666427 -->

```bash
npm run test:pg-p1
npm run test:pg-p2
npm run test:auth
npm run test:ledger
npm run test:economy-core
npm run test:e2e
# Recorrido individual reducido a un tamaño:
E2E_VIEWPORTS=360x640 npm run test:e2e
npm run test:e2e:two-player
```

<!-- /coderabbit-ai-generated:v1 -->

Los laboratorios usan PostgreSQL embebido y bases desechables. Si el binario
embebido no está disponible, define `NEMESIS_TEST_PG_URL` con un PostgreSQL
externo. El wrapper añade `LD_LIBRARY_PATH` automáticamente.

## 6. Regla de la siesta

La siesta dura **30 segundos**, recupera energía parcialmente y **no avanza el
reloj del mundo**. La regla pura está en `@nemesis/domain`; la persistencia usa
`time_offset_ms` y `siesta_world_start_ms` en `game_life`, de modo que el
intervalo excluido no se vuelve a contar tras completar la siesta ni tras
reiniciar el proceso. Los límites 29 999 / 30 000 / 31 000 ms y la recuperación
tras reinicio están cubiertos por `npm run test:game`.

## 7. Problemas frecuentes

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c6c684c40d26ac44aab58ebb5199d354772245fea29f23494b66deaaf2d6728f -->

| Síntoma | Causa | Solución |
|---|---|---|
| `world_not_bootstrapped` | falta la marca de bootstrap | arranca API/worker o `npm run demo`; no fuerces lecturas |
| `rule_set_mismatch` | API y worker usan reglas distintas | usa la misma versión/checksum |
| `ECONNREFUSED` | PostgreSQL no está arriba | `docker compose up -d postgres` |
| `migrations_pending` en ready | faltan migraciones | revisar el corte antes de `npm run migrate -- --apply` |
| Error de librería `libpq` | binario embebido sin `LD_LIBRARY_PATH` | usa el wrapper actualizado o exporta `.../native/lib` |
| `email_unavailable` en registro | `MAIL_TRANSPORT=disabled` | usa `capture` en local o configura SMTP |

<!-- /coderabbit-ai-generated:v1 -->


## 8. Docker Compose reproducible

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:81f67ad8c4f2ea62e1406e77527b4b7c25fac7f4b854d1c07fca2aa7cde78aca -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:c0c2bdbd7c2e6f30742f6bcfcb67a6808eb202304c2b946a9601be9380a10de4 -->

```bash
docker compose config -q
# Solo en una base local nueva y desechable:
docker compose build migrate
docker compose run --rm -e MIGRATION_DATABASE_URL=postgres://nemesis:nemesis_local@postgres:5432/nemesis_cuba migrate node packages/runtime/dist/migrate-cli.js --apply
# El arranque normal solo verifica el historial:
docker compose up -d --build
curl -sS http://127.0.0.1:3000/health/live
curl -sS http://127.0.0.1:3000/health/ready
docker compose logs -f api
docker compose down -v
```

<!-- /coderabbit-ai-generated:v1 -->

<!-- /coderabbit-ai-generated:v1 -->

La imagen se construye desde la raíz con todos los espacios de trabajo del
lockfile (`packages/economy`, `economy-store`, `game-store`, `kernel`, `npc`,
`policy` incluidos). El runtime corre como usuario `nemesis`, sin privilegios y
sin dependencias de desarrollo. `/health/live` no toca la base;
<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:7e73bd6fae641d31cbf9e36e533b83f0af06f96c37c728057333a788df70ca7e -->

`/health/ready` comprueba conexión y que todas las migraciones coincidan por

<!-- /coderabbit-ai-generated:v1 -->
versión, nombre y checksum.

El 2026-12-08 se verificó el ciclo completo: `docker compose up -d --build`,
migración `0001`–`0014`, API `healthy`, kernel `READY`, worker emitiendo ticks y
`docker compose down -v`.
