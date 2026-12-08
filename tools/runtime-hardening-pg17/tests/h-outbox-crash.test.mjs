import { assert, makeClient, asSqlClient, runtime } from '../lib/harness-imports.mjs';
import { spawnCrashWorker, waitForTag, killHard } from '../lib/child.mjs';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { DurableWorker, PostgresRuntimeStore } = runtime;

async function connect(env) {
  const client = makeClient(env.server, env.database);
  await client.connect();
  return client;
}

export async function run(suite, env) {
  // Este módulo conserva el publicador SIN lease (`drainOutbox`) a propósito:
  // demuestra el límite de entrega al-menos-una-vez y el dedupe del consumidor.
  // No usa un broker real: el "envío" es un marcador de archivo.
  await suite.test(
    'publicador sin lease: caída tras enviar y antes de marcar → reentrega al-menos-una-vez + dedupe',
    async () => {
      const worldId = 'pub-world';
      const client = await connect(env);
      const store = new PostgresRuntimeStore(asSqlClient(client));
      const worker = new DurableWorker({ store, worldId, owner: 'pub', handlers: {} });
      await worker.ensureWorld('seed-pub');
      await store.appendOutbox(worldId, [
        {
          id: 'pub-msg',
          topic: 'audit',
          payload: { n: 1 },
          dedupeKey: 'pub-key',
          createdAtMs: 0,
          attempts: 0,
        },
      ]);

      const markerDir = mkdtempSync(path.join(tmpdir(), 'nem-outbox-'));
      const marker = path.join(markerDir, 'sent.marker');

      const child = spawnCrashWorker(env, {
        mode: 'publisher_crash',
        worldId,
        owner: 'pub',
        marker,
      });
      await waitForTag(child, 'SENT');
      await killHard(child);

      // El mensaje se envió (marcador escrito) pero NO quedó marcado como publicado.
      assert.equal(readFileSync(marker, 'utf8'), 'sent:pub-msg');
      const afterCrash = await store.loadOutbox(worldId);
      const msg = afterCrash.find((m) => m.id === 'pub-msg');
      assert.ok(msg);
      assert.equal(
        msg.publishedAtMs,
        undefined,
        'no debe marcarse publicado si el publicador murió',
      );
      assert.equal(msg.attempts, 0, 'no se contabiliza fallo porque no llegó a fallar');

      // Nuevo publicador: reentrega el mismo mensaje (at-least-once) y lo confirma.
      const sent = [];
      const result = await worker.drainOutbox(Date.now(), async (m) => {
        sent.push(m.id);
      });
      const afterRetry = await store.loadOutbox(worldId);
      const confirmed = afterRetry.find((m) => m.id === 'pub-msg');
      assert.equal(result.published, 1);
      assert.deepEqual(sent, ['pub-msg']);
      assert.ok(typeof confirmed?.publishedAtMs === 'number', 'ahora sí queda confirmado');

      // Ejecutar el outbox de nuevo no vuelve a publicar (ya confirmado).
      const third = await worker.drainOutbox(Date.now(), async (m) => sent.push(m.id));
      assert.equal(third.published, 0);
      assert.deepEqual(sent, ['pub-msg'], 'no se reenvía un mensaje ya confirmado');

      // Consumidor: aunque el transporte entregue dos veces, el efecto ocurre una vez.
      let applied = 0;
      const first = await worker.processIncoming('pub-msg', async () => {
        applied += 1;
        return 'ok';
      });
      const second = await worker.processIncoming('pub-msg', async () => {
        applied += 1;
        return 'otra vez';
      });
      await client.end();

      assert.equal(first, 'ok');
      assert.equal(second, null);
      assert.equal(applied, 1, 'el inbox deduplica la entrega repetida');

      const verify = await connect(env);
      const verifyStore = new PostgresRuntimeStore(asSqlClient(verify));
      const has = await verifyStore.hasInbox(worldId, 'pub-msg');
      await verify.end();
      assert.equal(has, true);
    },
  );

  await suite.test('drainOutbox reintenta un fallo de transporte y registra attempts', async () => {
    const worldId = 'pub-retry';
    const client = await connect(env);
    const store = new PostgresRuntimeStore(asSqlClient(client));
    const worker = new DurableWorker({ store, worldId, owner: 'pub', handlers: {} });
    await worker.ensureWorld('seed-pub-retry');
    await store.appendOutbox(worldId, [
      {
        id: 'retry-msg',
        topic: 'audit',
        payload: { n: 2 },
        dedupeKey: 'retry-key',
        createdAtMs: 0,
        attempts: 0,
      },
    ]);
    let fail = true;
    const publish = async () => {
      if (fail) {
        fail = false;
        throw new Error('transporte caído');
      }
    };
    const r1 = await worker.drainOutbox(100, publish);
    const r2 = await worker.drainOutbox(200, publish);
    const rows = await store.loadOutbox(worldId);
    await client.end();
    assert.deepEqual(r1, { published: 0, failed: 1 });
    assert.deepEqual(r2, { published: 1, failed: 0 });
    assert.equal(rows[0].attempts, 1);
    assert.equal(rows[0].publishedAtMs, 200);
  });
}
