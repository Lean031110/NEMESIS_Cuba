/**
 * Laboratorio del diálogo NPC sobre PostgreSQL 17 real.
 *
 * Verifica hechos contextuales, persistencia de memoria estructurada,
 * auditoría por turno y detección de escrituras concurrentes. No usa mocks ni
 * servicios externos.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { NpcDialogueStore, DialogueConflictError } from '../../packages/game-store/dist/index.js';
import { DialoguePresenceStore } from '../../services/api/dist/dialoguePresence.js';
import { emptyMemory } from '../../packages/dialogue/dist/index.js';

const WORLD = 'dialogue-lab';
const PLAYER = '11111111-1111-4111-8111-111111111111';
const NPC = 'npc-marta-bodega';
const NOW = Date.UTC(2026, 11, 25, 16, 0, 0);

const server = await startPostgres({ database: 'dialogue_lab' });
const auth = server.password === undefined ? '' : `:${encodeURIComponent(server.password)}`;
const pool = createPgPool({
  connectionString: `postgres://${encodeURIComponent(server.user)}${auth}@${server.host}:${server.port}/dialogue_lab`,
  maxConnections: 4,
  applicationName: 'dialogue-lab',
});
pool.on('error', (error) => {
  if (error.code !== '57P01') console.error(`pool: ${error.message}`);
});

try {
  const client = await pool.connect();
  try {
    const files = loadMigrations(path.join(REPO_ROOT, 'db', 'migrations'));
    await runMigrations(sqlClientFrom(client), files);

    await client.query(
      `INSERT INTO npc_agent (world_id, npc_id, display_name, location_id, state)
       VALUES ($1, $2, 'Marta', 'bodega-la-esquina', '{"needs":[]}'::jsonb)`,
      [WORLD, NPC],
    );
    await client.query(
      `INSERT INTO npc_provision (world_id, npc_id, product_id, units)
       VALUES ($1, $2, 'arroz', 12), ($1, $2, 'aceite', 2)`,
      [WORLD, NPC],
    );
    await client.query(
      `INSERT INTO economy_state_product
         (world_id, product_id, display_name, category, unit, price_minor, stock_units,
          restock_units, max_per_buyer)
       VALUES ($1, 'arroz', 'Arroz', 'alimento', 'lb', 2500, 40, 100, 10)`,
      [WORLD],
    );
    await client.query(
      `INSERT INTO economy_company
         (world_id, company_id, display_name, ownership, status, sector)
       VALUES ($1, 'bodega_company', 'Bodega La Esquina', 'state', 'active', 'comercio')`,
      [WORLD],
    );
    await client.query(
      `INSERT INTO economy_job
         (world_id, job_id, company_id, profession, positions, filled, wage_minor)
       VALUES ($1, 'job-dialogue-dependienta', 'bodega_company', 'dependienta', 2, 0, 1500)`,
      [WORLD],
    );
    await client.query(
      `INSERT INTO economy_job
         (world_id, job_id, company_id, profession, positions, filled, wage_minor, status)
       VALUES ($1, 'job-dialogue-lleno', 'bodega_company', 'almacenero', 1, 1, 1800, 'filled')`,
      [WORLD],
    );
    await client.query(
      `INSERT INTO account (account_id, username, username_normalized, email,
                            email_normalized, password_hash)
       VALUES (gen_random_uuid(), 'dialogue_player', 'dialogue_player',
               'dialogue@example.invalid', 'dialogue@example.invalid', repeat('x', 32))`,
    );
    await client.query(
      `INSERT INTO character (character_id, account_id, name, world_id)
       SELECT $1::uuid, account_id, 'Ana', $2 FROM account
        WHERE username_normalized = 'dialogue_player'`,
      [PLAYER, WORLD],
    );
    await client.query(
      `INSERT INTO game_relationship (world_id, owner_id, target_id, kind)
       VALUES ($1, $2, $3, 'friend')`,
      [WORLD, PLAYER, NPC],
    );
    await client.query(
      `INSERT INTO world_player_state
         (world_id, player_id, x_milli, y_milli, facing, last_move_at_ms)
       VALUES ($1, $2, 5500, 5700, 'south', $3)`,
      [WORLD, PLAYER, NOW],
    );
    await client.query(
      `INSERT INTO player_presence (presence_id, character_id, expires_at)
       VALUES (gen_random_uuid(), $1::uuid, now() + interval '5 minutes')`,
      [PLAYER],
    );

    const presence = new DialoguePresenceStore({ pool });
    assert.equal(
      await presence.isPlayerAtPlace(WORLD, PLAYER, 'bodega-la-esquina'),
      true,
      'la presencia autoritativa acepta al jugador dentro del radio',
    );
    assert.equal(
      await presence.isPlayerAtPlace(WORLD, PLAYER, 'mercado-agro'),
      false,
      'la presencia no acepta un lugar lejano',
    );
    assert.equal(
      await presence.isPlayerAtPlace(WORLD, PLAYER, 'lugar-inexistente'),
      false,
      'un lugar desconocido no habilita diálogo',
    );

    const store = new NpcDialogueStore(pool);
    assert.equal(await store.load(WORLD, PLAYER, NPC, NOW), null);
    assert.equal(await store.facts(WORLD, PLAYER, 'npc-inexistente'), null);

    const facts = await store.facts(WORLD, PLAYER, NPC);
    assert.ok(facts);
    assert.equal(facts.displayName, 'Marta');
    assert.equal(facts.placeId, 'bodega-la-esquina');
    assert.equal(facts.playerDisplayName, 'Ana');
    assert.equal(facts.relationshipKind, 'friend');
    assert.equal(facts.provisions.length, 2);
    assert.equal(facts.products[0]?.priceMinor, 2500);
    assert.equal(facts.work?.vacancies, 2, 'las vacantes salen del catálogo laboral real');
    assert.deepEqual(facts.work?.professions, ['dependienta']);

    const memory = {
      ...emptyMemory(NOW),
      turnIndex: 0,
      recentIntentIds: ['saludo'],
      flags: { presentado: true },
    };
    await store.save({
      worldId: WORLD,
      playerId: PLAYER,
      npcId: NPC,
      expectedTurnIndex: 0,
      memory,
      contentVersion: '0123456789abcdef',
      turn: { source: 'text', intentId: 'saludo', nodeId: 'nodo-saludo', variantId: 'v1' },
      nowMs: NOW,
    });
    const loaded = await store.load(WORLD, PLAYER, NPC, NOW);
    assert.ok(loaded);
    assert.equal(loaded.turnIndex, 1);
    assert.equal(loaded.contentVersion, '0123456789abcdef');
    assert.deepEqual(loaded.memory.recentIntentIds, ['saludo']);
    assert.equal(loaded.memory.flags['presentado'], true);

    const turns = await client.query(
      `SELECT turn_index, source, intent_id, node_id, variant_id
         FROM npc_dialogue_turn
        WHERE world_id = $1 AND player_id = $2 AND npc_id = $3`,
      [WORLD, PLAYER, NPC],
    );
    assert.equal(turns.rows.length, 1);
    assert.deepEqual(turns.rows[0], {
      turn_index: 1,
      source: 'text',
      intent_id: 'saludo',
      node_id: 'nodo-saludo',
      variant_id: 'v1',
    });
    const columns = await client.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'npc_dialogue_turn'
          AND column_name IN ('body', 'text', 'message')`,
    );
    assert.equal(columns.rows.length, 0, 'la auditoría no guarda texto');

    let conflict = false;
    try {
      await store.save({
        worldId: WORLD,
        playerId: PLAYER,
        npcId: NPC,
        expectedTurnIndex: 0,
        memory,
        contentVersion: '0123456789abcdef',
        turn: { source: 'text', intentId: 'saludo', nodeId: 'nodo-saludo', variantId: 'v1' },
        nowMs: NOW,
      });
    } catch (error) {
      conflict = error instanceof DialogueConflictError;
    }
    assert.equal(conflict, true, 'un turno desactualizado no pisa la sesión');

    await store.save({
      worldId: WORLD,
      playerId: PLAYER,
      npcId: NPC,
      expectedTurnIndex: 1,
      memory: { ...memory, turnIndex: 1 },
      contentVersion: '0123456789abcdef',
      turn: { source: 'option', intentId: 'precio', nodeId: 'nodo-precio', variantId: 'v2' },
      nowMs: NOW + 1_000,
    });
    const final = await store.load(WORLD, PLAYER, NPC, NOW);
    assert.equal(final?.turnIndex, 2);
    console.log('RESULTADO: DIÁLOGO OK — hechos, memoria, auditoría y conflicto verificado');
  } finally {
    client.release();
  }
} finally {
  await pool.end();
  await server.stop();
}
