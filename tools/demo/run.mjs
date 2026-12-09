/**
 * Demostración backend reproducible de NÉMESIS CUBA.
 *
 * Arranca PostgreSQL real, aplica migraciones, registra un jugador y su
 * personaje, autentica una sesión, provisiona la economía, acredita saldo por
 * ajuste administrativo auditado, compra en el mercado estatal, comprueba el
 * diario contable, persiste un evento y reinicia el pool para verificar que el
 * saldo y el evento sobreviven.
 *
 * No usa mocks de los servicios: usa las mismas clases que la API y el worker.
 */
import { Pool } from 'pg';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { EventLog, loadMigrations, runMigrations } from '../../packages/runtime/dist/index.js';
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { PlayerStateStore } from '../../services/api/dist/player-store.js';
import { BarrioStore } from '../../services/api/dist/barrio.js';
import { asSqlClient, startPostgres } from '../runtime-hardening-pg17/lib/pg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const WORLD = 'nemesis-cuba-demo';
const NOW = new Date('2026-12-07T12:00:00.000Z');
const TTL_MS = 60 * 60 * 1_000;

function urlFor(server, database) {
  const credentials = server.password
    ? `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`
    : encodeURIComponent(server.user);
  return `postgres://${credentials}@${server.host}:${server.port}/${database}`;
}

async function migrate(pool) {
  const client = await pool.connect();
  try {
    const files = loadMigrations(path.join(REPO, 'db', 'migrations'));
    const report = await runMigrations(asSqlClient(client), files);
    console.log(`[demo] migraciones aplicadas: ${report.applied.length}`);
  } finally {
    client.release();
  }
}

async function persistEvent(pool, record) {
  await pool.query(
    `INSERT INTO runtime_world (id, tick, epoch_ms, tick_ms, seed, state_hash, state)
     VALUES ($1, 0, 0, 60000, $2, $3, '{}'::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [WORLD, 'demo-seed', '0'.repeat(64)],
  );
  await pool.query(
    `INSERT INTO runtime_events
       (world_id, sequence, id, type, version, producer, subject, tick, payload,
        idempotency_key, previous_hash, hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12)`,
    [
      WORLD,
      record.sequence,
      record.id,
      record.type,
      record.version,
      record.producer,
      record.subject ?? null,
      record.tick,
      JSON.stringify(record.payload),
      record.idempotencyKey,
      record.previousHash,
      record.hash,
    ],
  );
}

async function loadEvents(pool) {
  const result = await pool.query(
    `SELECT sequence, id, type, version, producer, subject, tick, payload,
            idempotency_key, previous_hash, hash
       FROM runtime_events WHERE world_id = $1 ORDER BY sequence`,
    [WORLD],
  );
  return result.rows.map((row) => ({
    sequence: Number(row.sequence),
    id: row.id,
    type: row.type,
    version: Number(row.version),
    producer: row.producer,
    ...(row.subject === null ? {} : { subject: row.subject }),
    tick: Number(row.tick),
    payload: row.payload,
    idempotencyKey: row.idempotency_key,
    previousHash: row.previous_hash,
    hash: row.hash,
  }));
}

async function main() {
  // Una base externa (Neon, PostgreSQL gestionado) se usa solo si se pide de
  // forma explícita; nunca se toma DATABASE_URL por accidente.
  const externalUrl = process.env['NEMESIS_DEMO_DATABASE_URL']?.trim();
  const server = externalUrl ? null : await startPostgres({ database: 'nemesis_demo' });
  const url = externalUrl || urlFor(server, 'nemesis_demo');
  console.log(
    externalUrl
      ? '[demo] usando base externa configurada (NEMESIS_DEMO_DATABASE_URL)'
      : `[demo] PostgreSQL listo: ${server.version.split(',')[0]}`,
  );
  let pool = new Pool({
    connectionString: url,
    ssl: externalUrl ? { rejectUnauthorized: true } : undefined,
  });

  try {
    await migrate(pool);
    const economy = new EconomyStore({ pool, worldId: WORLD, nodeEnv: 'development' });
    await economy.bootstrap(WORLD);
    console.log('[demo] economía inicializada (bootstrap atómico)');

    const identity = new IdentityStore(pool);
    const registered = await identity.register(
      {
        username: 'demo_player',
        email: 'demo@example.invalid',
        password: await hashPassword('Demo-Password-2026!'),
        worldId: WORLD,
      },
      NOW,
    );
    if (!registered.ok) {
      throw new Error(`registro falló: ${registered.reason}`);
    }
    const session = await identity.createSession(
      registered.account.accountId,
      registered.character.characterId,
      NOW,
      TTL_MS,
      null,
    );
    console.log(
      `[demo] jugador ${registered.account.username} y personaje ${registered.character.characterId} creados`,
    );
    console.log(
      `[demo] sesión emitida (token de ${session.token.length} caracteres, no se imprime)`,
    );

    const privateProfile = await identity.updatePrivateProfile(registered.account.accountId, {
      fullName: 'Persona de Demostración',
      phone: '+53 5555 1234',
    });
    if (privateProfile === null) throw new Error('no se pudo guardar el perfil privado');
    console.log('[demo] perfil privado guardado (no se imprime el teléfono)');

    const movement = new PlayerStateStore({ pool });
    const barrio = new BarrioStore({ pool, movement });
    const position = await movement.getState(
      WORLD,
      registered.character.characterId,
      NOW.getTime(),
    );
    const snapshot = await barrio.snapshot(WORLD, registered.character.characterId, NOW.getTime());
    console.log(
      `[demo] personaje en el mundo: (${position.x}, ${position.y}) · ${snapshot.currentLocation?.name ?? 'calle'}`,
    );
    const visit = await barrio.visit({
      worldId: WORLD,
      playerId: registered.character.characterId,
      locationId: 'punto-de-llegada',
      idempotencyKey: 'demo-visit-1',
      nowMs: NOW.getTime(),
    });
    if (visit.kind !== 'visited') throw new Error(`visita falló: ${visit.kind}`);
    console.log(
      `[demo] interacción registrada: ${visit.visit.locationName} (${visit.visit.visitId})`,
    );

    const before = await economy.getWallet(WORLD, registered.character.characterId);
    console.log(`[demo] saldo inicial CUP: ${before.balances.CUP ?? 0}`);

    const adjustment = await economy.adminAdjust({
      worldId: WORLD,
      adminActor: 'demo-admin',
      targetCharacterId: registered.character.characterId,
      currency: 'CUP',
      deltaMinor: 10_000,
      reason: 'capital inicial de demostración',
      category: 'demo',
      idempotencyKey: 'demo-adjust-1',
    });
    console.log(
      `[demo] ajuste auditado: +${adjustment.deltaMinor} CUP, diario ${adjustment.journalId}`,
    );

    const products = await economy.listStateProducts(WORLD);
    const product = products.find((candidate) => candidate.stockUnits > 0);
    if (!product) {
      throw new Error('no hay productos con stock en el mercado estatal');
    }
    const purchase = await economy.buyStateProduct({
      worldId: WORLD,
      characterId: registered.character.characterId,
      productId: product.productId,
      units: 1,
      idempotencyKey: 'demo-purchase-1',
    });
    console.log(
      `[demo] compra: ${purchase.units} × ${product.productId}, impuesto ${purchase.taxMinor}, total ${purchase.totalMinor}`,
    );

    const after = await economy.getWallet(WORLD, registered.character.characterId);
    console.log(`[demo] saldo final CUP: ${after.balances.CUP ?? 0}`);

    const journal = await pool.query(
      `SELECT id FROM economy_journal
        WHERE world_id = $1 AND operation = 'economy.state_market.buy'
        ORDER BY created_at DESC LIMIT 1`,
      [WORLD],
    );
    const journalId = journal.rows[0]?.id;
    if (!journalId) {
      throw new Error('la compra no dejó diario contable');
    }
    const trace = await economy.journalTrace(WORLD, journalId);
    const sum = trace.lines.reduce((total, line) => total + line.amountMinor, 0);
    console.log(`[demo] diario ${journalId}: ${trace.lines.length} líneas, suma ${sum}`);
    if (sum !== 0) {
      throw new Error(`diario desbalanceado: ${sum}`);
    }

    const log = new EventLog(WORLD);
    const visitEvent = log.append({
      type: 'world.demo.barrio_visit',
      version: 1,
      producer: 'demo',
      subject: registered.character.characterId,
      tick: 0,
      payload: { locationId: visit.visit.locationId, visitId: visit.visit.visitId },
      idempotencyKey: 'demo-event-visit',
    });
    await persistEvent(pool, visitEvent.record);
    console.log(`[demo] evento del barrio persistido: ${visitEvent.record.type}`);

    const appended = log.append({
      type: 'world.demo.purchase',
      version: 1,
      producer: 'demo',
      subject: registered.character.characterId,
      tick: 0,
      payload: { productId: product.productId, units: purchase.units },
      idempotencyKey: 'demo-event-1',
    });
    await persistEvent(pool, appended.record);
    console.log(
      `[demo] evento persistido: ${appended.record.type} (${appended.record.hash.slice(0, 12)}…)`,
    );

    await pool.end();
    pool = new Pool({ connectionString: url });

    const reloaded = new EconomyStore({ pool, worldId: WORLD, nodeEnv: 'development' });
    const persisted = await reloaded.getWallet(WORLD, registered.character.characterId);
    const reloadedProfile = await new IdentityStore(pool).getPrivateProfile(
      registered.account.accountId,
    );
    const reloadedBarrio = new BarrioStore({
      pool,
      movement: new PlayerStateStore({ pool }),
    });
    const persistedVisits = await reloadedBarrio.listVisits(
      WORLD,
      registered.character.characterId,
      10,
    );
    const events = await loadEvents(pool);
    const replay = new EventLog(WORLD);
    replay.load(events);
    console.log(`[demo] tras reiniciar el pool: saldo CUP ${persisted.balances.CUP ?? 0}`);
    console.log(
      `[demo] eventos recuperados: ${replay.length}, cabeza ${replay.headHash.slice(0, 12)}…`,
    );

    if ((persisted.balances.CUP ?? 0) !== (after.balances.CUP ?? 0)) {
      throw new Error('el saldo no sobrevivió al reinicio');
    }
    if (replay.length !== 2) {
      throw new Error('los eventos no sobrevivieron al reinicio');
    }
    if (reloadedProfile?.fullName !== 'Persona de Demostración') {
      throw new Error('el perfil privado no sobrevivió al reinicio');
    }
    if (persistedVisits.length !== 1 || persistedVisits[0]?.locationId !== 'punto-de-llegada') {
      throw new Error('la visita al barrio no sobrevivió al reinicio');
    }
    console.log(
      `[demo] perfil privado y ${persistedVisits.length} visita(s) recuperados tras reiniciar`,
    );

    console.log('[demo] OK: flujo vertical completo y persistente');
  } finally {
    await pool.end().catch(() => undefined);
    await server?.stop();
  }
}

main().catch((error) => {
  console.error('[demo] FALLÓ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
