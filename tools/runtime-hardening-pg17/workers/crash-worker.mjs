/**
 * Proceso hijo que ser\u00e1 interrumpido con SIGKILL desde la prueba.
 * Modos (variable de entorno MODE):
 *   - worker_crash: reclama un trabajo con DurableWorker, entra en el handler,
 *     genera evento/outbox (en memoria del motor) y se queda bloqueado DENTRO
 *     de la transacci\u00f3n, sin confirmar.
 *   - partial_tx: escribe un evento y un mensaje de outbox directamente dentro
 *     de una transacci\u00f3n abierta y se bloquea antes del COMMIT.
 *   - publisher_crash: lee el outbox pendiente, "env\u00eda" (escribe un marcador) y
 *     se bloquea ANTES de marcar el mensaje como publicado (drainOutbox sin
 *     lease; simula el l\u00edmite de entrega, no un broker real).
 *   - publisher_lease_crash: reclama el mensaje con lease durable, "env\u00eda"
 *     (marcador) dentro del callback de publicaci\u00f3n y muere ANTES del ack
 *     condicionado al token.
 */
import { writeFileSync } from 'node:fs';
import { Client } from 'pg';
import { DurableWorker, PostgresRuntimeStore } from '../../../packages/runtime/dist/index.js';

const MODE = process.env.MODE;
const worldId = process.env.WORLD_ID;
const owner = process.env.OWNER ?? 'crash-worker';
const marker = process.env.MARKER;

const client = new Client({
  host: process.env.PGHOST,
  port: Number(process.env.PGPORT),
  user: 'postgres',
  database: process.env.PGDATABASE,
  ...(process.env.PGPASSWORD === undefined ? {} : { password: process.env.PGPASSWORD }),
});

function blockForever() {
  const sab = new SharedArrayBuffer(4);
  const view = new Int32Array(sab);
  // Bloqueo s\u00edncrono de bajo CPU; el proceso sigue vivo hasta SIGKILL.
  Atomics.wait(view, 0, 0, 10 * 60 * 1000);
}

function signal(tag) {
  writeFileSync(1, `${tag}\n`);
}

function asSqlClient(c) {
  return {
    async query(text, params) {
      return c.query(text, params);
    },
    async exec(text) {
      await c.query(text);
    },
  };
}

async function main() {
  await client.connect();

  if (MODE === 'worker_crash') {
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const handlers = {
      crash: (job, ctx) => {
        ctx.emit({ type: 'crash.ran', version: 1, payload: { id: job.id }, key: `evt-${job.id}` });
        ctx.publish({ topic: 'audit', payload: { id: job.id }, key: `out-${job.id}` });
        signal('IN_HANDLER');
        blockForever();
      },
    };
    const worker = new DurableWorker({ store, worldId, owner, handlers, leaseMs: 60000 });
    await worker.runOnce(Date.now());
    // No deber\u00eda llegar aqu\u00ed (nos matan dentro del handler).
    signal('UNEXPECTED_RETURN');
    return;
  }

  if (MODE === 'partial_tx') {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO runtime_events
         (world_id, sequence, id, type, version, producer, tick, payload,
          idempotency_key, previous_hash, hash)
       VALUES ($1, 1, 'crash-evt', 'crash.partial', 1, 'crash',
               0, '{"x":1}'::jsonb, 'crash-key', repeat('0',64), repeat('1',64))`,
      [worldId],
    );
    await client.query(
      `INSERT INTO runtime_outbox
         (world_id, id, topic, payload, dedupe_key, created_at_ms, attempts, published_at_ms)
       VALUES ($1, 'crash-out', 'audit', '{"x":1}'::jsonb, 'crash-out-key', 0, 0, NULL)`,
      [worldId],
    );
    signal('IN_TX');
    blockForever();
    return;
  }

  if (MODE === 'publisher_lease_crash') {
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const worker = new DurableWorker({
      store,
      worldId,
      owner,
      handlers: {},
      leaseMs: Number(process.env.LEASE_MS || 5000),
    });
    const nowMs = Number(process.env.NOW_MS || Date.now());
    await worker.drainOutboxLeased({
      clock: () => nowMs,
      publish: async (message) => {
        writeFileSync(marker, `sent:${message.id}`);
        signal('SENT');
        // Nunca resuelve: no hay ack y el proceso ser\u00e1 SIGKILL.
        blockForever();
      },
      leaseMs: Number(process.env.LEASE_MS || 5000),
    });
    signal('UNEXPECTED_RETURN');
    return;
  }

  if (MODE === 'publisher_crash') {
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const messages = await store.loadOutbox(worldId);
    const pending = messages.find((m) => m.publishedAtMs === undefined);
    if (!pending) {
      signal('NO_PENDING');
      return;
    }
    // "Enviar" el mensaje al transporte y registrar la entrega.
    writeFileSync(marker, `sent:${pending.id}`);
    signal('SENT');
    // Caemos ANTES de markOutboxPublished: el mensaje queda sin confirmar.
    blockForever();
    return;
  }

  signal(`UNKNOWN_MODE:${MODE}`);
}

main().catch((error) => {
  writeFileSync(2, `CHILD_ERROR ${error.stack ?? error.message}\n`);
  process.exit(1);
});
