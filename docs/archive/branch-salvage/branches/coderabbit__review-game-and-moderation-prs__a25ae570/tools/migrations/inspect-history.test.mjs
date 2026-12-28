import assert from 'node:assert/strict';
import test from 'node:test';
import { runMigrations } from '../../packages/runtime/dist/index.js';
import { asSqlClient, makeClient, startPostgres } from '../runtime-hardening-pg17/lib/pg.mjs';
import { current, portal, inspectHistory } from './inspect-history.mjs';

test('El historial del portal no es un prefijo del esquema de notificaciones', async () => {
  assert.deepEqual(
    portal.slice(17).map((f) => f.checksum),
    [
      'd9bbb854866de236de1ea963513cf0c305a6422479ea39a9092cbef67c0a8409',
      '9705ee30f59397568b71fc7ecec6ae7ec2c1e13722acb6902fd30ca707bea2b8',
    ],
  );
  const database = 'history_' + Date.now();
  const server = await startPostgres({ database, externalUrl: '' });
  try {
    const client = makeClient(server, database);
    await client.connect();
    try {
      const adapter = asSqlClient(client);
      await runMigrations(adapter, portal.slice(0, 17));
      assert.equal((await inspectHistory(client)).history, 'unknown');
      await runMigrations(adapter, portal);
      const before = await inspectHistory(client);
      console.log(server.version, before.schemaHash);
      assert.equal(before.history, 'portal-44');
      await assert.rejects(
        runMigrations(adapter, current, { serviceStartup: true }),
        /nombre distinto para la migración 0018/,
      );
      assert.deepEqual(await inspectHistory(client), before);
      await client.query('ALTER TABLE public.character_origin ADD COLUMN synthetic_drift int');
      assert.notEqual((await inspectHistory(client)).schemaHash, before.schemaHash);
    } finally {
      await client.end();
    }
  } finally {
    await server.stop();
  }
});
