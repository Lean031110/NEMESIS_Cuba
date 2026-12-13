/**
 * Laboratorio GAME: reloj, vida, siesta, inventario y auditoría contra
 * PostgreSQL real. Sin mocks de los stores.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/game-core/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  labDatabaseUrl as connectionString,
  startPostgres,
  REPO_ROOT,
} from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import {
  ChatStore,
  GameStore,
  LifeStore,
  PolicyGate,
  PolicyStore,
} from '../../packages/game-store/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { buildApp } from '../../services/api/dist/app.js';
import { ChatHub } from '../../services/api/dist/chat.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';
import { StaticAdminResolver } from '../../services/api/dist/admin.js';
import { createGameStore } from '../../services/api/dist/wiring.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'game-lab';
const NOW = new Date('2026-12-08T12:00:00.000Z');

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  const versions = files.map((file) => file.version);
  assert.ok(
    versions.some((v) => v.startsWith('0007')),
    `falta la migración del núcleo lúdico (tenemos ${versions.join(', ')})`,
  );

  const server = await startPostgres({ database: `game_${RUN_ID}` });
  const mainUrl = new URL(connectionString(server, `game_${RUN_ID}`));
  mainUrl.searchParams.set('application_name', 'game-lab');
  const pool = createPgPool({
    connectionString: mainUrl.href,
    maxConnections: 8,
    applicationName: 'game-lab',
  });
  let shuttingDown = false;
  // PostgreSQL 18 puede emitir el cierre de una conexión ociosa durante el
  // apagado; fuera de esa ventana un error de pool sí debe ser visible.
  pool.on('error', (error) => {
    if (!shuttingDown) console.error('[game-lab] error de pool:', error.message);
  });

  let passed = 0;
  let failed = 0;

  async function group(name, fn) {
    console.log(`\n▶ ${name}`);
    try {
      await fn();
    } catch (error) {
      console.log(`  ✗ ${error.message}`);
      failed += 1;
    }
  }

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
      passed += 1;
    } catch (error) {
      console.log(`  ✗ ${name}: ${error.message}`);
      failed += 1;
    }
  }

  try {
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }

    const identity = new IdentityStore(pool);
    const registered = await identity.register(
      {
        username: 'game_player',
        email: 'game@example.invalid',
        password: await hashPassword('Game-Password-2026!'),
        worldId: WORLD,
      },
      NOW,
    );
    assert.equal(registered.ok, true, 'el jugador de prueba debe crearse');
    const characterId = registered.character.characterId;
    const neighbor = await identity.register(
      {
        username: 'game_neighbor',
        email: 'neighbor@example.invalid',
        password: await hashPassword('Game-Password-2026!'),
        worldId: WORLD,
      },
      NOW,
    );
    assert.equal(neighbor.ok, true, 'el vecino de prueba debe crearse');
    const targetCharacterId = neighbor.character.characterId;
    const apiFriend = await identity.register(
      {
        username: 'game_api_friend',
        email: 'api-friend@example.invalid',
        password: await hashPassword('Game-Password-2026!'),
        worldId: WORLD,
      },
      NOW,
    );
    assert.equal(apiFriend.ok, true, 'el tercer personaje de prueba debe crearse');
    const apiFriendId = apiFriend.character.characterId;
    const foreign = await identity.register(
      {
        username: 'foreign_player',
        email: 'foreign@example.invalid',
        password: await hashPassword('Game-Password-2026!'),
        worldId: 'other-world',
      },
      NOW,
    );
    assert.equal(foreign.ok, true, 'el personaje de otro mundo debe crearse');
    const stranger = await identity.register(
      {
        username: 'game_stranger',
        email: 'stranger@example.invalid',
        password: await hashPassword('Game-Password-2026!'),
        worldId: WORLD,
      },
      NOW,
    );
    assert.equal(stranger.ok, true, 'el personaje desconocido debe crearse');
    const strangerId = stranger.character.characterId;

    const policies = new PolicyStore({ pool });
    const economy = new EconomyStore({
      pool,
      worldId: WORLD,
      nodeEnv: 'development',
      policyGate: new PolicyGate(policies),
    });
    await economy.bootstrap(WORLD);
    await economy.adminAdjust({
      worldId: WORLD,
      adminActor: 'game-lab-admin',
      targetCharacterId: characterId,
      currency: 'CUP',
      deltaMinor: 10_000,
      reason: 'capital del laboratorio',
      category: 'lab',
      idempotencyKey: 'game-lab-adjust-1',
    });
    await economy.buyStateProduct({
      worldId: WORLD,
      characterId,
      productId: 'pan',
      units: 2,
      idempotencyKey: 'game-lab-buy-1',
    });

    const game = new GameStore({ pool, rewards: economy, policies });

    await test('el pool de una base externa desechable conserva las opciones de conexión', async () => {
      const name = 'pgopts_' + RUN_ID;
      const url = new URL(pool.options.connectionString);
      url.searchParams.delete('lock_timeout'); // Override only this probe, not the caller’s URL.
      const options = url.searchParams.getAll('options').at(-1);
      url.searchParams.set(
        'options',
        [options, '-c lock_timeout=1733ms'].filter(Boolean).join(' '),
      );
      const external = await startPostgres({ database: name, externalUrl: url.href });
      let poolProbe;
      try {
        const target = connectionString(external, name);
        assert.equal(new URL(target).search, url.search);
        poolProbe = createPgPool({
          connectionString: target,
          maxConnections: 1,
          applicationName: 'pg-options-lab',
        });
        const { rows } = await poolProbe.query(
          "SELECT current_database() AS db,current_setting('lock_timeout') AS setting",
        );
        assert.deepEqual(rows, [{ db: name, setting: '1733ms' }]);
      } finally {
        try {
          await poolProbe?.end();
        } finally {
          await external.stop();
        }
      }
    });
    await group('reloj del mundo', async () => {
      await test('avanza y calcula ticks', async () => {
        const start = await game.getClock(WORLD, 1_000);
        assert.equal(start.worldTimeMs, 1_000);
        assert.equal(start.tick, 0);
        const later = await game.getClock(WORLD, 61_000);
        assert.equal(later.worldTimeMs, 61_000);
        assert.equal(later.tick, 1);
      });

      await test('pausar y reanudar no confirman reloj ni historial si falla su auditoría', async () => {
        const w = 'clock-audit-rollback';
        await game.getClock(w, 1000);
        const state = async () =>
          (
            await pool.query(
              `SELECT c.version, c.paused_at_ms, (SELECT count(*)::int FROM game_clock_pause p WHERE p.world_id=c.world_id) AS intervals, (SELECT count(*)::int FROM game_clock_pause p WHERE p.world_id=c.world_id AND end_ms IS NULL) AS open FROM game_world_clock c WHERE world_id=$1`,
              [w],
            )
          ).rows[0];
        for (const op of ['pause', 'resume']) {
          const change = () =>
            op === 'pause'
              ? game.pauseClock(w, 2000, 'cierre de prueba', 'actor-lab')
              : game.resumeClock(w, 3000, 'actor-lab');
          const before = await state();
          await pool.query(
            `ALTER TABLE game_audit_log ADD CONSTRAINT lab_clock_audit_fault CHECK (world_id<>'clock-audit-rollback' OR action<>'game.world_clock.${op}') NOT VALID`,
          );
          try {
            await assert.rejects(change(), { code: '23514' });
            assert.deepEqual(await state(), before);
          } finally {
            await pool.query('ALTER TABLE game_audit_log DROP CONSTRAINT lab_clock_audit_fault');
          }
          await change();
          assert.equal(
            (
              await pool.query(
                'SELECT 1 FROM game_audit_log WHERE world_id=$1 AND action=$2 AND actor_id=$3',
                [w, 'game.world_clock.' + op, 'actor-lab'],
              )
            ).rowCount,
            1,
          );
        }
      });
      await test('la pausa congela el reloj y la reanudación lo continúa', async () => {
        const paused = await game.pauseClock(WORLD, 61_000, 'evento de prueba');
        assert.equal(paused.paused, true);
        const frozen = await game.getClock(WORLD, 121_000);
        assert.equal(frozen.worldTimeMs, 61_000);
        const resumed = await game.resumeClock(WORLD, 121_000);
        assert.equal(resumed.paused, false);
        const after = await game.getClock(WORLD, 181_000);
        assert.equal(after.worldTimeMs, 121_000);
      });
    });

    await group('vida y siesta', async () => {
      await test('el desgaste pasivo usa el tiempo activo', async () => {
        const initial = await game.getLife(WORLD, characterId, 181_000);
        assert.equal(initial.energy, 100);
        const later = await game.getLife(WORLD, characterId, 181_000 + 3_600_000);
        assert.equal(later.energy, 97);
        // Contrato: 100 = saciado; la saciedad perdida se resta.
        assert.equal(later.hunger, 96);
      });

      const handoff = await readFile(
        new URL('../migrations/check-clock-handoff.sql', import.meta.url),
        'utf8',
      );
      await test('el cambio de escritores se detiene con siestas pendientes incluso sobre 0030', async () => {
        await pool.query(handoff);
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "UPDATE game_world_clock SET paused_at_ms=last_real_ms, pause_reason='laboratorio' WHERE world_id=$1",
            [WORLD],
          );
          await assert.rejects(client.query(handoff), /inconsistent open pause/);
        } finally {
          try {
            await client.query('ROLLBACK');
          } finally {
            client.release();
          }
        }
      });

      await test('la siesta dura 30 s y no consume vida', async () => {
        const start = await game.startSiesta(WORLD, characterId, 4_000_000);
        assert.equal(start.siesta.endsAtMs - start.siesta.startedAtMs, 30_000);
        await assert.rejects(pool.query(handoff), /unsettled siestas/);
        const during = await game.getLife(WORLD, characterId, 4_020_000);
        assert.equal(during.energy, start.energy);
        assert.equal(during.siesta.startedAtMs, start.siesta.startedAtMs);
        assert.equal(during.worldTimeMs, start.worldTimeMs);
      });

      await test('al completar recupera 25 puntos una sola vez', async () => {
        const completed = await game.getLife(WORLD, characterId, 4_030_000);
        assert.equal(completed.siesta, null);
        assert.equal(completed.energy, Math.min(100, 97 + 25));
        const repeated = await game.getLife(WORLD, characterId, 4_030_001);
        assert.equal(repeated.energy, completed.energy);
        await pool.query(handoff);
      });

      await test('dos inicios concurrentes no duplican la siesta', async () => {
        const [a, b] = await Promise.all([
          game.startSiesta(WORLD, characterId, 5_000_000),
          game.startSiesta(WORLD, characterId, 5_000_000),
        ]);
        assert.equal(a.siesta.startedAtMs, b.siesta.startedAtMs);
        assert.equal(a.siesta.endsAtMs, b.siesta.endsAtMs);
      });
    });

    await group('inventario y auditoría', async () => {
      await test('la compra estatal aparece en el inventario del personaje', async () => {
        const items = await game.listInventory(WORLD, characterId);
        const pan = items.find((item) => item.productId === 'pan');
        assert.ok(pan, 'debe existir pan en el inventario');
        assert.equal(pan.units, 2);
        assert.equal(pan.displayName, 'Pan (unidad)');
      });

      await test('la auditoría registra y lista acciones', async () => {
        const entry = await game.appendAudit({
          worldId: WORLD,
          actorId: 'admin-lab',
          actorKind: 'admin',
          action: 'game.test.audit',
          subject: characterId,
          details: { ok: true },
        });
        assert.equal(entry.action, 'game.test.audit');
        const page = await game.listAudit(WORLD, { limit: 10, offset: 0 });
        assert.ok(page.total >= 1);
        assert.ok(page.items.some((item) => item.id === entry.id));
      });
    });

    await group('metabolismo y alimentación (PostgreSQL)', async () => {
      const METAB = 'metabolism-lab';
      const OTHER = 'metabolism-other';
      const T = 50_000_000;
      const HOUR = 3_600_000;

      const registerCharacter = async (username, worldId) => {
        const result = await identity.register(
          {
            username,
            email: `${username}@example.invalid`,
            password: await hashPassword('Game-Password-2026!'),
            worldId,
          },
          NOW,
        );
        assert.equal(result.ok, true, `no se pudo registrar ${username}`);
        return result.character.characterId;
      };

      const seedInventory = async (worldId, characterId, productId, units) => {
        await pool.query(
          `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
           VALUES ($1, 'character', $2, $3, $4)
           ON CONFLICT (world_id, owner_kind, owner_id, product_id)
           DO UPDATE SET units = $4, version = economy_inventory.version + 1, updated_at = now()`,
          [worldId, characterId, productId, units],
        );
      };

      const setLife = async (worldId, characterId, energy, hunger, lastAppliedMs) => {
        await pool.query(
          `UPDATE game_character_life
              SET energy = $3, hunger = $4, last_applied_ms = $5
            WHERE world_id = $1 AND character_id = $2`,
          [worldId, characterId, energy, hunger, lastAppliedMs],
        );
      };

      const inventoryUnits = async (worldId, characterId, productId) => {
        const items = await game.listInventory(worldId, characterId);
        return items.find((item) => item.productId === productId)?.units ?? 0;
      };

      await test('siesta respeta la hora de una pausa confirmada', async () => {
        const world = 'siesta-pause-start-race';
        const id = await registerCharacter('siesta_pause_race', world);
        const sampledAt = 8_000_000;
        await game.getLife(world, id, sampledAt);
        const pauseAt = sampledAt + 3_600_000;
        const paused = await game.pauseClock(world, pauseAt, 'pausa previa');

        // La petición usa una hora muestreada antes de confirmar la pausa.
        const started = await game.startSiesta(world, id, sampledAt + 1_000);
        assert.equal(started.siesta.startedAtMs, pauseAt);
        assert.equal(started.energy, 97);
        assert.equal(started.hunger, 96);
        assert.equal(started.timeOffsetMs, 0);
        assert.equal(started.worldTimeMs, paused.worldTimeMs);

        const completed = await game.getLife(world, id, pauseAt + 30_000);
        assert.equal(completed.siesta, null);
        assert.equal(completed.timeOffsetMs, 0);
        assert.equal(completed.worldTimeMs, paused.worldTimeMs);
      });

      await test('una lectura o transición atrasada no precede una liquidación confirmada', async () => {
        const world = 'siesta-stale-after-settlement';
        const id = await registerCharacter('stale_settlement', world);
        await game.startSiesta(world, id, T);
        const completed = await game.getLife(world, id, T + 40000);
        assert.equal(completed.timeOffsetMs, 30000);
        assert.equal(completed.worldTimeMs, T + 10000);
        assert.equal((await game.getLife(world, id, T + 10000)).worldTimeMs, completed.worldTimeMs);
        const paused = await game.pauseClock(world, T + 10000, 'petición atrasada');
        assert.equal(paused.worldTimeMs, T + 40000);
        assert.equal((await game.getLife(world, id, T + 50000)).worldTimeMs, completed.worldTimeMs);
        await game.resumeClock(world, T + 45000);
        assert.equal((await game.getLife(world, id, T + 50000)).worldTimeMs, completed.worldTimeMs);
      });

      await economy.bootstrap(METAB);
      await economy.bootstrap(OTHER);
      await game.ensureFoodCatalog(METAB);
      await game.ensureFoodCatalog(OTHER);

      async function persisted(world, id, checkpoint) {
        const row = (
          await pool.query(
            `SELECT energy,hunger,last_applied_ms,siesta_ends_ms,time_offset_ms,updated_at
          FROM game_character_life WHERE world_id=$1 AND character_id=$2`,
            [world, id],
          )
        ).rows[0];
        assert.equal(Number(row.last_applied_ms), checkpoint);
        return {
          energy: Number(row.energy),
          hunger: Number(row.hunger),
          siesta: row.siesta_ends_ms,
          timeOffsetMs: Number(row.time_offset_ms),
          updatedAtMs: row.updated_at.getTime(),
        };
      }
      async function runBatch(world, time) {
        assert.equal(
          (await game.processMetabolism(world, time, { batchSize: 500, minAgeMs: 0 })).errors,
          0,
        );
      }
      await test('el primer consumidor o lote respeta el tick configurado', async () => {
        for (const op of ['eat', 'batch']) {
          const world = 'clock-first-' + op;
          const configured = new GameStore({ pool, tickMs: 1000 });
          const id = await registerCharacter('clock_first_' + op, world);
          if (op === 'eat') {
            await economy.bootstrap(world);
            await seedInventory(world, id, 'pan', 1);
            await configured.eat(world, id, { productId: 'pan', units: 1 }, 'first-eat-key', T);
          } else await configured.processMetabolism(world, T);
          assert.equal(
            (await pool.query('SELECT tick_ms FROM game_world_clock WHERE world_id=$1', [world]))
              .rows[0].tick_ms,
            '1000',
          );
          assert.equal((await configured.getClock(world, T + 1000)).tickMs, 1000);
        }
      });
      // Relative seconds: pause start, resume, expected excluded active seconds.
      for (const [scope, pause, resume, excluded] of [
        ['antes', -15, -5, 30],
        ['desde_antes', -10, 10, 20],
        ['dentro', 5, 15, 20],
        ['drenaje_tardio', 5, 25, 10],
        ['hasta_despues', 10, 40, 10],
        ['despues', 40, 60, 30],
      ])
        await test('siesta y pausa: ' + scope, async () => {
          const world = 'clock-siesta-' + scope;
          const id = await registerCharacter('clock_nap_' + scope, world);
          await game.getLife(world, id, T - 20000);
          if (pause < 0) await game.pauseClock(world, T + pause * 1000, 'prueba');
          if (resume < 0) await game.resumeClock(world, T + resume * 1000);
          await setLife(world, id, 40, 70, T);
          await game.startSiesta(world, id, T);
          if (pause >= 0) await game.pauseClock(world, T + pause * 1000, 'prueba');
          if (resume >= 0) await game.resumeClock(world, T + resume * 1000);
          await runBatch(world, T + 70000);
          const life = await persisted(world, id, T + 70000);
          assert.equal(life.siesta, null);
          assert.equal(life.timeOffsetMs, excluded * 1000);
          assert.ok(Math.abs(life.energy - (65 - (3 * 40000) / HOUR)) < 1e-8);
          assert.ok(Math.abs(life.hunger - (70 - (4 * 40000) / HOUR)) < 1e-8);
          const global = T + (70 - (resume - pause)) * 1000;
          if (scope === 'drenaje_tardio') {
            // 0026 would incorrectly include world time after the nap ended.
            assert.equal(Math.min(30000, global - T), 30000);
            assert.equal(life.timeOffsetMs, 10000);
            await game.getLife(world, id, T + 70000);
            assert.equal((await persisted(world, id, T + 70000)).timeOffsetMs, 10000);
          }
          assert.equal((await game.getClock(world, T + 70000)).worldTimeMs, global);
          assert.equal(
            (await game.getLife(world, id, T + 70000)).worldTimeMs,
            global - excluded * 1000,
          );
        });
      await test('un escritor antiguo no puede inducir una liquidación sobre historial divergente', async () => {
        const w = 'legacy-clock-split',
          id = await registerCharacter('split_clock', w);
        await game.getLife(w, id, T);
        await setLife(w, id, 40, 70, T);
        await game.startSiesta(w, id, T);
        await game.pauseClock(w, T + 5000, 'fixture');
        await pool.query(
          'UPDATE game_world_clock SET paused_at_ms=NULL,pause_reason=NULL,last_real_ms=$2,version=version+1 WHERE world_id=$1',
          [w, T + 25000],
        );
        const snapshot = async () =>
          (
            await pool.query(
              'SELECT version,time_offset_ms,siesta_started_ms,last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
              [w, id],
            )
          ).rows;
        const before = await snapshot();
        await assert.rejects(game.getLife(w, id, T + 70000), /Historial de pausas incoherente/);
        assert.equal((await game.processMetabolism(w, T + 70000)).errors, 1);
        assert.deepEqual(await snapshot(), before);
        await assert.rejects(
          game.pauseClock(w, T + 80000, 'otro'),
          /Historial de pausas incoherente/,
        );
      });
      await test('el ánimo de la respuesta coincide con la precisión pública', async () => {
        const world = 'metab-mood-boundary';
        const id = await registerCharacter('mood_boundary', world);
        await game.getLife(world, id, T);
        await setLife(world, id, 80, 25.0004, T);
        const view = await game.getLife(world, id, T);
        assert.equal(view.hunger, 25);
        assert.equal(view.mood, 'hambriento');
        assert.equal((await persisted(world, id, T)).hunger, 25.0004);
      });
      await test('el catálogo alimenticio distingue alimentos de no alimentos', async () => {
        const id = await registerCharacter('metab_catalog', METAB);
        await seedInventory(METAB, id, 'pan', 1);
        await seedInventory(METAB, id, 'jabon', 1);
        const items = await game.listInventory(METAB, id);
        const pan = items.find((item) => item.productId === 'pan');
        const jabon = items.find((item) => item.productId === 'jabon');
        assert.equal(pan.edible, true);
        assert.equal(pan.satietyPerUnit, 12);
        assert.equal(pan.energyPerUnit, 2);
        assert.equal(jabon.edible, false);
        assert.equal(jabon.satietyPerUnit, null);
        const effect = await pool.query(
          `SELECT test_only, description FROM game_food_effect
            WHERE world_id = $1 AND product_id = 'pan'`,
          [METAB],
        );
        assert.equal(effect.rows[0].test_only, false, 'el catálogo base no es TEST_ONLY');
        assert.ok(!effect.rows[0].description.includes('TEST_ONLY'));
      });

      await test('consume un alimento real y actualiza saciedad, energía e inventario', async () => {
        const id = await registerCharacter('metab_eat', METAB);
        await seedInventory(METAB, id, 'pan', 3);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 50, 50, T);
        const result = await game.eat(
          METAB,
          id,
          { productId: 'pan', units: 1 },
          'metab-eat-key-1',
          T,
        );
        assert.equal(result.life.updatedAtMs, (await persisted(METAB, id, T)).updatedAtMs);
        assert.equal(result.life.hunger, 62);
        assert.equal(result.life.energy, 52);
        assert.equal(result.consumed.satietyDelta, 12);
        assert.equal(result.consumed.energyDelta, 2);
        assert.equal(await inventoryUnits(METAB, id, 'pan'), 2);
        const audit = await game.listAudit(METAB, { limit: 200 });
        assert.ok(
          audit.items.some((entry) => entry.action === 'game.life.eat' && entry.subject === 'pan'),
        );
        const stored = await pool.query(
          `SELECT status FROM game_food_consumption
            WHERE world_id = $1 AND character_id = $2 AND idempotency_key = $3`,
          [METAB, id, 'metab-eat-key-1'],
        );
        assert.equal(stored.rows[0].status, 'committed');
        await pool.query(
          'UPDATE game_character_life SET energy=63.99549999999999, hunger=50.00000000000001 WHERE world_id=$1 AND character_id=$2',
          [METAB, id],
        );
        const meal = await game.eat(METAB, id, { productId: 'pan' }, 'exact-food-boundary', T);
        assert.equal(meal.life.energy, 65.995);
        assert.deepEqual(
          (
            await pool.query(
              `SELECT l.energy,l.hunger,l.updated_at=r.committed_at AND r.committed_at=a.created_at AS ordered
          FROM game_character_life l JOIN game_food_consumption r USING(world_id,character_id)
          JOIN game_audit_log a ON a.world_id=l.world_id AND a.correlation_id=r.idempotency_key AND a.action='game.life.eat'
          WHERE l.world_id=$1 AND l.character_id=$2 AND r.idempotency_key='exact-food-boundary'`,
              [METAB, id],
            )
          ).rows,
          [{ energy: '65.99549999999999', hunger: '62.00000000000001', ordered: true }],
        );
      });

      await test('el benchmark rechaza fracciones que Number redondearía a enteros', () => {
        const probe = spawnSync(
          process.execPath,
          [path.join(REPO_ROOT, 'tools/game-core/bench-metabolism.mjs')],
          {
            env: {
              ...process.env,
              METABOLISM_BENCH_COUNTS: '2147483647.00000001',
              METABOLISM_BENCH_BATCH: '0',
            },
            encoding: 'utf8',
            timeout: 10000,
          },
        );
        assert.equal(probe.status, 1);
        assert.match(probe.stderr, /Error: población inválida/);
        const batch = spawnSync(
          process.execPath,
          [path.join(REPO_ROOT, 'tools/game-core/bench-metabolism.mjs')],
          {
            env: {
              ...process.env,
              METABOLISM_BENCH_COUNTS: '1',
              METABOLISM_BENCH_BATCH: '500.000000000000001',
            },
            encoding: 'utf8',
            timeout: 10000,
          },
        );
        assert.equal(batch.status, 1);
        assert.match(batch.stderr, /Error: lote inválido/);
      });

      await test('el recibo redondea el incremento exacto al alcanzar el máximo', async () => {
        const id = await registerCharacter('exact_delta', METAB);
        await seedInventory(METAB, id, 'pan', 3);
        await game.getLife(METAB, id, T);
        for (const [ms, expected] of [
          [1799, 0.001],
          [1800, 0.002],
          [1801, 0.002],
        ]) {
          await pool.query(
            'UPDATE game_character_life SET energy=100,last_applied_ms=$3 WHERE world_id=$1 AND character_id=$2',
            [METAB, id, T - ms],
          );
          const meal = await game.eat(METAB, id, { productId: 'pan' }, 'rounded-meal-' + ms, T);
          assert.equal(meal.consumed.energyDelta, expected);
        }
      });

      await test('el delta del recibo conserva el signo y la saciedad en límites opuestos', async () => {
        const world = 'food-negative',
          id = await registerCharacter('meal_negative', world);
        await economy.bootstrap(world);
        await game.getLife(world, id, T);
        await pool.query(
          "UPDATE game_food_effect SET energy_per_unit=-2 WHERE world_id=$1 AND product_id='pan'",
          [world],
        );
        await seedInventory(world, id, 'pan', 1);
        await setLife(world, id, '0.00150000000000', '99.99850000000000', T);
        const clamped = await game.eat(world, id, { productId: 'pan' }, 'two-sided-boundary', T);
        assert.equal(clamped.consumed.energyDelta, -0.001);
        assert.equal(clamped.consumed.satietyDelta, 0.002);
      });

      await test('inventario insuficiente no modifica vida ni inventario', async () => {
        const id = await registerCharacter('metab_insuf', METAB);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 60, 60, T);
        await assert.rejects(
          () => game.eat(METAB, id, { productId: 'arroz', units: 1 }, 'metab-insuf-1', T),
          /suficientes|inventory_insufficient/,
        );
        const life = await game.getLife(METAB, id, T);
        assert.equal(life.hunger, 60);
        assert.equal(life.energy, 60);
        const consumed = await pool.query(
          `SELECT count(*)::int AS n FROM game_food_consumption WHERE world_id = $1 AND character_id = $2`,
          [METAB, id],
        );
        assert.equal(consumed.rows[0].n, 0, 'la transacción debe revertirse por completo');
      });

      await test('un producto no comestible no se consume y revierte la transacción', async () => {
        const id = await registerCharacter('metab_jabon', METAB);
        await assert.rejects(
          game.eat(METAB, id, { productId: 'missing-product', units: 1 }, 'missing-product-key', T),
          (e) => e.code === 'product_not_found' && e.status === 404,
        );
        await seedInventory(METAB, id, 'jabon', 2);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 60, 60, T);
        await assert.rejects(
          () => game.eat(METAB, id, { productId: 'jabon', units: 1 }, 'metab-jabon-1', T),
          /alimenticias|edible/,
        );
        assert.equal(await inventoryUnits(METAB, id, 'jabon'), 2);
        const life = await game.getLife(METAB, id, T);
        assert.equal(life.hunger, 60);
      });

      await test('dos consumos simultáneos del mismo producto aplican uno solo', async () => {
        const id = await registerCharacter('metab_race', METAB);
        await seedInventory(METAB, id, 'pan', 1);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 50, 50, T);
        const outcomes = await Promise.allSettled([
          game.eat(METAB, id, { productId: 'pan', units: 1 }, 'metab-race-a', T),
          game.eat(METAB, id, { productId: 'pan', units: 1 }, 'metab-race-b', T),
        ]);
        const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
        assert.equal(fulfilled.length, 1, 'solo una petición puede consumir la última unidad');
        assert.equal(await inventoryUnits(METAB, id, 'pan'), 0);
        const life = await game.getLife(METAB, id, T);
        assert.equal(life.hunger, 62, 'el efecto se aplica exactamente una vez');
      });

      await test('la misma clave de idempotencia no duplica el consumo', async () => {
        const id = await registerCharacter('metab_idem', METAB);
        await seedInventory(METAB, id, 'pan', 3);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 50, 50, T);
        await setLife(METAB, id, 50.0005, 50.0005, T);
        const first = await game.eat(METAB, id, { productId: 'pan', units: 1 }, 'metab-idem-1', T);
        await seedInventory(METAB, id, 'pan', 3);
        const second = await game.eat(METAB, id, { productId: 'pan', units: 1 }, 'metab-idem-1', T);
        const ruleReceipt = await pool.query(
          "SELECT result->'foodRule' AS rule,result->>'foodRuleVersion' AS revision FROM game_food_consumption WHERE world_id=$1 AND character_id=$2 AND idempotency_key='metab-idem-1'",
          [METAB, id],
        );
        assert.deepEqual(ruleReceipt.rows[0].rule, {
          format: 'food-effect-v1',
          productId: 'pan',
          satietyPerUnit: 12,
          energyPerUnit: 2,
        });
        assert.match(ruleReceipt.rows[0].revision, /^[0-9a-f]{64}$/);
        assert.equal(
          (
            await pool.query(
              "SELECT a.created_at = l.updated_at AS exact FROM game_audit_log a JOIN game_character_life l ON l.world_id=a.world_id AND l.character_id::text=a.actor_id WHERE a.world_id=$1 AND a.correlation_id='metab-idem-1' AND a.action='game.life.eat'",
              [METAB],
            )
          ).rows[0].exact,
          true,
        );
        const projections = await pool.query(
          `SELECT r.satiety_before=(a.details->>'satietyBefore')::numeric AND r.satiety_after=(a.details->>'satietyAfter')::numeric AND r.energy_before=(a.details->>'energyBefore')::numeric AND r.energy_after=(a.details->>'energyAfter')::numeric AS same FROM game_food_consumption r JOIN game_audit_log a ON a.world_id=r.world_id AND a.correlation_id=r.idempotency_key AND a.action='game.life.eat' WHERE r.world_id=$1 AND r.character_id=$2 AND r.idempotency_key='metab-idem-1'`,
          [METAB, id],
        );
        assert.deepEqual(projections.rows, [{ same: true }]);
        assert.equal(first.consumed.replayed, false);
        assert.equal(second.consumed.replayed, true);
        assert.equal(second.life.hunger, first.life.hunger);
        assert.equal(second.inventory.find((item) => item.productId === 'pan').units, 3);
        assert.equal(await inventoryUnits(METAB, id, 'pan'), 3);

        const concurrent = await registerCharacter('metab_idem2', METAB);
        await seedInventory(METAB, concurrent, 'pan', 3);
        await game.getLife(METAB, concurrent, T);
        await setLife(METAB, concurrent, 50, 50, T);
        const [a, b] = await Promise.all([
          game.eat(METAB, concurrent, { productId: 'pan' }, 'metab-idem-2', T),
          game.eat(METAB, concurrent, { productId: 'pan' }, 'metab-idem-2', T),
        ]);
        assert.equal([a.consumed.replayed, b.consumed.replayed].filter(Boolean).length, 1);
        assert.equal(await inventoryUnits(METAB, concurrent, 'pan'), 2);
      });

      await test('fallo tras descontar: rollback de inventario, vida y recibo', async () => {
        const id = await registerCharacter('metab_fallo', METAB);
        await seedInventory(METAB, id, 'pan', 2);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 50, 50, T);
        await pool.query(
          "ALTER TABLE game_food_consumption ADD CONSTRAINT lab_food_fault CHECK(idempotency_key<>'fallo-comida' OR status='pending') NOT VALID",
        );
        try {
          await assert.rejects(
            game.eat(METAB, id, { productId: 'pan' }, 'fallo-comida', T),
            (e) => e.code === '23514',
          );
          assert.equal(await inventoryUnits(METAB, id, 'pan'), 2);
          assert.equal((await game.getLife(METAB, id, T)).hunger, 50);
          assert.equal(
            (
              await pool.query(
                "SELECT 1 FROM game_food_consumption WHERE idempotency_key='fallo-comida'",
              )
            ).rowCount,
            0,
          );
        } finally {
          await pool.query('ALTER TABLE game_food_consumption DROP CONSTRAINT lab_food_fault');
        }
        await game.eat(METAB, id, { productId: 'pan' }, 'fallo-comida', T);
        await assert.rejects(
          game.eat(METAB, id, { productId: 'pan', units: 2 }, 'fallo-comida', T),
          (e) => e.code === 'idempotency_conflict' && e.status === 422,
        );
      });
      await test('un bloqueo de inventario no oculta un recibo confirmado', async () => {
        const id = await registerCharacter('replay_snapshot', METAB);
        await seedInventory(METAB, id, 'pan', 2);
        const paid = await game.eat(METAB, id, { productId: 'pan' }, 'snapshot-replay', T);
        const url = new URL(pool.options.connectionString);
        url.searchParams.set('statement_timeout', '300');
        const reads = createPgPool({ connectionString: url.href, maxConnections: 1 });
        const writer = await pool.connect();
        try {
          await writer.query('BEGIN');
          await writer.query('LOCK TABLE economy_inventory IN ACCESS EXCLUSIVE MODE');
          const replay = await new GameStore({ pool: reads }).eat(
            METAB,
            id,
            { productId: 'pan' },
            'snapshot-replay',
            T + HOUR,
          );
          assert.deepEqual(replay, {
            ...paid,
            snapshotSource: 'committed_receipt',
            consumed: { ...paid.consumed, replayed: true },
          });
        } finally {
          try {
            await writer.query('ROLLBACK');
          } finally {
            writer.release();
            await reads.end();
          }
        }
        assert.equal(
          (await game.listInventory(METAB, id)).find((i) => i.productId === 'pan').units,
          1,
        );
      });
      await test('un recibo confirmado sobrevive a una política inválida sin segundo débito', async () => {
        const id = await registerCharacter('recibo_politica', METAB);
        await seedInventory(METAB, id, 'pan', 2);
        const paid = await game.eat(METAB, id, { productId: 'pan' }, 'recibo-politica', T);
        await pool.query(`ALTER DATABASE "game_${RUN_ID}" SET nemesis.metabolism_rates TO '['`);
        try {
          const replay = await game.eat(
            METAB,
            id,
            { productId: 'pan' },
            'recibo-politica',
            T + HOUR,
          );
          assert.deepEqual(replay, {
            ...paid,
            snapshotSource: 'committed_receipt',
            consumed: { ...paid.consumed, replayed: true },
          });
          const batch = await new LifeStore({ pool }).processMetabolism(METAB, T + HOUR, {
            batchSize: 10,
          });
          assert.equal(batch.errors, 1);
          assert.equal(batch.policyError, 'invalid_metabolism_policy');
          assert.equal(batch.scanned, 1);
          assert.equal(batch.processed, 0);
          assert.equal(
            (await game.listInventory(METAB, id)).find((i) => i.productId === 'pan').units,
            1,
          );
        } finally {
          await pool.query(`ALTER DATABASE "game_${RUN_ID}" RESET nemesis.metabolism_rates`);
        }
      });
      await test('el estado y el inventario persisten tras reiniciar el proceso', async () => {
        const id = await registerCharacter('metab_persist', METAB);
        await seedInventory(METAB, id, 'pan', 2);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 50, 50, T);
        const result = await game.eat(METAB, id, { productId: 'pan' }, 'metab-persist-1', T);
        const restartedPool = createPgPool({
          connectionString: pool.options.connectionString,
          maxConnections: 2,
          applicationName: 'metab-restart',
        });
        try {
          const restarted = new GameStore({ pool: restartedPool });
          const life = await restarted.getLife(METAB, id, T);
          assert.equal(life.hunger, result.life.hunger);
          const items = await restarted.listInventory(METAB, id);
          assert.equal(items.find((item) => item.productId === 'pan').units, 1);
        } finally {
          await restartedPool.end();
        }
      });

      await test('la tasa diminuta conserva la misma saciedad y ánimo a ambos lados del umbral', async () => {
        const world = 'precision-tiny',
          id = await registerCharacter('precision_tiny', world);
        await game.getLife(world, id, T);
        await pool.query(
          `ALTER DATABASE "game_${RUN_ID}" SET nemesis.metabolism_rates TO '{"precision-tiny":[0,1e-12]}'`,
        );
        const read = async () =>
          (
            await pool.query(
              'SELECT hunger,energy,mood FROM game_character_life WHERE world_id=$1 AND character_id=$2',
              [world, id],
            )
          ).rows[0];
        try {
          await setLife(world, id, 100, 25.0005000000001, T);
          await game.getLife(world, id, T + HOUR);
          const one = await read();
          await setLife(world, id, 100, 25.0005000000001, T);
          for (let i = 1; i <= 3600; i++) await game.getLife(world, id, T + i * 1000);
          assert.deepEqual(await read(), one);
          assert.equal(one.hunger, '25.00049999999910');
          assert.equal(one.mood, 'hambriento');
          assert.equal(Number(one.energy), 100);
        } finally {
          await pool.query(`ALTER DATABASE "game_${RUN_ID}" RESET nemesis.metabolism_rates`);
        }
      });
      await test('3600 checkpoints persistidos reproducen una hora de desgaste', async () => {
        for (const [label, rates, expected] of [
          ['default', {}, { energy: 97, hunger: 96 }],
          ['slow', { energyDecayPerHour: 1, satietyDecayPerHour: 1 }, { energy: 99, hunger: 99 }],
        ]) {
          const world = 'precision-' + label;
          const id = await registerCharacter('precision_' + label, world);
          const store = new LifeStore({ pool });
          await game.getLife(world, id, T);
          if (label === 'slow') {
            // game_<RUN_ID> is the disposable database created by this lab.
            const configure = (value) =>
              pool.query(
                `ALTER DATABASE "game_${RUN_ID}" SET nemesis.metabolism_rates TO '${value}'`,
              );
            try {
              await configure('[');
              await assert.rejects(
                game.getLife(world, id, T + HOUR),
                (e) => e.code === 'invalid_metabolism_policy',
              );
              await configure('{"precision-slow":[1,21]}');
              await assert.rejects(
                game.getLife(world, id, T + HOUR),
                (e) => e.code === 'invalid_metabolism_policy',
              );
            } finally {
              await configure('{"precision-slow":[1,1]}');
            }
            const wrongWriter = new LifeStore({ pool, lifeRates: { energyDecayPerHour: 20 } });
            const matching = new LifeStore({
              pool,
              lifeRates: { energyDecayPerHour: 1, satietyDecayPerHour: 1 },
            });
            for (const [source, expected] of [
              [store, 200],
              [matching, 200],
              [wrongWriter, 503],
            ]) {
              const probe = buildApp({
                pool,
                nodeEnv: 'test',
                logger: false,
                expectedMigrations: migrationIdentities(files),
                checkMetabolismPolicy: () => source.checkMetabolismPolicy(world),
              });
              try {
                for (const url of ['/ready', '/health/ready']) {
                  const result = await probe.inject({ method: 'GET', url });
                  assert.equal(result.statusCode, expected);
                  if (expected === 503)
                    assert.equal(result.json().reason, 'metabolism_unavailable');
                }
              } finally {
                await probe.close();
              }
            }
            await assert.rejects(
              wrongWriter.get(world, id, T + HOUR),
              (e) => e.code === 'metabolism_policy_mismatch',
            );
            assert.equal(
              Number(
                (
                  await pool.query(
                    'SELECT last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
                    [world, id],
                  )
                ).rows[0].last_applied_ms,
              ),
              T,
            );
            // The API has its default process config but must read the world policy.
            assert.equal((await game.getLife(world, id, T + HOUR)).energy, 99);
            await setLife(world, id, 100, 100, T);
          }
          const stored = async () =>
            (
              await pool.query(
                'SELECT energy, hunger FROM game_character_life WHERE world_id=$1 AND character_id=$2',
                [world, id],
              )
            ).rows[0];
          await store.processMetabolism(world, T + HOUR, { batchSize: 1, minAgeMs: 0, rates });
          const one = await stored();
          const resumed = new LifeStore({ pool });
          await setLife(world, id, 100, 100, T);
          for (let i = 1; i <= 3600; i++) {
            // Cada llamada relee la fila; otra instancia comprueba un reinicio a mitad del recorrido.
            const reader = i <= 1800 ? store : resumed;
            const batch = await reader.processMetabolism(world, T + i * 1000, {
              batchSize: 1,
              minAgeMs: 0,
              rates,
            });
            assert.equal(batch.processed, 1);
            assert.equal(batch.errors, 0);
          }
          const many = await stored();
          for (const stat of ['energy', 'hunger']) {
            assert.equal(Number(one[stat]), expected[stat]);
            assert.ok(
              Math.abs(Number(many[stat]) - Number(one[stat])) < 1e-8,
              stat + ' diverge: ' + many[stat],
            );
          }
        }
      });

      await test('dos trabajadores no aplican dos veces el mismo intervalo', async () => {
        const world = 'metab-two-workers';
        const id = await registerCharacter('metab_workers', world);
        await game.getLife(world, id, T);
        await setLife(world, id, 100, 100, T - HOUR);
        const secondPool = createPgPool({
          connectionString: pool.options.connectionString,
          maxConnections: 4,
          applicationName: 'metab-worker-2',
        });
        try {
          const secondWorker = new LifeStore({ pool: secondPool });
          const [r1, r2] = await Promise.all([
            game.processMetabolism(world, T, { batchSize: 500, minAgeMs: 0 }),
            secondWorker.processMetabolism(world, T, { batchSize: 500, minAgeMs: 0 }),
          ]);
          const life = await persisted(world, id, T);
          assert.equal(life.energy, 97, 'una hora de desgaste, no dos');
          assert.equal(life.hunger, 96);
          assert.equal(r1.errors + r2.errors, 0);
          assert.equal(r1.processed + r2.processed, 1);
        } finally {
          await secondPool.end();
        }
      });

      await test('reinicio del ejecutable worker conserva el checkpoint y el reloj no retrocede', async () => {
        const w = 'metab-process-restart';
        const id = await registerCharacter('metab_restart_real', w);
        const first = Date.now() - HOUR;
        await game.getLife(w, id, first);
        await setLife(w, id, 80, 80, first);
        async function tick(disconnectIdle = false) {
          const workerUrl = new URL(pool.options.connectionString);
          workerUrl.searchParams.delete('application_name');
          const child = spawn(
            process.execPath,
            [
              ...(disconnectIdle ? ['--import', './tools/game-core/worker-idle-probe.mjs'] : []),
              'services/worker/dist/main.js',
            ],
            {
              env: {
                ...process.env,
                NODE_ENV: 'test',
                DATABASE_URL: workerUrl.href,
                WORLD_ID: w,
                WORKER_OWNER: 'restart-probe',
                TICK_MS: '1000',
                WORKER_POLL_MS: '250',
                WORKER_MAX_JOBS_PER_ITERATION: '1',
                WORKER_MAX_MESSAGES: '1',
                WORKER_MAX_CATCHUP_TICKS: '1',
                METABOLISM_ENABLED: 'true',
                METABOLISM_BATCH: '100',
                METABOLISM_ENERGY_DECAY_PER_HOUR: '3',
                METABOLISM_SATIETY_DECAY_PER_HOUR: '4',
                METABOLISM_MIN_AGE_MS: '0',
                METABOLISM_INTERVAL_MS: '1000',
              },
              stdio: ['ignore', 'pipe', 'pipe', ...(disconnectIdle ? ['ipc'] : [])],
            },
          );
          let idle = false;
          child.on('message', (message) => {
            if (message === 'idle') idle = true;
          });
          const ended = once(child, 'exit');
          const observed = [];
          let stderrBuffer = '';
          child.stderr.on('data', (chunk) => {
            stderrBuffer += chunk;
            const lines = stderrBuffer.split('\n');
            stderrBuffer = lines.pop();
            for (const line of lines) {
              try {
                const event = JSON.parse(line);
                observed.push(
                  event.event === 'worker.pool_idle_error'
                    ? event.event + ':' + event.pool
                    : event.event,
                );
              } catch {
                /* non-JSON diagnostic */
              }
            }
          });
          async function waitBatch() {
            let timer;
            let output = '';
            let onData;
            try {
              await Promise.race([
                ended.then(() => {
                  throw Error('worker detenido antes de avanzar');
                }),
                new Promise((resolve, reject) => {
                  timer = setTimeout(
                    () => reject(Error('worker sin lote limpio: ' + observed.slice(-5).join(', '))),
                    20000,
                  );
                  onData = (chunk) => {
                    output += chunk;
                    const lines = output.split('\n');
                    output = lines.pop();
                    for (const line of lines) {
                      let record;
                      try {
                        record = JSON.parse(line);
                      } catch {
                        continue;
                      }
                      observed.push(record.event);
                      if (record.event !== 'metabolism.batch') continue;
                      if (record.errors || record.processed < 1)
                        reject(Error('lote sin avance limpio: ' + line));
                      else resolve();
                    }
                  };
                  child.stdout.on('data', onData);
                }),
              ]);
            } finally {
              clearTimeout(timer);
              if (onData) child.stdout.off('data', onData);
            }
          }
          async function stopWorker() {
            child.kill('SIGTERM');
            let deadline;
            try {
              const result = await Promise.race([
                ended,
                new Promise((resolve) => {
                  deadline = setTimeout(() => resolve(null), 20000);
                }),
              ]);
              if (result === null) {
                child.kill('SIGKILL');
                await ended;
                throw Error('worker no terminó dentro del plazo');
              }
              assert.deepEqual(result, [0, null], 'el worker debe terminar limpiamente');
            } finally {
              clearTimeout(deadline);
            }
          }
          let failure;
          try {
            await waitBatch();
            if (disconnectIdle) {
              const barrier = Date.now() + 20000;
              while (!idle && child.exitCode === null && Date.now() < barrier)
                await new Promise((resolve) => setTimeout(resolve, 50));
              assert.ok(idle, 'worker detenido antes del segundo préstamo');
              assert.equal(observed.filter((e) => e === 'metabolism.seed_failed').length, 1);
              // Isolated database created by this lab; only this worker's idle metabolism pool.
              const checkpoint = async () =>
                Number(
                  (
                    await pool.query(
                      'SELECT last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
                      [w, id],
                    )
                  ).rows[0].last_applied_ms,
                );
              let terminated = [];
              const idleDeadline = Date.now() + 20000;
              while (!terminated.length && Date.now() < idleDeadline && child.exitCode === null) {
                const lost = await pool.query(
                  "SELECT pid,pg_terminate_backend(pid,5000) AS lost FROM pg_stat_activity WHERE datname=current_database() AND application_name='nemesis-worker-metabolism' AND state='idle'",
                );
                terminated = lost.rows.filter((r) => r.lost).map((r) => r.pid);
                if (!terminated.length) await new Promise((resolve) => setTimeout(resolve, 50));
              }
              assert.ok(terminated.length);
              const beforeLoss = await checkpoint(); // PG confirmed backend exit above.
              const until = Date.now() + 20000;
              while (
                !observed.includes('worker.pool_idle_error:metabolism') &&
                Date.now() < until &&
                child.exitCode === null
              )
                await new Promise((resolve) => setTimeout(resolve, 50));
              assert.ok(observed.includes('worker.pool_idle_error:metabolism'));
              child.send('resume');
              const replacementDeadline = Date.now() + 20000;
              let replacement = false;
              while (Date.now() < replacementDeadline && child.exitCode === null) {
                const other = await pool.query(
                  "SELECT pid FROM pg_stat_activity WHERE datname=current_database() AND application_name='nemesis-worker-metabolism' AND NOT(pid=ANY($1::int[]))",
                  [terminated],
                );
                if (
                  observed.includes('worker.pool_idle_error:metabolism') &&
                  other.rowCount &&
                  (await checkpoint()) > beforeLoss
                ) {
                  replacement = true;
                  break;
                }
                await new Promise((resolve) => setTimeout(resolve, 50));
              }
              assert.ok(
                replacement,
                'el mismo proceso reemplaza la conexión y persiste un checkpoint posterior: ' +
                  beforeLoss +
                  ' -> ' +
                  (await checkpoint()),
              );
            }
          } catch (error) {
            failure = error;
          }
          try {
            if (disconnectIdle && child.connected) child.disconnect();
            await stopWorker();
          } catch (cleanup) {
            if (!failure) throw cleanup;
            throw new AggregateError(
              [failure, cleanup],
              `${failure.message}; cierre: ${cleanup.message}`,
            );
          }
          if (failure) throw failure;
          return (
            await pool.query(
              'SELECT energy,hunger,last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
              [w, id],
            )
          ).rows[0];
        }
        const a = await tick(true);
        const b = await tick();
        assert.ok(Number(b.last_applied_ms) > Number(a.last_applied_ms));
        for (const point of [a, b]) {
          const hours = (Number(point.last_applied_ms) - first) / HOUR;
          assert.ok(hours >= 1);
          assert.ok(Math.abs(Number(point.energy) - Math.max(0, 80 - 3 * hours)) < 1e-8);
          assert.ok(Math.abs(Number(point.hunger) - Math.max(0, 80 - 4 * hours)) < 1e-8);
        }
        await game.startSiesta(w, id, first);
        const checkpoint = (
          await pool.query(
            'SELECT last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
            [w, id],
          )
        ).rows[0];
        assert.equal(checkpoint.last_applied_ms, b.last_applied_ms);
      });
      await test('cancelar mientras espera el reloj no avanza el personaje', async () => {
        const world = 'metab-cancel-wait';
        const id = await registerCharacter('metab_cancel_wait', world);
        await game.getLife(world, id, T);
        const lock = await pool.connect();
        const controller = new AbortController();
        let outcome;
        try {
          await lock.query('BEGIN');
          await lock.query('SELECT 1 FROM game_world_clock WHERE world_id=$1 FOR UPDATE', [world]);
          const pid = (await lock.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
          outcome = Promise.allSettled([
            game.processMetabolism(world, T + HOUR, { signal: controller.signal }),
          ]);
          let waiting = false;
          const deadline = performance.now() + 10000;
          while (!waiting && performance.now() < deadline) {
            waiting = (
              await pool.query(
                'SELECT EXISTS(SELECT FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS waiting',
                [pid],
              )
            ).rows[0].waiting;
            if (!waiting) await new Promise((resolve) => setTimeout(resolve, 25));
          }
          assert.ok(waiting && performance.now() < deadline);
        } finally {
          controller.abort();
          try {
            await lock.query('ROLLBACK');
          } finally {
            lock.release();
          }
          if (outcome) await outcome;
        }
        const [result] = await outcome;
        assert.equal(result.status, 'fulfilled');
        assert.equal(result.value.errors, 0);
        assert.equal(result.value.processed, 0);
        assert.equal(
          Number(
            (
              await pool.query(
                'SELECT last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
                [world, id],
              )
            ).rows[0].last_applied_ms,
          ),
          T,
        );
      });
      await test('recupera el tiempo de una interrupción sin saltos ni duplicados', async () => {
        const id = await registerCharacter('metab_recover', METAB);
        await game.getLife(METAB, id, T);
        await setLife(METAB, id, 100, 100, T - 2 * HOUR);
        await runBatch(METAB, T);
        const life = await persisted(METAB, id, T);
        assert.equal(life.energy, 94);
        assert.equal(life.hunger, 92);
        await runBatch(METAB, T);
        const repeated = await persisted(METAB, id, T);
        assert.equal(repeated.energy, 94, 'no debe volver a aplicar el mismo intervalo');
      });

      await test('el lote avanza y no se queda atascado en las filas ya al día', async () => {
        const PAGE = 'metabolism-pagination';
        const firstId = await registerCharacter('metab_page_a', PAGE);
        const secondId = await registerCharacter('metab_page_b', PAGE);
        await game.getLife(PAGE, firstId, T);
        await game.getLife(PAGE, secondId, T);
        await pool.query(
          `UPDATE game_character_life SET last_applied_ms = $3
            WHERE world_id = $1 AND character_id = ANY($2::uuid[])`,
          [PAGE, [firstId, secondId], T - 1],
        );

        assert.equal(
          (await game.processMetabolism(PAGE, T, { signal: AbortSignal.abort() })).processed,
          0,
        );
        await pool.query(
          'UPDATE game_character_life SET last_applied_ms=$3 WHERE world_id=$1 AND character_id=$2',
          [PAGE, firstId, T - 2],
        );
        const boundedUrl = new URL(pool.options.connectionString);
        boundedUrl.searchParams.set('statement_timeout', '3000');
        const boundedPool = createPgPool({
          connectionString: boundedUrl.href,
          maxConnections: 1,
          statementTimeoutMs: 3000,
          applicationName: 'skip-locked-lab',
        });
        const holder = await pool.connect();
        try {
          await holder.query('BEGIN');
          await holder.query(
            'SELECT 1 FROM game_character_life WHERE world_id=$1 AND character_id=$2 FOR UPDATE',
            [PAGE, firstId],
          );
          assert.equal(
            (await boundedPool.query('SHOW statement_timeout')).rows[0].statement_timeout,
            '3s',
          );
          const first = await new LifeStore({ pool: boundedPool }).processMetabolism(PAGE, T, {
            batchSize: 1,
            minAgeMs: 0,
          });
          assert.equal(first.processed, 1);
          await persisted(PAGE, secondId, T);
        } finally {
          try {
            await holder.query('ROLLBACK');
          } finally {
            holder.release();
            await boundedPool.end();
          }
        }
        const second = await game.processMetabolism(PAGE, T, { batchSize: 1, minAgeMs: 0 });
        assert.equal(second.processed, 1, 'el segundo lote debe alcanzar la otra fila');
      });

      await test('el lote limita la espera del reloj aunque la URL desactive el timeout', async () => {
        const world = 'clock-timeout-url';
        await game.getClock(world, T);
        const url = new URL(pool.options.connectionString);
        url.searchParams.delete('query_timeout');
        url.searchParams.set('statement_timeout', '0');
        url.searchParams.set('lock_timeout', '0');
        const slow = createPgPool({
          connectionString: url.href,
          maxConnections: 1,
          statementTimeoutMs: 200,
        });
        const holder = await pool.connect();
        let timer;
        try {
          await holder.query('BEGIN');
          await holder.query('SELECT 1 FROM game_world_clock WHERE world_id=$1 FOR UPDATE', [
            world,
          ]);
          let failure;
          const observed = {
            connect: async () => {
              const client = await slow.connect();
              return {
                query: async (...args) => {
                  try {
                    return await client.query(...args);
                  } catch (e) {
                    failure = { sql: String(args[0]), code: e.code };
                    throw e;
                  }
                },
                release: (discard) => client.release(discard),
              };
            },
          };
          const result = await Promise.race([
            new LifeStore({ pool: observed }).processMetabolism(world, T, {
              statementTimeoutMs: 200,
            }),
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(new Error('el worker no abandonó la espera')), 3000);
            }),
          ]);
          assert.equal(result.errors, 1);
          assert.equal(result.scanned, 0);
          assert.equal(failure?.code, '57014');
          assert.match(failure.sql, /game_world_clock/);
          assert.equal((await slow.query('SHOW statement_timeout')).rows[0].statement_timeout, '0');
        } finally {
          clearTimeout(timer);
          let discard = true;
          try {
            await holder.query('ROLLBACK');
            discard = false;
          } finally {
            try {
              holder.release(discard);
            } finally {
              await slow.end();
            }
          }
        }
      });

      await test('fallo al revertir una pausa no deja una fila histórica confirmable', async () => {
        const w = 'clock-rollback-unknown';
        await game.getClock(w, T);
        let discarded = false;
        const bad = new GameStore({
          pool: {
            connect: async () => {
              const c = await pool.connect();
              return {
                query: async (...args) => {
                  const sql = String(args[0]);
                  if (sql === 'ROLLBACK') throw Error('rollback perdido');
                  const result = await c.query(...args);
                  if (sql.includes('INSERT INTO game_clock_pause'))
                    throw Error('respuesta perdida');
                  return result;
                },
                release: (d) => {
                  discarded = d;
                  c.release(d);
                },
              };
            },
          },
        });
        await assert.rejects(bad.clock.pause(w, T + 1, 'prueba'), /respuesta perdida/);
        assert.equal(discarded, true);
        assert.deepEqual(
          (
            await pool.query(
              'SELECT paused_at_ms,(SELECT count(*)::int FROM game_clock_pause WHERE world_id=$1) AS n FROM game_world_clock WHERE world_id=$1',
              [w],
            )
          ).rows,
          [{ paused_at_ms: null, n: 0 }],
        );
      });
      await test('el timeout de lectura del driver descarta la transacción sin esperar ROLLBACK', async () => {
        const url = new URL(pool.options.connectionString);
        url.searchParams.set('statement_timeout', '5000');
        url.searchParams.set('query_timeout', '100');
        const slow = createPgPool({ connectionString: url.href, maxConnections: 1 });
        try {
          for (const step of ['seed', 'batch']) {
            let discarded = false,
              rolled = false;
            const wrapped = {
              connect: async () => {
                const c = await slow.connect();
                return {
                  query: async (sql, ...args) => {
                    if (sql === 'ROLLBACK') rolled = true;
                    if (sql === 'BEGIN') {
                      await c.query(sql);
                      return c.query('SELECT pg_sleep(3)');
                    }
                    return c.query(sql, ...args);
                  },
                  release: (d) => {
                    discarded = d;
                    c.release(d);
                  },
                };
              },
            };
            const store = new LifeStore({ pool: wrapped });
            if (step === 'seed')
              await assert.rejects(
                store.seedMetabolism('silent', T, { statementTimeoutMs: 200 }),
                /Query read timeout/,
              );
            else
              assert.equal(
                (await store.processMetabolism('silent', T, { statementTimeoutMs: 200 })).errors,
                1,
              );
            assert.equal(rolled, false);
            assert.equal(discarded, true);
            assert.equal((await slow.query('SELECT 1 AS ok')).rows[0].ok, 1);
          }
        } finally {
          await slow.end();
        }
      });
      await test('un timeout de escritura del más antiguo cede el turno al siguiente', async () => {
        const world = 'metabolism-read-timeout';
        const oldest = await registerCharacter('timeout_oldest', world);
        const next = await registerCharacter('timeout_next', world);
        await game.getLife(world, oldest, T);
        await game.getLife(world, next, T + 1);
        let fail = true;
        const store = new LifeStore({
          retryClock: () => 0,
          pool: {
            connect: async () => {
              const client = await pool.connect();
              return {
                query: async (...args) => {
                  if (fail && String(args[0]).includes('UPDATE game_character_life')) {
                    fail = false;
                    throw Error('Query read timeout');
                  }
                  return client.query(...args);
                },
                release: (discard) => client.release(discard),
              };
            },
          },
        });
        assert.equal((await store.processMetabolism(world, T + HOUR, { batchSize: 1 })).errors, 1);
        assert.equal(
          (await store.processMetabolism(world, T + HOUR, { batchSize: 1 })).processed,
          1,
        );
        await persisted(world, oldest, T);
        await persisted(world, next, T + HOUR);
      });
      await test('descarta la conexión si falla el rollback después de escribir vida', async () => {
        const world = 'metab-rollback-unknown',
          id = await registerCharacter('lost_rollback', world);
        await game.getLife(world, id, T);
        let discarded = false,
          begins = 0,
          writes = 0;
        const wrapped = {
          connect: async () => {
            const c = await pool.connect();
            return {
              query: async (...args) => {
                const sql = String(args[0]);
                if (sql === 'BEGIN') begins++;
                if (sql === 'ROLLBACK') throw Error('lost rollback');
                const res = await c.query(...args);
                if (sql.includes('UPDATE game_character_life')) {
                  writes++;
                  throw Error('lost update response');
                }
                return res;
              },
              release: (discard) => {
                discarded = discard;
                c.release(discard);
              },
            };
          },
        };
        const report = await new LifeStore({ pool: wrapped }).processMetabolism(world, T + HOUR, {
          batchSize: 2,
        });
        assert.equal(report.errors, 1);
        assert.equal(report.processed, 0);
        assert.equal(writes, 1);
        assert.equal(begins, 1);
        assert.equal(discarded, true);
        await persisted(world, id, T);
        assert.equal((await game.processMetabolism(world, T + HOUR)).processed, 1);
      });
      await test('la siembra del worker respeta cancelación, bloqueo y un timeout menor', async () => {
        const world = 'cancel-seed',
          id = await registerCharacter('cancel_seed', world);
        await economy.bootstrap(world);
        await pool.query('DELETE FROM game_food_effect WHERE world_id=$1', [world]);
        const ctrl = new AbortController();
        let beganLife = false;
        const wrapped = {
          connect: async () => {
            const c = await pool.connect();
            try {
              await c.query('SET statement_timeout=100');
            } catch (error) {
              c.release(true);
              throw error;
            }
            return {
              query: async (...args) => {
                const sql = String(args[0]);
                if (sql.includes('INSERT INTO game_character_life')) beganLife = true;
                const r = await c.query(...args);
                if (sql.includes('INSERT INTO game_food_effect')) {
                  assert.equal(
                    (await c.query('SHOW statement_timeout')).rows[0].statement_timeout,
                    '100ms',
                  );
                  ctrl.abort();
                }
                return r;
              },
              release: () => c.release(true),
            };
          },
        };
        await new LifeStore({ pool: wrapped }).seedMetabolism(world, T, {
          statementTimeoutMs: 200,
          signal: ctrl.signal,
        });
        assert.ok(ctrl.signal.aborted);
        assert.equal(beganLife, false);
        assert.equal(
          (await pool.query('SELECT 1 FROM game_food_effect WHERE world_id=$1', [world])).rowCount,
          0,
        );
        const url = new URL(pool.options.connectionString);
        url.searchParams.delete('query_timeout');
        url.searchParams.set('statement_timeout', '0');
        const bounded = createPgPool({ connectionString: url.href, maxConnections: 1 });
        const holder = await pool.connect();
        let timer;
        try {
          await bounded.query('SET lock_timeout=0');
          await holder.query('BEGIN');
          await holder.query('LOCK TABLE game_character_life IN ACCESS EXCLUSIVE MODE');
          timer = setTimeout(() => {
            void holder.query('ROLLBACK').catch(() => {});
          }, 3000);
          await assert.rejects(
            new LifeStore({ pool: bounded }).seedMetabolism(world, T, { statementTimeoutMs: 150 }),
            (e) => e.code === '57014',
          );
        } finally {
          clearTimeout(timer);
          try {
            await holder.query('ROLLBACK');
          } finally {
            holder.release();
            await bounded.end();
          }
        }
        assert.equal(
          (
            await pool.query(
              'SELECT 1 FROM game_character_life WHERE world_id=$1 AND character_id=$2',
              [world, id],
            )
          ).rowCount,
          0,
        );
      });

      await test('cancelar al devolver candidatos revierte incluso la inicialización del reloj', async () => {
        const world = 'metab-cancel-candidate';
        const controller = new AbortController();
        const wrapped = {
          connect: async () => {
            const client = await pool.connect();
            return {
              query: async (...args) => {
                const result = await client.query(...args);
                if (String(args[0]).includes('SELECT * FROM game_character_life WHERE'))
                  controller.abort();
                return result;
              },
              release: () => client.release(),
            };
          },
        };
        assert.equal(
          (
            await new LifeStore({ pool: wrapped }).processMetabolism(world, T, {
              signal: controller.signal,
            })
          ).scanned,
          0,
        );
        assert.ok(controller.signal.aborted);
        assert.equal(
          (await pool.query('SELECT 1 FROM game_world_clock WHERE world_id=$1', [world])).rowCount,
          0,
        );
        await game.processMetabolism(world, T);
        assert.equal(
          (await pool.query('SELECT 1 FROM game_world_clock WHERE world_id=$1', [world])).rowCount,
          1,
        );
      });
      await test('abortar mientras se lee la política no confirma un checkpoint', async () => {
        const world = 'cancel-policy';
        const id = await registerCharacter('cancel_policy', world);
        await game.getLife(world, id, T);
        const controller = new AbortController();
        let writes = 0;
        const wrapped = {
          connect: async () => {
            const client = await pool.connect();
            return {
              query: async (...args) => {
                if (String(args[0]).includes('UPDATE game_character_life')) writes++;
                const result = await client.query(...args);
                if (String(args[0]).includes('pg_db_role_setting')) controller.abort();
                return result;
              },
              release: () => client.release(),
            };
          },
        };
        const report = await new LifeStore({ pool: wrapped }).processMetabolism(world, T + HOUR, {
          signal: controller.signal,
        });
        assert.ok(controller.signal.aborted);
        assert.equal(report.processed, 0);
        assert.equal(report.errors, 0);
        assert.equal(writes, 0);
        await persisted(world, id, T);
      });
      await test('abortar antes del lote no inicializa un mundo', async () => {
        const world = 'cancelled-before-clock';
        const result = await game.processMetabolism(world, T, { signal: AbortSignal.abort() });
        assert.deepEqual(result, { scanned: 0, processed: 0, skipped: 0, errors: 0, lagMs: 0 });
        assert.equal(
          (await pool.query('SELECT 1 FROM game_world_clock WHERE world_id=$1', [world])).rowCount,
          0,
        );
      });

      await test('el ánimo inicial y el límite a 14 decimales coinciden con la relectura', async () => {
        const w = 'mood-seed-canonical';
        const id = await registerCharacter('mood_lazy', w);
        const select = async (id) =>
          (
            await pool.query(
              'SELECT mood, hunger FROM game_character_life WHERE world_id=$1 AND character_id=$2',
              [w, id],
            )
          ).rows[0];
        assert.equal((await game.getLife(w, id, T)).mood, 'bien');
        assert.equal((await select(id)).mood, 'bien');
        const bulk = await registerCharacter('mood_bulk', w);
        await game.ensureLifeRows(w, T);
        assert.equal((await select(bulk)).mood, 'bien');
        await setLife(w, id, 80, 25.00050555555556, T);
        const first = await game.getLife(w, id, T + 5);
        const again = await game.getLife(w, id, T + 5);
        assert.equal(first.hunger, 25);
        assert.equal(first.mood, 'hambriento');
        assert.equal(first.version, again.version);
        assert.equal(first.hunger, again.hunger);
        assert.equal(first.mood, again.mood);
        await game.ensureLifeRows(w, T + 5);
        const stored = await select(id);
        assert.equal(stored.mood, again.mood);
        assert.equal(Number(stored.hunger), 25.0005);
      });

      await test('el ánimo persistido coincide con las tres cifras públicas sin redondear el desgaste', async () => {
        const world = 'mood-rounding';
        const id = await registerCharacter('metab_mood_round', world);
        await game.getLife(world, id, T);
        await setLife(world, id, 70.000001, 70.000001, T);
        const next = await game.getLife(world, id, T + 1);
        const row = (
          await pool.query(
            'SELECT energy,hunger,mood FROM game_character_life WHERE world_id=$1 AND character_id=$2',
            [world, id],
          )
        ).rows[0];
        assert.ok(Number(row.hunger) < 70 && Number(row.hunger) > 69.9995);
        assert.equal(next.hunger, 70);
        assert.equal(next.mood, 'bien');
        assert.equal(row.mood, next.mood);
      });

      await test('un reloj de reintento fallido no reserva una conexión', async () => {
        const single = createPgPool({
          connectionString: pool.options.connectionString,
          maxConnections: 1,
          applicationName: 'retry-clock-lab',
        });
        const borrowed = new Set();
        single.on('acquire', (client) => borrowed.add(client));
        single.on('release', (_err, client) => borrowed.delete(client));
        try {
          const store = new LifeStore({
            pool: single,
            retryClock: () => {
              throw new Error('lab-clock');
            },
          });
          await assert.rejects(store.processMetabolism('retry-clock', T), /lab-clock/);
          assert.equal(single.totalCount - single.idleCount, 0);
        } finally {
          for (const client of borrowed) client.release(true);
          await single.end();
        }
      });
      await test('un error específico no monopoliza los lotes de tamaño uno', async () => {
        const world = 'metabolism-retry';
        // Force the ID sweep to encounter an already-current row before the healthy due row.
        const ids = [];
        for (const suffix of ['old', 'bad2', 'next', 'current'])
          ids.push(await registerCharacter('metab_retry_' + suffix, world));
        const [bad, current, other, bad2] = ids.sort();
        await game.getLife(world, current, T);
        await game.getLife(world, bad2, T);
        await setLife(world, bad2, 75, 75, T - 1.5 * HOUR);
        await game.getLife(world, bad, T);
        await game.getLife(world, other, T);
        await setLife(world, bad, 75, 75, T - 2 * HOUR);
        await setLife(world, other, 75, 75, T - HOUR);
        let retryNow = 0;
        const store = new LifeStore({ pool, retryClock: () => retryNow, retryCapacity: 1 });
        const run = () => store.processMetabolism(world, T, { batchSize: 1 });
        const read = async (id) =>
          Number(
            (
              await pool.query(
                'SELECT last_applied_ms FROM game_character_life WHERE world_id=$1 AND character_id=$2',
                [world, id],
              )
            ).rows[0].last_applied_ms,
          );
        await pool.query(`CREATE FUNCTION lab_reject_old() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'fallo simulado al persistir'; END $$`);
        try {
          await pool.query(`CREATE TRIGGER lab_reject_old BEFORE UPDATE ON game_character_life
            FOR EACH ROW WHEN (OLD.character_id IN ('${bad}'::uuid,'${bad2}'::uuid)) EXECUTE FUNCTION lab_reject_old()`);
          assert.equal((await run()).errors, 1);
          assert.equal(await read(bad), T - 2 * HOUR);
          retryNow += 60_000; // worker intervals can be longer than the retry delay
          assert.equal((await run()).errors, 1);
          retryNow += 60_000;
          for (let i = 0; i < 4 && (await read(other)) !== T; i++) await run();
          assert.equal(await read(other), T);
          assert.equal(await read(current), T);
        } finally {
          await pool.query('DROP TRIGGER IF EXISTS lab_reject_old ON game_character_life');
          await pool.query('DROP FUNCTION lab_reject_old()');
        }
        retryNow += 60_000;
        assert.equal((await run()).processed, 1);
        retryNow += 60_000;
        assert.equal((await run()).processed, 1);
        assert.equal(await read(bad), T);
        assert.equal(await read(bad2), T);
        // Once the failure hints are gone, the oldest checkpoint takes priority over UUID.
        await setLife(world, current, 75, 75, T - HOUR);
        await setLife(world, bad2, 75, 75, T - 3 * HOUR);
        assert.equal((await run()).processed, 1);
        assert.equal(await read(bad2), T);
        assert.equal(await read(current), T - HOUR);
      });

      await test('al eliminar las filas fallidas, el lote vuelve al checkpoint más antiguo', async () => {
        const world = 'retry-deleted';
        const ids = [];
        for (let n = 0; n < 4; n++) {
          const id = await registerCharacter('retry_del_' + n, world);
          ids.push(id);
          await game.getLife(world, id, T);
        }
        const [first, second, newer, older] = ids.sort();
        await setLife(world, first, 50, 50, T - 4 * HOUR);
        await setLife(world, second, 50, 50, T - 3 * HOUR);
        const store = new LifeStore({ pool, retryCapacity: 1, retryClock: () => 0 });
        const run = () => store.processMetabolism(world, T, { batchSize: 1 });
        await pool.query(
          `CREATE FUNCTION lab_deleted_retry() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fallo de prueba'; END $$`,
        );
        try {
          await pool.query(
            `CREATE TRIGGER lab_deleted_retry BEFORE UPDATE ON game_character_life FOR EACH ROW WHEN (OLD.world_id='retry-deleted') EXECUTE FUNCTION lab_deleted_retry()`,
          );
          assert.equal((await run()).errors, 1);
          assert.equal((await run()).errors, 1);
        } finally {
          await pool.query('DROP FUNCTION lab_deleted_retry() CASCADE');
        }
        await pool.query(
          'DELETE FROM game_character_life WHERE world_id=$1 AND character_id=ANY($2::uuid[])',
          [world, [first, second]],
        );
        await setLife(world, newer, 50, 50, T - HOUR);
        await setLife(world, older, 50, 50, T - 2 * HOUR);
        assert.equal((await run()).processed, 1);
        await persisted(world, older, T);
        await persisted(world, newer, T - HOUR);
      });

      await test('procesa a un jugador desconectado sin que abra la app', async () => {
        const id = await registerCharacter('metab_offline', METAB);
        await game.getLife(METAB, id, T);
        // No hay más lecturas de este personaje: solo el trabajador por lotes.
        await runBatch(METAB, T + HOUR);
        const life = await persisted(METAB, id, T + HOUR);
        assert.equal(life.energy, 97);
        assert.equal(life.hunger, 96);
      });

      await test('ensureLifeRows crea la vida de quien nunca abrió la app', async () => {
        const id = await registerCharacter('metab_newborn', METAB);
        const inserted = await game.ensureLifeRows(METAB, T);
        assert.ok(inserted >= 1);
        const row = await pool.query(
          `SELECT last_applied_ms FROM game_character_life WHERE world_id = $1 AND character_id = $2`,
          [METAB, id],
        );
        assert.equal(Number(row.rows[0].last_applied_ms), T);
      });

      await test('la siesta no consume vida ni duplica la recuperación en el lote', async () => {
        const id = await registerCharacter('metab_siesta', METAB);
        const tS = T + 5_000_000;
        await game.getLife(METAB, id, tS);
        await setLife(METAB, id, 40, 70, tS);
        const started = await game.startSiesta(METAB, id, tS);
        assert.equal(started.siesta.endsAtMs - started.siesta.startedAtMs, 30_000);
        const baseOffset = started.timeOffsetMs;

        await runBatch(METAB, tS + 10_000);
        const during = await persisted(METAB, id, tS + 10_000);
        assert.equal(during.energy, 40, 'durante la siesta no hay desgaste');
        assert.ok(during.siesta !== null);

        await runBatch(METAB, tS + 30_000);
        const completed = await persisted(METAB, id, tS + 30_000);
        assert.equal(completed.siesta, null);
        assert.equal(completed.energy, 65, 'recupera 25 puntos una sola vez');
        assert.equal(completed.timeOffsetMs, baseOffset + 30_000);

        await runBatch(METAB, tS + 31_000);
        const repeated = await persisted(METAB, id, tS + 31_000);
        assert.ok(repeated.energy < 65 && repeated.energy > 64, 'no se duplica la recuperación');
      });

      await test('aísla inventario y vida entre jugadores y entre mundos', async () => {
        const a = await registerCharacter('metab_iso_a', METAB);
        const b = await registerCharacter('metab_iso_b', METAB);
        await seedInventory(METAB, a, 'pan', 2);
        await seedInventory(METAB, b, 'pan', 2);
        await game.getLife(METAB, a, T);
        await game.getLife(METAB, b, T);
        await setLife(METAB, a, 50, 50, T);
        await setLife(METAB, b, 50, 50, T);
        await game.eat(METAB, a, { productId: 'pan' }, 'metab-iso-a', T);
        assert.equal(await inventoryUnits(METAB, b, 'pan'), 2, 'B conserva su inventario');
        assert.equal((await game.getLife(METAB, b, T)).hunger, 50, 'B conserva su vida');

        const otherId = await registerCharacter('metab_iso_other', OTHER);
        await seedInventory(OTHER, otherId, 'pan', 2);
        await game.getLife(OTHER, otherId, T);
        await setLife(OTHER, otherId, 50, 50, T);
        await assert.rejects(
          () => game.eat(METAB, otherId, { productId: 'pan' }, 'metab-iso-x', T),
          /suficientes/,
          'el inventario de otro mundo no es visible en este mundo',
        );
        const own = await game.eat(OTHER, otherId, { productId: 'pan' }, 'metab-iso-y', T);
        assert.equal(own.life.hunger, 62);
        assert.equal(await inventoryUnits(OTHER, otherId, 'pan'), 1);
      });
    });

    await group('NPC persistente', async () => {
      const npcId = 'npc-vecino';
      const state = {
        npcId,
        locationId: 'havana-centro',
        needs: [
          { key: 'energy', value: 10, weight: 1 },
          { key: 'hunger', value: 50, weight: 1 },
        ],
        mood: 50,
        goals: [],
        memory: [],
        cooldownUntilMs: {},
      };

      await test('crea, decide y aplica una acción permitida', async () => {
        const agent = await game.upsertNpc({
          worldId: WORLD,
          npcId,
          displayName: 'Vecino del laboratorio',
          state,
        });
        assert.equal(agent.npcId, npcId);
        const rest = {
          id: 'rest',
          kind: 'rest',
          durationMinutes: 30,
          effects: { energy: 40 },
        };
        const decision = await game.decideNpc(WORLD, npcId, {
          nowMs: 6_000_000,
          locationId: 'havana-centro',
          availableActions: [rest],
          nearbyNpcIds: [],
          moneyMinor: 0,
        });
        assert.equal(decision.decision.actionId, 'rest');
        const applied = await game.applyNpcAction(WORLD, npcId, rest, 6_000_000);
        assert.ok(applied.state.needs.find((need) => need.key === 'energy').value > 10);
        const log = await game.listNpcDecisions(WORLD, npcId, 5);
        assert.ok(log.some((entry) => entry.decision.actionId === 'rest'));
      });

      await test('rechaza acciones privilegiadas', async () => {
        await assert.rejects(
          () =>
            game.applyNpcAction(
              WORLD,
              npcId,
              { id: 'admin.grant', kind: 'work', durationMinutes: 1 },
              6_000_000,
            ),
          /privilegiada/,
        );
      });
    });

    await group('misiones', async () => {
      await test('reclama una recompensa idempotente y contabilizada', async () => {
        await game.upsertMission({
          worldId: WORLD,
          missionId: 'pan-en-casa',
          title: 'Pan en casa',
          description: 'Ten al menos una unidad de pan',
          condition: { type: 'inventory_units', productId: 'pan', min: 1 },
          rewardCupMinor: 100,
        });
        const before = await economy.getWallet(WORLD, characterId);
        const list = await game.listMissions(WORLD, characterId);
        const mission = list.find((item) => item.missionId === 'pan-en-casa');
        assert.ok(mission?.completed);
        const first = await game.claimMission(WORLD, characterId, 'pan-en-casa');
        assert.equal(first.status, 'paid');
        assert.equal(first.rewardCupMinor, 100);
        assert.ok(first.journalId);
        const second = await game.claimMission(WORLD, characterId, 'pan-en-casa');
        assert.equal(second.journalId, first.journalId);
        assert.equal(second.replayed, true);
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP + 100);
      });

      await test('las ventanas programadas y caducadas no permiten reclamar', async () => {
        let nowMs = 1_000_000;
        const wired = createGameStore({ pool, economy, now: () => nowMs });
        await wired.upsertMission({
          worldId: WORLD,
          missionId: 'ventana-programada',
          title: 'Ventana programada',
          condition: { type: 'purchase_count', min: 1 },
          startsAtMs: 1_100_000,
          expiresAtMs: 1_900_000,
        });
        await wired.upsertMission({
          worldId: WORLD,
          missionId: 'ventana-caducada',
          title: 'Ventana caducada',
          condition: { type: 'purchase_count', min: 1 },
          expiresAtMs: 900_000,
        });
        const scheduled = await wired.listMissions(WORLD, characterId);
        assert.equal(
          scheduled.find((item) => item.missionId === 'ventana-programada')?.availability,
          'scheduled',
        );
        await assert.rejects(
          () => wired.claimMission(WORLD, characterId, 'ventana-programada'),
          /aún no está disponible/,
        );
        await assert.rejects(
          () => wired.claimMission(WORLD, characterId, 'ventana-caducada'),
          /ha caducado/,
        );
        nowMs = 1_500_000;
        const available = await wired.listMissions(WORLD, characterId);
        assert.equal(
          available.find((item) => item.missionId === 'ventana-programada')?.availability,
          'available',
        );
        const times = [1_500_000, 2_000_000];
        const delayed = createGameStore({ pool, economy, now: () => times.shift() ?? 2_000_000 });
        await assert.rejects(
          () => delayed.claimMission(WORLD, characterId, 'ventana-programada'),
          /ha caducado/,
        );
        const paid = await wired.claimMission(WORLD, characterId, 'ventana-programada');
        assert.equal(paid.status, 'paid');
        nowMs = 2_000_000;
        const expired = await wired.listMissions(WORLD, characterId);
        assert.equal(
          expired.find((item) => item.missionId === 'ventana-programada')?.availability,
          'expired',
        );
        const replay = await wired.claimMission(WORLD, characterId, 'ventana-programada');
        assert.equal(replay.replayed, true);
        assert.equal(replay.journalId, paid.journalId);
      });

      await test('rechaza una ventana invertida sin escribir la definición', async () => {
        await assert.rejects(
          () =>
            game.upsertMission({
              worldId: WORLD,
              missionId: 'ventana-invertida',
              title: 'Ventana invertida',
              condition: { type: 'purchase_count', min: 1 },
              startsAtMs: 200,
              expiresAtMs: 100,
            }),
          /expiresAtMs debe ser posterior/,
        );
        const rows = await pool.query(
          `SELECT 1 FROM game_mission WHERE world_id = $1 AND mission_id = 'ventana-invertida'`,
          [WORLD],
        );
        assert.equal(rows.rowCount, 0);
      });

      await test('siembra el catálogo tutorial sin duplicar ni versionar al reiniciar', async () => {
        const wired = createGameStore({ pool, economy });
        const first = await wired.ensureTutorialMissions(WORLD);
        const second = await wired.ensureTutorialMissions(WORLD);
        const firstVersions = new Map(first.map((mission) => [mission.missionId, mission.version]));
        const tutorialIds = ['primera-comida', 'primera-compra', 'primera-siesta', 'primer-paseo'];
        const tutorial = second.filter((mission) => tutorialIds.includes(mission.missionId));
        assert.equal(tutorial.length, 4);
        for (const mission of tutorial) {
          assert.equal(mission.version, firstVersions.get(mission.missionId));
          assert.equal(mission.active, true);
          assert.equal(mission.rewardCupMinor, 0);
        }
        assert.deepEqual(tutorial.map((mission) => mission.missionId).sort(), [
          'primer-paseo',
          'primera-comida',
          'primera-compra',
          'primera-siesta',
        ]);
      });

      await test('la condición de comida avanza con un consumo real', async () => {
        const foodUser = await identity.register(
          {
            username: 'mission_food_user',
            email: 'mission_food_user@example.invalid',
            password: await hashPassword('Game-Password-2026!'),
            worldId: WORLD,
          },
          NOW,
        );
        assert.equal(foodUser.ok, true);
        const foodCharacterId = foodUser.character.characterId;
        await game.ensureFoodCatalog(WORLD);
        await pool.query(
          `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
           VALUES ($1, 'character', $2, 'pan', 1)
           ON CONFLICT (world_id, owner_kind, owner_id, product_id)
           DO UPDATE SET units = 1`,
          [WORLD, foodCharacterId],
        );
        await game.getLife(WORLD, foodCharacterId, 50_000_000);
        await game.eat(
          WORLD,
          foodCharacterId,
          { productId: 'pan' },
          'mission-food-eat',
          50_000_000,
        );
        const missions = await game.listMissions(WORLD, foodCharacterId);
        const foodMission = missions.find((mission) => mission.missionId === 'primera-comida');
        assert.equal(foodMission?.current, 1);
        assert.equal(foodMission?.completed, true);
      });

      await test('el cableado del servidor usa el ledger real para recompensas', async () => {
        const wired = createGameStore({ pool, economy });
        await wired.upsertMission({
          worldId: WORLD,
          missionId: 'recompensa-cableada',
          title: 'Recompensa cableada',
          condition: { type: 'purchase_count', min: 1 },
          rewardCupMinor: 55,
        });
        const before = await economy.getWallet(WORLD, characterId);
        const first = await wired.claimMission(WORLD, characterId, 'recompensa-cableada');
        assert.equal(first.status, 'paid');
        assert.ok(first.journalId);
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP + 55);
        const replay = await wired.claimMission(WORLD, characterId, 'recompensa-cableada');
        assert.equal(replay.journalId, first.journalId);
      });

      await test('veinte reclamos concurrentes del primer reclamo acreditan una sola vez', async () => {
        const wired = createGameStore({ pool, economy });
        await wired.upsertMission({
          worldId: WORLD,
          missionId: 'primer-reclamo',
          title: 'Primer reclamo',
          condition: { type: 'purchase_count', min: 1 },
          rewardCupMinor: 77,
        });
        const before = await economy.getWallet(WORLD, characterId);
        const claims = await Promise.all(
          Array.from({ length: 20 }, () =>
            wired.claimMission(WORLD, characterId, 'primer-reclamo'),
          ),
        );
        const journals = new Set(claims.map((claim) => claim.journalId));
        assert.equal(journals.size, 1);
        assert.ok([...journals][0]);
        assert.ok(claims.every((claim) => claim.status === 'paid'));
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP + 77);
        const stored = await wired.listMissionClaims(WORLD, characterId);
        assert.equal(stored.filter((claim) => claim.missionId === 'primer-reclamo').length, 1);
      });

      await test('recupera el reclamo tras caer después del pago y antes de confirmarlo', async () => {
        const wired = createGameStore({ pool, economy });
        await wired.upsertMission({
          worldId: WORLD,
          missionId: 'caida-tras-pago',
          title: 'Caída tras pago',
          condition: { type: 'purchase_count', min: 1 },
          rewardCupMinor: 44,
        });
        const before = await economy.getWallet(WORLD, characterId);
        const first = await wired.claimMission(WORLD, characterId, 'caida-tras-pago');
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP + 44);
        await pool.query(
          `UPDATE game_mission_claim
              SET status = 'pending', journal_id = NULL, paid_at = NULL
            WHERE world_id = $1 AND character_id = $2 AND mission_id = $3`,
          [WORLD, characterId, 'caida-tras-pago'],
        );
        const recovered = await wired.claimMission(WORLD, characterId, 'caida-tras-pago');
        assert.equal(recovered.journalId, first.journalId);
        const afterRecovery = await economy.getWallet(WORLD, characterId);
        assert.equal(afterRecovery.balances.CUP, after.balances.CUP);
      });

      await test('recupera una intención pendiente creada antes del pago', async () => {
        const wired = createGameStore({ pool, economy });
        await wired.upsertMission({
          worldId: WORLD,
          missionId: 'intencion-pendiente',
          title: 'Intención pendiente',
          condition: { type: 'purchase_count', min: 1 },
          rewardCupMinor: 33,
        });
        await pool.query(
          `INSERT INTO game_mission_claim
             (world_id, character_id, mission_id, status, reward_cup_minor)
           VALUES ($1, $2, $3, 'pending', 33)`,
          [WORLD, characterId, 'intencion-pendiente'],
        );
        const before = await economy.getWallet(WORLD, characterId);
        const claimed = await wired.claimMission(WORLD, characterId, 'intencion-pendiente');
        assert.equal(claimed.status, 'paid');
        assert.ok(claimed.journalId);
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP + 33);
      });

      await test('las políticas se versionan, activan y evalúan de forma explicable', async () => {
        const first = await game.createPolicy({
          worldId: WORLD,
          policyId: 'limite-transferencia',
          scope: 'economy.transfer',
          priority: 10,
          conditions: { field: 'amountMinor', op: 'gt', value: 100000 },
          actions: [{ type: 'deny', reason: 'límite' }],
          createdBy: 'test',
        });
        assert.equal(first.status, 'draft');
        assert.equal(
          (await game.evaluatePolicy(WORLD, 'economy.transfer', { amountMinor: 1 })).length,
          0,
        );
        await game.activatePolicy(WORLD, 'limite-transferencia', first.version);
        const denied = await game.evaluatePolicy(WORLD, 'economy.transfer', {
          amountMinor: 200000,
        });
        assert.equal(denied[0]?.decision, 'deny');
        const allowed = await game.evaluatePolicy(WORLD, 'economy.transfer', {
          amountMinor: 50000,
        });
        assert.equal(allowed[0]?.matched, false);
        const second = await game.createPolicy({
          worldId: WORLD,
          policyId: 'limite-transferencia',
          scope: 'economy.transfer',
          priority: 20,
          conditions: { field: 'amountMinor', op: 'gt', value: 500000 },
          actions: [{ type: 'deny', reason: 'límite alto' }],
          createdBy: 'test',
        });
        assert.equal(second.version, first.version + 1);
        await game.activatePolicy(WORLD, 'limite-transferencia', second.version);
        const active = await game.listPolicies(WORLD, 'active');
        assert.equal(active.filter((item) => item.policyId === 'limite-transferencia').length, 1);
        assert.equal(active[0]?.version, second.version);
      });

      await test('una política deny impide la transferencia real y deja traza', async () => {
        await economy.getWallet(WORLD, targetCharacterId);
        await assert.rejects(
          () =>
            economy.transfer({
              worldId: WORLD,
              characterId,
              toCharacterId: targetCharacterId,
              amountMinor: 600_000,
              idempotencyKey: 'policy-deny-transfer-1',
            }),
          (error) => error.code === 'policy_denied',
        );
        const decisions = await pool.query(
          `SELECT policy_id, policy_version, decision, operation, actor_id
             FROM game_policy_decision
            WHERE world_id = $1 AND operation = 'economy.transfer'
            ORDER BY created_at DESC LIMIT 1`,
          [WORLD],
        );
        assert.equal(decisions.rows[0]?.decision, 'deny');
        assert.equal(decisions.rows[0]?.policy_id, 'limite-transferencia');
        assert.equal(decisions.rows[0]?.actor_id, characterId);
        const allowed = await economy.transfer({
          worldId: WORLD,
          characterId,
          toCharacterId: targetCharacterId,
          amountMinor: 100,
          idempotencyKey: 'policy-allow-transfer-1',
        });
        assert.ok(allowed.journalId);
      });

      await test('una política deny se aplica también al mercado estatal', async () => {
        const policy = await game.createPolicy({
          worldId: WORLD,
          policyId: 'bloqueo-mercado',
          scope: 'economy.state_market.buy',
          priority: 5,
          conditions: { field: 'productId', op: 'eq', value: 'producto-bloqueado' },
          actions: [{ type: 'deny', reason: 'producto bloqueado' }],
          createdBy: 'test',
        });
        await game.activatePolicy(WORLD, 'bloqueo-mercado', policy.version);
        const before = await economy.getWallet(WORLD, characterId);
        await assert.rejects(
          () =>
            economy.buyStateProduct({
              worldId: WORLD,
              characterId,
              productId: 'producto-bloqueado',
              units: 1,
              idempotencyKey: 'policy-deny-state-1',
            }),
          (error) => error.code === 'policy_denied',
        );
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP);
        const decisions = await pool.query(
          `SELECT decision, operation
             FROM game_policy_decision
            WHERE world_id = $1 AND operation = 'economy.state_market.buy'
            ORDER BY created_at DESC LIMIT 1`,
          [WORLD],
        );
        assert.equal(decisions.rows[0]?.decision, 'deny');
        assert.equal(decisions.rows[0]?.operation, 'economy.state_market.buy');
      });

      await test('las relaciones sociales son unidireccionales e idempotentes', async () => {
        const first = await game.upsertRelationship(
          WORLD,
          characterId,
          targetCharacterId,
          'friend',
        );
        assert.equal(first.kind, 'friend');
        const second = await game.upsertRelationship(
          WORLD,
          characterId,
          targetCharacterId,
          'friend',
        );
        assert.equal(second.version, first.version + 1);
        await assert.rejects(
          () => game.upsertRelationship(WORLD, characterId, characterId, 'friend'),
          /consigo mismo/,
        );
        await assert.rejects(
          () =>
            game.upsertRelationship(
              WORLD,
              characterId,
              '00000000-0000-4000-8000-000000000000',
              'friend',
            ),
          /no existe/,
        );
        await assert.rejects(
          () =>
            game.upsertRelationship(WORLD, characterId, foreign.character.characterId, 'friend'),
          /no existe/,
        );
        const listed = await game.listRelationships(WORLD, characterId);
        assert.ok(listed.some((item) => item.targetId === targetCharacterId));
        await game.upsertRelationship(WORLD, targetCharacterId, characterId, 'friend');
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'blocked');
        const afterBlock = await game.listRelationships(WORLD, characterId);
        assert.equal(
          afterBlock.filter(
            (item) =>
              item.targetId === targetCharacterId &&
              (item.kind === 'friend' || item.kind === 'neighbor'),
          ).length,
          0,
        );
        await assert.rejects(
          () => game.upsertRelationship(WORLD, characterId, targetCharacterId, 'friend'),
          /bloqueo/,
        );
        await assert.rejects(
          () => game.upsertRelationship(WORLD, targetCharacterId, characterId, 'friend'),
          /bloqueo/,
        );
        await game.removeRelationship(WORLD, characterId, targetCharacterId, 'blocked');
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'friend');
        assert.equal(
          await game.removeRelationship(WORLD, characterId, targetCharacterId, 'friend'),
          true,
        );
      });

      await test('rechaza una misión incompleta y no duplica recompensas concurrentes', async () => {
        await game.upsertMission({
          worldId: WORLD,
          missionId: 'sin-completar',
          title: 'Sin completar',
          condition: { type: 'purchase_count', min: 99 },
          rewardCupMinor: 0,
        });
        await assert.rejects(
          () => game.claimMission(WORLD, characterId, 'sin-completar'),
          /aún no se cumple/,
        );
        const claims = await Promise.all([
          game.claimMission(WORLD, characterId, 'pan-en-casa'),
          game.claimMission(WORLD, characterId, 'pan-en-casa'),
        ]);
        assert.equal(claims[0].journalId, claims[1].journalId);
      });
    });

    await group('red social', async () => {
      await test('perfil propio y proyección pública con privacidad por campo', async () => {
        const initial = await game.getProfile(WORLD, characterId);
        assert.equal(initial.characterId, characterId);
        assert.equal(initial.version, 0);
        const updated = await game.updateProfile(WORLD, characterId, {
          bio: 'Mecánico del barrio',
          city: 'La Habana',
          province: 'La Habana',
          occupation: 'mecánico',
          showCity: false,
          showProvince: false,
        });
        assert.equal(updated.version, 1);
        assert.equal(updated.visibility.city, false);
        assert.equal(updated.visibility.province, false);
        const publicView = await game.publicProfile(WORLD, targetCharacterId, characterId);
        assert.equal(publicView.name, initial.name);
        assert.equal(publicView.bio, 'Mecánico del barrio');
        assert.equal(publicView.city, undefined);
        assert.equal(publicView.province, undefined);
        const provinceOnly = await game.updateProfile(WORLD, characterId, { showProvince: true });
        assert.equal(provinceOnly.visibility.city, false);
        assert.equal(provinceOnly.visibility.province, true);
        const provinceView = await game.publicProfile(WORLD, targetCharacterId, characterId);
        assert.equal(provinceView.province, 'La Habana');
        assert.equal(provinceView.city, undefined);
        const hidden = await game.updateProfile(WORLD, characterId, { showBio: false });
        assert.equal(hidden.visibility.bio, false);
        const hiddenView = await game.publicProfile(WORLD, targetCharacterId, characterId);
        assert.equal(hiddenView.bio, undefined);
        const hiddenOccupation = await game.updateProfile(WORLD, characterId, {
          occupation: 'no debe salir',
          avatarKey: 'avatar-privado',
          showOccupation: false,
          showAvatar: false,
        });
        assert.equal(hiddenOccupation.visibility.occupation, false);
        assert.equal(hiddenOccupation.visibility.avatar, false);
        const hiddenOccupationView = await game.publicProfile(
          WORLD,
          targetCharacterId,
          characterId,
        );
        assert.equal(hiddenOccupationView.occupation, undefined);
        assert.equal(hiddenOccupationView.avatarKey, undefined);
        assert.equal('email' in hiddenOccupationView, false);
        assert.equal('phone' in hiddenOccupationView, false);
        await assert.rejects(
          () =>
            game.publicProfile(WORLD, targetCharacterId, '00000000-0000-4000-8000-000000000000'),
          /no existe/,
        );
      });

      await test('la búsqueda de personas filtra por mundo y no expone correo', async () => {
        const results = await game.searchPlayers(WORLD, characterId, 'game_neighbor');
        assert.equal(results.length, 1);
        assert.equal(results[0].characterId, targetCharacterId);
        assert.equal(results[0].username, 'game_neighbor');
        assert.equal(results[0].relationship, null);
        assert.equal(results[0].requestPending, false);
        assert.equal('email' in results[0], false);
        const own = await game.searchPlayers(WORLD, characterId, 'game_player');
        assert.equal(
          own.some((item) => item.characterId === characterId),
          false,
        );
        const foreign = await game.searchPlayers(WORLD, characterId, 'foreign_player');
        assert.equal(foreign.length, 0);
        await assert.rejects(() => game.searchPlayers(WORLD, characterId, 'x'), /búsqueda/);
      });

      await test('dos actualizaciones parciales concurrentes no se pisan', async () => {
        const base = await game.getProfile(WORLD, characterId);
        const [first, second] = await Promise.all([
          game.updateProfile(WORLD, characterId, { bio: 'Bio concurrente' }),
          game.updateProfile(WORLD, characterId, { occupation: 'Oficio concurrente' }),
        ]);
        assert.equal(Math.max(first.version, second.version), base.version + 2);
        const final = await game.getProfile(WORLD, characterId);
        assert.equal(final.bio, 'Bio concurrente');
        assert.equal(final.occupation, 'Oficio concurrente');
      });

      await test('dos escritores con la misma versión esperada: uno gana y otro recibe 409', async () => {
        const base = await game.getProfile(WORLD, characterId);
        const results = await Promise.allSettled([
          game.updateProfile(WORLD, characterId, {
            bio: 'ganador A',
            expectedVersion: base.version,
          }),
          game.updateProfile(WORLD, characterId, {
            bio: 'ganador B',
            expectedVersion: base.version,
          }),
        ]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
        const rejected = results.find((result) => result.status === 'rejected');
        assert.match(String(rejected.reason), /versión esperada/);
      });

      await test('un conflicto de versión devuelve error y no muta el perfil', async () => {
        const current = await game.getProfile(WORLD, characterId);
        await assert.rejects(
          () =>
            game.updateProfile(WORLD, characterId, {
              bio: 'no debe aplicarse',
              expectedVersion: current.version - 1,
            }),
          /versión esperada/,
        );
        assert.equal((await game.getProfile(WORLD, characterId)).bio, current.bio);
      });

      await test('si falla la auditoría, la mutación social se revierte', async () => {
        const before = await game.getProfile(WORLD, characterId);
        await assert.rejects(
          () =>
            game.updateProfile(
              WORLD,
              characterId,
              { bio: 'mutación sin auditoría' },
              {
                actorId: characterId,
                actorKind: 'player',
                action: 'x',
                subject: characterId,
              },
            ),
          /game_audit_log|check|auditoría/i,
        );
        assert.equal((await game.getProfile(WORLD, characterId)).bio, before.bio);
      });

      await test('solicitud de amistad idempotente y aceptación bilateral atómica', async () => {
        const request = await game.sendFriendRequest(
          WORLD,
          characterId,
          targetCharacterId,
          '¿Nos agregamos?',
        );
        assert.equal(request.status, 'pending');
        const repeated = await game.sendFriendRequest(
          WORLD,
          characterId,
          targetCharacterId,
          '¿Nos agregamos?',
        );
        assert.equal(repeated.requestId, request.requestId);
        const incoming = await game.listFriendRequests(WORLD, targetCharacterId, 'incoming');
        assert.equal(incoming[0]?.requestId, request.requestId);
        await assert.rejects(
          () => game.respondFriendRequest(WORLD, characterId, request.requestId, 'accept'),
          /solo el destinatario/,
        );
        const accepted = await game.respondFriendRequest(
          WORLD,
          targetCharacterId,
          request.requestId,
          'accept',
        );
        assert.equal(accepted.status, 'accepted');
        const friends = await game.listFriends(WORLD, characterId);
        assert.ok(friends.some((item) => item.targetId === targetCharacterId));
        await assert.rejects(
          () => game.sendFriendRequest(WORLD, characterId, targetCharacterId),
          /ya son amigos/,
        );
      });

      await test('visitas únicas por día y resumen social verificable', async () => {
        const first = await game.visitProfile(WORLD, characterId, targetCharacterId, 5_000_000);
        assert.equal(first.visited, true);
        assert.equal(first.visitsReceived, 1);
        const repeated = await game.visitProfile(WORLD, characterId, targetCharacterId, 5_000_001);
        assert.equal(repeated.visited, false);
        assert.equal(repeated.visitsReceived, 1);
        const summary = await game.socialSummary(WORLD, targetCharacterId, 5_000_000);
        assert.equal(summary.friendCount, 1);
        assert.equal(summary.visitsReceived30d, 1);
        assert.equal(summary.distinctVisitors30d, 1);
      });

      await test('bloquear cancela solicitudes pendientes y no las restaura al desbloquear', async () => {
        const pending = await game.sendFriendRequest(WORLD, characterId, apiFriendId);
        assert.equal(pending.status, 'pending');
        await game.upsertRelationship(WORLD, apiFriendId, characterId, 'blocked');
        const incoming = await game.listFriendRequests(WORLD, apiFriendId, 'incoming');
        assert.equal(
          incoming.some((item) => item.requestId === pending.requestId),
          false,
        );
        await assert.rejects(
          () => game.sendFriendRequest(WORLD, characterId, apiFriendId),
          /bloqueo/,
        );
        await game.removeRelationship(WORLD, apiFriendId, characterId, 'blocked');
        const afterUnblock = await game.listFriendRequests(WORLD, apiFriendId, 'incoming');
        assert.equal(
          afterUnblock.some((item) => item.requestId === pending.requestId),
          false,
        );
      });

      await test('el límite de solicitudes no se supera con concurrencia entre destinatarios', async () => {
        const bulk = await pool.query(
          `WITH accounts AS (
             INSERT INTO account (account_id, username, username_normalized, email,
                                  email_normalized, password_hash)
             SELECT gen_random_uuid(), 'bulk_' || i, 'bulk_' || i,
                    'bulk_' || i || '@example.invalid', 'bulk_' || i || '@example.invalid',
                    repeat('x', 32)
               FROM generate_series(1, 52) AS i
             RETURNING account_id, username
           )
           INSERT INTO character (character_id, account_id, name, world_id)
           SELECT gen_random_uuid(), account_id, username, $1 FROM accounts
           RETURNING character_id, name`,
          [WORLD],
        );
        const sender = bulk.rows.find((row) => row.name === 'bulk_1').character_id;
        const targets = bulk.rows.filter((row) => row.name !== 'bulk_1');
        const results = await Promise.allSettled(
          targets.map((row) => game.sendFriendRequest(WORLD, sender, row.character_id)),
        );
        const fulfilled = results.filter((result) => result.status === 'fulfilled').length;
        const rejected = results.filter((result) => result.status === 'rejected').length;
        assert.equal(fulfilled, 50);
        assert.equal(rejected, 1);
        const pending = await game.listFriendRequests(WORLD, sender, 'outgoing');
        assert.equal(pending.length, 50);
      });

      await test('un bloqueo impide solicitudes, visitas y oculta la búsqueda', async () => {
        await game.updateProfile(WORLD, targetCharacterId, {
          bio: 'bio que no debe filtrarse',
          city: 'La Habana',
        });
        await game.upsertRelationship(WORLD, targetCharacterId, characterId, 'blocked');
        await assert.rejects(
          () => game.sendFriendRequest(WORLD, characterId, targetCharacterId),
          /bloqueo/,
        );
        await assert.rejects(
          () => game.visitProfile(WORLD, characterId, targetCharacterId, 5_000_100),
          /no está disponible/,
        );
        await assert.rejects(
          () => game.publicProfile(WORLD, characterId, targetCharacterId),
          /no está disponible/,
          'el perfil se oculta en el sentido bloqueador -> bloqueado',
        );
        await assert.rejects(
          () => game.publicProfile(WORLD, targetCharacterId, characterId),
          /no está disponible/,
          'el perfil se oculta en el sentido bloqueado -> bloqueador',
        );
        const hiddenFromBlocked = await game.searchPlayers(WORLD, characterId, 'game_neighbor');
        assert.equal(
          hiddenFromBlocked.some((item) => item.characterId === targetCharacterId),
          false,
          'quien bloquea no aparece en la búsqueda del bloqueado',
        );
        await game.removeRelationship(WORLD, targetCharacterId, characterId, 'blocked');
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'blocked');
        const ownBlock = await game.searchPlayers(WORLD, characterId, 'game_neighbor');
        const blockedResult = ownBlock.find((item) => item.characterId === targetCharacterId);
        assert.ok(blockedResult);
        assert.equal(blockedResult.relationship, 'blocked');
        assert.equal(blockedResult.bio, undefined);
        assert.equal(blockedResult.city, undefined);
        await game.removeRelationship(WORLD, characterId, targetCharacterId, 'blocked');
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'friend');
        await game.upsertRelationship(WORLD, targetCharacterId, characterId, 'friend');
      });

      await test('la administración social agrega métricas sin exponer datos privados', async () => {
        const overview = await game.socialAdminOverview(WORLD, 5_000_000);
        assert.ok(overview.profiles >= 1);
        assert.ok(overview.friends >= 2);
        assert.ok(overview.friendPairs >= 1);
        assert.ok(overview.friendPairs < overview.friends);
        assert.ok(overview.visitsLast24h >= 1);
        const text = JSON.stringify(overview);
        assert.ok(!text.includes('@example.invalid'));
      });
    });

    await group('chat multinivel', async () => {
      const ensureChatFriends = async (left, right) => {
        await game.upsertRelationship(WORLD, left, right, 'friend');
        await game.upsertRelationship(WORLD, right, left, 'friend');
      };
      const chatPolicy = {
        maxMessageLength: 120,
        rateLimitPerMinute: 100,
        playerRateLimitPerMinute: 100,
        allowLinks: false,
        newAccountMinAgeMs: 0,
        allowPublicWrite: false,
      };

      await test('el canal nacional es idempotente y de solo lectura', async () => {
        const first = await game.ensureNationalChatChannel(WORLD);
        const second = await game.ensureNationalChatChannel(WORLD);
        assert.equal(first.conversationId, second.conversationId);
        assert.equal(first.kind, 'country');
        assert.equal(first.status, 'read_only');
        const list = await game.listChatConversations(WORLD, characterId);
        assert.ok(list.some((item) => item.conversationId === first.conversationId));
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              first.conversationId,
              'no permitido',
              'chat-national-0001',
              10_000,
              chatPolicy,
            ),
          /solo lectura/,
        );
      });

      await test('conversación privada idempotente, orden por secuencia y cursor', async () => {
        const first = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const second = await game.createPrivateChat(WORLD, targetCharacterId, characterId);
        assert.equal(first.conversationId, second.conversationId);
        assert.equal(first.kind, 'private');
        const one = await game.sendChatMessage(
          WORLD,
          characterId,
          first.conversationId,
          'Hola vecino',
          'chat-private-0001',
          10_000,
          chatPolicy,
        );
        const duplicate = await game.sendChatMessage(
          WORLD,
          characterId,
          first.conversationId,
          'Hola vecino',
          'chat-private-0001',
          10_001,
          chatPolicy,
        );
        assert.equal(duplicate.messageId, one.messageId);
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              first.conversationId,
              'otro cuerpo',
              'chat-private-0001',
              10_002,
              chatPolicy,
            ),
          /idempotencia/,
        );
        const two = await game.sendChatMessage(
          WORLD,
          targetCharacterId,
          first.conversationId,
          'Hola de vuelta',
          'chat-private-0002',
          10_003,
          chatPolicy,
        );
        assert.equal(two.seq, one.seq + 1);
        const all = await game.listChatMessages(WORLD, targetCharacterId, first.conversationId);
        assert.deepEqual(
          all.map((message) => message.body),
          ['Hola vecino', 'Hola de vuelta'],
        );
        const after = await game.listChatMessages(
          WORLD,
          targetCharacterId,
          first.conversationId,
          one.seq,
        );
        assert.equal(after.length, 1);
        const read = await game.markChatRead(
          WORLD,
          targetCharacterId,
          first.conversationId,
          two.seq,
        );
        assert.equal(read.unreadCount, 0);
        await assert.rejects(
          () => game.getChatConversation(WORLD, apiFriendId, first.conversationId),
          /no perteneces/,
        );
      });

      await test('la paginación hacia atrás devuelve los mensajes recientes sin cargar todo', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const base = (
          await game.getChatConversation(WORLD, characterId, conversation.conversationId)
        ).lastSeq;
        for (let index = 1; index <= 5; index += 1) {
          await game.sendChatMessage(
            WORLD,
            characterId,
            conversation.conversationId,
            `pagina ${index}`,
            `chat-page-${index}`,
            Date.now(),
            chatPolicy,
          );
        }
        const first = await game.listChatMessagePage(
          WORLD,
          characterId,
          conversation.conversationId,
          { beforeSeq: base + 6, limit: 2 },
        );
        assert.deepEqual(
          first.items.map((message) => message.body),
          ['pagina 4', 'pagina 5'],
        );
        assert.equal(first.hasMore, true);
        const second = await game.listChatMessagePage(
          WORLD,
          characterId,
          conversation.conversationId,
          { beforeSeq: first.items[0].seq, limit: 2 },
        );
        assert.deepEqual(
          second.items.map((message) => message.body),
          ['pagina 2', 'pagina 3'],
        );
        await assert.rejects(
          () =>
            game.listChatMessagePage(WORLD, characterId, conversation.conversationId, {
              afterSeq: 1,
              beforeSeq: 10,
            }),
          /afterSeq o beforeSeq/,
        );
      });

      await test('bloqueo impide crear y enviar en el chat privado', async () => {
        await ensureChatFriends(characterId, apiFriendId);
        const conversation = await game.createPrivateChat(WORLD, characterId, apiFriendId);
        await game.upsertRelationship(WORLD, apiFriendId, characterId, 'blocked');
        try {
          await assert.rejects(
            () =>
              game.sendChatMessage(
                WORLD,
                characterId,
                conversation.conversationId,
                'mensaje bloqueado',
                'chat-blocked-0001',
                20_000,
                chatPolicy,
              ),
            /bloqueo/,
          );
          await assert.rejects(
            () => game.createPrivateChat(WORLD, characterId, apiFriendId),
            /bloqueo/,
          );
        } finally {
          await game.removeRelationship(WORLD, apiFriendId, characterId, 'blocked');
          await ensureChatFriends(characterId, apiFriendId);
        }
      });

      await test('mute, enlaces, longitud y edad de cuenta se validan en servidor', async () => {
        await ensureChatFriends(characterId, apiFriendId);
        const conversation = await game.createPrivateChat(WORLD, characterId, apiFriendId);
        await game.muteChat(WORLD, characterId, conversation.conversationId, Date.now() + 60_000);
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'sigo aquí',
              'chat-mute-0001',
              Date.now(),
              chatPolicy,
            ),
          /silenciado/,
        );
        await game.muteChat(WORLD, characterId, conversation.conversationId, null);
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'https://ejemplo.test',
              'chat-link-0001',
              Date.now(),
              chatPolicy,
            ),
          /enlaces/,
        );
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'x'.repeat(121),
              'chat-long-0001',
              Date.now(),
              chatPolicy,
            ),
          /demasiado largo/,
        );
        const registered = (
          await pool.query(
            'SELECT a.created_at FROM account a JOIN character c USING(account_id) WHERE c.character_id=$1',
            [characterId],
          )
        ).rows[0].created_at;
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'hola',
              'chat-age-0001',
              registered.getTime() + 59_999,
              { ...chatPolicy, newAccountMinAgeMs: 60_000 },
            ),
          /demasiado reciente/,
        );
      });

      await test('el límite de ritmo y la concurrencia no duplican secuencias', async () => {
        const rateUser = await identity.register(
          {
            username: 'game_rate_user',
            email: 'rate-user@example.invalid',
            password: await hashPassword('Game-Password-2026!'),
            worldId: WORLD,
          },
          NOW,
        );
        assert.equal(rateUser.ok, true);
        const rateUserId = rateUser.character.characterId;
        await ensureChatFriends(rateUserId, apiFriendId);
        await ensureChatFriends(targetCharacterId, apiFriendId);
        const conversation = await game.createPrivateChat(WORLD, rateUserId, apiFriendId);
        const limitedPolicy = { ...chatPolicy, rateLimitPerMinute: 2, playerRateLimitPerMinute: 2 };
        await game.sendChatMessage(
          WORLD,
          rateUserId,
          conversation.conversationId,
          'uno',
          'chat-rate-0001',
          Date.now(),
          limitedPolicy,
        );
        await game.sendChatMessage(
          WORLD,
          rateUserId,
          conversation.conversationId,
          'dos',
          'chat-rate-0002',
          Date.now(),
          limitedPolicy,
        );
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              rateUserId,
              conversation.conversationId,
              'tres',
              'chat-rate-0003',
              Date.now(),
              limitedPolicy,
            ),
          /demasiados mensajes/,
        );
        const replay = await game.sendChatMessage(
          WORLD,
          rateUserId,
          conversation.conversationId,
          'dos',
          'chat-rate-0002',
          Date.now(),
          limitedPolicy,
        );
        assert.equal(replay.body, 'dos');
        const concurrent = await game.createPrivateChat(WORLD, targetCharacterId, apiFriendId);
        const results = await Promise.all(
          Array.from({ length: 20 }, (_, index) =>
            game.sendChatMessage(
              WORLD,
              targetCharacterId,
              concurrent.conversationId,
              `concurrente ${index}`,
              `chat-concurrent-${index}`,
              Date.now(),
              chatPolicy,
            ),
          ),
        );
        const sequences = results.map((message) => message.seq).sort((a, b) => a - b);
        assert.deepEqual(
          sequences,
          Array.from({ length: 20 }, (_, index) => index + 1),
        );
      });

      await test('un privado exige amistad bilateral y una solicitud pendiente no autoriza', async () => {
        const pending = await game.sendFriendRequest(WORLD, characterId, strangerId, 'Hola');
        await assert.rejects(
          () => game.createPrivateChat(WORLD, characterId, strangerId),
          /amistad aceptada/,
        );
        await game.respondFriendRequest(WORLD, strangerId, pending.requestId, 'accept');
        const conversation = await game.createPrivateChat(WORLD, characterId, strangerId);
        await game.removeRelationship(WORLD, strangerId, characterId, 'friend');
        await assert.rejects(
          () => game.listChatMessages(WORLD, characterId, conversation.conversationId),
          /amistad aceptada/,
        );
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'sin amistad',
              'chat-no-friend-0001',
              Date.now(),
              chatPolicy,
            ),
          /amistad aceptada/,
        );
        await game.upsertRelationship(WORLD, strangerId, characterId, 'friend');
      });

      await test('el contador de no leídos ignora propios, borrados y avanza con el cursor', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        await game.markChatRead(
          WORLD,
          characterId,
          conversation.conversationId,
          conversation.lastSeq,
        );
        await game.markChatRead(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
          conversation.lastSeq,
        );
        const own = await game.sendChatMessage(
          WORLD,
          characterId,
          conversation.conversationId,
          'propio',
          'chat-unread-own',
          Date.now(),
          chatPolicy,
        );
        const mine = await game.getChatConversation(
          WORLD,
          characterId,
          conversation.conversationId,
        );
        assert.equal(mine.unreadCount, 0, 'propio no cuenta como no leído');
        const beforeTargetRead = await game.getChatConversation(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
        );
        assert.equal(beforeTargetRead.unreadCount, 1, 'el destinatario ve el mensaje del otro');
        await game.markChatRead(WORLD, targetCharacterId, conversation.conversationId, own.seq);
        const incoming = await game.sendChatMessage(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
          'recibido',
          'chat-unread-in',
          Date.now(),
          chatPolicy,
        );
        const afterIncoming = await game.getChatConversation(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
        );
        assert.equal(afterIncoming.unreadCount, 0, 'el propio mensaje del destinatario no cuenta');
        const recipientBeforeRead = await game.getChatConversation(
          WORLD,
          characterId,
          conversation.conversationId,
        );
        assert.equal(recipientBeforeRead.unreadCount, 1, 'el mensaje recibido cuenta una vez');
        const recipient = await game.getChatConversation(
          WORLD,
          characterId,
          conversation.conversationId,
        );
        assert.equal(recipient.unreadCount, 1, 'el actor ve la respuesta');
        await game.markChatRead(WORLD, characterId, conversation.conversationId, incoming.seq);
        assert.equal(
          (await game.getChatConversation(WORLD, characterId, conversation.conversationId))
            .unreadCount,
          0,
        );
        await game.sendChatMessage(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
          'otro uno',
          'chat-unread-2',
          Date.now(),
          chatPolicy,
        );
        await game.sendChatMessage(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
          'otro dos',
          'chat-unread-3',
          Date.now(),
          chatPolicy,
        );
        assert.equal(
          (await game.getChatConversation(WORLD, characterId, conversation.conversationId))
            .unreadCount,
          2,
        );
        await game.moderateChat(WORLD, 'admin-lab', {
          action: 'remove_message',
          reason: 'prueba de contador',
          messageId: own.messageId,
        });
        assert.equal(
          (await game.getChatConversation(WORLD, characterId, conversation.conversationId))
            .unreadCount,
          2,
        );
      });

      await test('el límite global por jugador no se elude repartiendo conversaciones', async () => {
        const rateSender = await identity.register(
          {
            username: 'game_rate_sender',
            email: 'rate-sender@example.invalid',
            password: await hashPassword('Game-Password-2026!'),
            worldId: WORLD,
          },
          NOW,
        );
        assert.equal(rateSender.ok, true);
        const senderId = rateSender.character.characterId;
        await ensureChatFriends(senderId, targetCharacterId);
        await ensureChatFriends(senderId, apiFriendId);
        const first = await game.createPrivateChat(WORLD, senderId, targetCharacterId);
        const second = await game.createPrivateChat(WORLD, senderId, apiFriendId);
        const policy = { ...chatPolicy, rateLimitPerMinute: 50, playerRateLimitPerMinute: 2 };
        await game.sendChatMessage(
          WORLD,
          senderId,
          first.conversationId,
          'uno',
          'chat-global-1',
          Date.now(),
          policy,
        );
        await game.sendChatMessage(
          WORLD,
          senderId,
          second.conversationId,
          'dos',
          'chat-global-2',
          Date.now(),
          policy,
        );
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              senderId,
              first.conversationId,
              'tres',
              'chat-global-3',
              Date.now(),
              policy,
            ),
          /demasiados mensajes/,
        );
        const replay = await game.sendChatMessage(
          WORLD,
          senderId,
          second.conversationId,
          'dos',
          'chat-global-2',
          Date.now(),
          policy,
        );
        assert.equal(replay.body, 'dos');

        const burst = await identity.register(
          {
            username: 'game_rate_burst',
            email: 'rate-burst@example.invalid',
            password: await hashPassword('Game-Password-2026!'),
            worldId: WORLD,
          },
          NOW,
        );
        assert.equal(burst.ok, true);
        const burstId = burst.character.characterId;
        await ensureChatFriends(burstId, targetCharacterId);
        await ensureChatFriends(burstId, apiFriendId);
        const burstOne = await game.createPrivateChat(WORLD, burstId, targetCharacterId);
        const burstTwo = await game.createPrivateChat(WORLD, burstId, apiFriendId);
        const burstPolicy = { ...chatPolicy, rateLimitPerMinute: 50, playerRateLimitPerMinute: 3 };
        const attempts = await Promise.allSettled(
          Array.from({ length: 10 }, (_, index) =>
            game.sendChatMessage(
              WORLD,
              burstId,
              index % 2 === 0 ? burstOne.conversationId : burstTwo.conversationId,
              `ráfaga ${index}`,
              `chat-burst-${index}`,
              Date.now(),
              burstPolicy,
            ),
          ),
        );
        assert.equal(attempts.filter((result) => result.status === 'fulfilled').length, 3);
        assert.equal(attempts.filter((result) => result.status === 'rejected').length, 7);
      });

      await test('un moderador no puede crear membresías con mute y el aviso nacional es administrativo', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        await assert.rejects(
          () =>
            game.moderateChat(WORLD, 'admin-lab', {
              action: 'mute',
              reason: 'intento de incorporación',
              conversationId: conversation.conversationId,
              targetCharacterId: strangerId,
              untilMs: Date.now() + 60_000,
            }),
          /no pertenece/,
        );
        const members = await game.listChatMembers(WORLD, conversation.conversationId);
        assert.equal(
          members.some((member) => member.characterId === strangerId),
          false,
        );
        await game.moderateChat(WORLD, 'admin-lab', {
          action: 'mute',
          reason: 'silencio temporal',
          conversationId: conversation.conversationId,
          targetCharacterId: targetCharacterId,
          untilMs: Date.now() + 60_000,
        });
        await game.moderateChat(WORLD, 'admin-lab', {
          action: 'unmute',
          reason: 'fin del silencio',
          conversationId: conversation.conversationId,
          targetCharacterId: targetCharacterId,
        });

        const national = await game.ensureNationalChatChannel(WORLD);
        const announcement = await game.sendChatAnnouncement(
          WORLD,
          'admin-lab',
          national.conversationId,
          'Aviso oficial de prueba',
          'chat-announcement-0001',
          Date.now(),
          chatPolicy,
        );
        assert.equal(announcement.senderKind, 'admin');
        assert.equal(announcement.senderName, 'Administración');
        assert.equal(announcement.adminId, 'admin-lab');
        const duplicate = await game.sendChatAnnouncement(
          WORLD,
          'admin-lab',
          national.conversationId,
          'Aviso oficial de prueba',
          'chat-announcement-0001',
          Date.now() + 1,
          chatPolicy,
        );
        assert.equal(duplicate.messageId, announcement.messageId);
        await assert.rejects(
          () =>
            game.sendChatAnnouncement(
              WORLD,
              'admin-lab',
              national.conversationId,
              'otro aviso',
              'chat-announcement-0001',
              Date.now() + 2,
              chatPolicy,
            ),
          /idempotencia/,
        );
        const visible = await game.listChatMessages(WORLD, characterId, national.conversationId);
        assert.ok(visible.some((message) => message.messageId === announcement.messageId));
      });

      await test('si falla la auditoría, el mensaje no se confirma', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const direct = new ChatStore({ pool });
        await assert.rejects(
          () =>
            direct.sendMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'no debe persistir',
              'chat-audit-fail-0001',
              Date.now(),
              chatPolicy,
              { actorId: '', actorKind: 'player', action: 'chat.audit.fail' },
            ),
          /auditoría|actor_id|violates/,
        );
        const visible = await game.listChatMessages(
          WORLD,
          characterId,
          conversation.conversationId,
        );
        assert.equal(
          visible.some((message) => message.body === 'no debe persistir'),
          false,
        );
        await assert.rejects(
          () =>
            direct.sendMessage(
              WORLD,
              characterId,
              conversation.conversationId,
              'sin auditoría',
              'chat-audit-missing-0001',
              Date.now(),
              chatPolicy,
            ),
          /auditoría/,
        );
      });

      await test('reporte, resolución y moderación dejan traza sin borrar historial', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const message = await game.sendChatMessage(
          WORLD,
          characterId,
          conversation.conversationId,
          'mensaje reportado',
          'chat-report-0001',
          Date.now(),
          chatPolicy,
        );
        const report = await game.reportChatMessage(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
          message.messageId,
          'contenido ofensivo',
        );
        assert.equal(report.status, 'open');
        const reports = await game.listChatReports(WORLD, { status: 'open' });
        assert.ok(reports.some((item) => item.reportId === report.reportId));
        const resolved = await game.resolveChatReport(
          WORLD,
          'admin-lab',
          report.reportId,
          'actioned',
          'se retira el mensaje',
        );
        assert.equal(resolved.status, 'actioned');
        const moderation = await game.moderateChat(WORLD, 'admin-lab', {
          action: 'remove_message',
          reason: 'contenido ofensivo',
          messageId: message.messageId,
        });
        assert.equal(moderation.action, 'remove_message');
        const visible = await game.listChatMessages(
          WORLD,
          targetCharacterId,
          conversation.conversationId,
        );
        assert.equal(
          visible.some((item) => item.messageId === message.messageId),
          false,
        );
        const overview = await game.chatAdminOverview(WORLD, Date.now());
        assert.ok(overview.openReports >= 0);
      });

      await test('canales territoriales de prueba no se exponen sin el flag', async () => {
        const channel = await game.createChatChannel(WORLD, 'admin-lab', {
          kind: 'municipality',
          scopeId: 'la-habana',
          title: 'La Habana (prueba)',
          status: 'test_only',
        });
        const hidden = await game.listChatConversations(WORLD, characterId, false);
        assert.equal(
          hidden.some((item) => item.conversationId === channel.conversationId),
          false,
        );
        const visible = await game.listChatConversations(WORLD, characterId, true);
        assert.ok(visible.some((item) => item.conversationId === channel.conversationId));
        await assert.rejects(
          () =>
            game.sendChatMessage(
              WORLD,
              characterId,
              channel.conversationId,
              'no debe entrar',
              'chat-test-only-0001',
              Date.now(),
              chatPolicy,
            ),
          /no perteneces|deshabilitado/,
        );
      });
    });

    await group('API HTTP', async () => {
      // Permite probar la revocación de sesión de un WebSocket sin tocar el
      // resolver estático de las demás rutas de laboratorio.
      let chatSessionsValid = true;
      const staticChatPrincipals = createStaticTokenPrincipalResolver({
        'token-game': { playerId: characterId, worldIds: [WORLD] },
        'token-target': { playerId: targetCharacterId, worldIds: [WORLD] },
        'token-api-friend': { playerId: apiFriendId, worldIds: [WORLD] },
      });
      const chatPrincipals = {
        async resolve(request) {
          return chatSessionsValid ? staticChatPrincipals.resolve(request) : null;
        },
      };
      const chatHub = new ChatHub();
      const app = buildApp({
        pool,
        nodeEnv: 'test',
        logger: false,
        expectedMigrations: migrationIdentities(files),
        game: {
          service: game,
          principals: createStaticTokenPrincipalResolver({
            'token-game': { playerId: characterId, worldIds: [WORLD] },
          }),
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          now: () => 5_100_000,
        },
        npc: {
          service: game,
          principals: createStaticTokenPrincipalResolver({
            'token-game': { playerId: characterId, worldIds: [WORLD] },
          }),
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          audit: game,
          now: () => 5_100_000,
        },
        missions: {
          service: game,
          principals: createStaticTokenPrincipalResolver({
            'token-game': { playerId: characterId, worldIds: [WORLD] },
          }),
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          audit: game,
        },
        events: {
          service: game,
          principals: createStaticTokenPrincipalResolver({
            'token-game': { playerId: characterId, worldIds: [WORLD] },
          }),
        },
        social: {
          service: game,
          principals: createStaticTokenPrincipalResolver({
            'token-game': { playerId: characterId, worldIds: [WORLD] },
          }),
          audit: game,
          onBlocked: (worldId, ownerId, targetId) =>
            chatHub.closePair(worldId, ownerId, targetId, 'chat_blocked'),
        },
        socialNetwork: {
          service: game,
          principals: createStaticTokenPrincipalResolver({
            'token-game': { playerId: characterId, worldIds: [WORLD] },
            'token-target': { playerId: targetCharacterId, worldIds: [WORLD] },
            'token-api-friend': { playerId: apiFriendId, worldIds: [WORLD] },
          }),
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          audit: game,
          now: () => 5_100_000,
        },
        policies: {
          service: game,
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          audit: game,
        },
        chat: {
          service: game,
          principals: chatPrincipals,
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          hub: chatHub,
          enabled: true,
          privateEnabled: true,
          includeTestOnly: true,
          allowedOrigins: ['http://localhost'],
          sessionCheckIntervalMs: 20,
          now: () => 5_100_000,
          policy: {
            maxMessageLength: 120,
            rateLimitPerMinute: 100,
            playerRateLimitPerMinute: 100,
            allowLinks: false,
            newAccountMinAgeMs: 0,
            allowPublicWrite: false,
          },
        },
      });

      await test('vida, inventario y reloj responden por HTTP', async () => {
        const life = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/life`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(life.statusCode, 200);
        assert.equal(life.json().characterId, characterId);

        const inventory = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/inventory`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(inventory.statusCode, 200);
        assert.ok(inventory.json().items.some((item) => item.productId === 'pan'));

        const clock = await app.inject({ method: 'GET', url: `/worlds/${WORLD}/world-clock` });
        assert.equal(clock.statusCode, 200);
      });

      await test('la siesta por HTTP deja auditoría', async () => {
        const request = {
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/rest`,
          headers: { authorization: 'Bearer token-game' },
        };
        const state = async () =>
          (
            await pool.query(
              'SELECT * FROM game_character_life WHERE world_id=$1 AND character_id=$2',
              [WORLD, characterId],
            )
          ).rows;
        const prior = await state();
        await pool.query(
          "ALTER TABLE game_audit_log ADD CONSTRAINT lab_rest_fault CHECK(action <> 'game.life.siesta.start') NOT VALID",
        );
        try {
          assert.equal((await app.inject(request)).statusCode, 500);
          assert.deepEqual(await state(), prior);
        } finally {
          await pool.query('ALTER TABLE game_audit_log DROP CONSTRAINT lab_rest_fault');
        }
        const rest = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/rest`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(rest.statusCode, 200);
        assert.equal(rest.json().siesta.endsAtMs - rest.json().siesta.startedAtMs, 30_000);
        assert.deepEqual(
          (
            await pool.query(
              "SELECT a.created_at=l.updated_at AS same FROM game_character_life l JOIN game_audit_log a ON a.world_id=l.world_id AND a.subject=l.character_id::text WHERE l.world_id=$1 AND l.character_id=$2 AND a.action='game.life.siesta.start' ORDER BY a.created_at DESC LIMIT 1",
              [WORLD, characterId],
            )
          ).rows,
          [{ same: true }],
        );
        assert.deepEqual((await app.inject(request)).json().siesta, rest.json().siesta);
        const audits = await pool.query(
          "SELECT details->'siesta' AS siesta FROM game_audit_log WHERE world_id=$1 AND actor_id=$2 AND subject=$2 AND action='game.life.siesta.start' ORDER BY created_at DESC LIMIT 2",
          [WORLD, characterId],
        );
        assert.deepEqual(audits.rows, [
          { siesta: rest.json().siesta },
          { siesta: rest.json().siesta },
        ]);
      });

      await test('la API de alimentación consume, actualiza y es idempotente', async () => {
        await game.ensureFoodCatalog(WORLD);
        await pool.query(
          `INSERT INTO economy_inventory (world_id, owner_kind, owner_id, product_id, units)
           VALUES ($1, 'character', $2, 'pan', 5)
           ON CONFLICT (world_id, owner_kind, owner_id, product_id)
           DO UPDATE SET units = 5, version = economy_inventory.version + 1, updated_at = now()`,
          [WORLD, characterId],
        );
        await pool.query(
          `UPDATE game_character_life SET energy = 50, hunger = 50
            WHERE world_id = $1 AND character_id = $2`,
          [WORLD, characterId],
        );
        const before = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/inventory`,
          headers: { authorization: 'Bearer token-game' },
        });
        const panBefore = before.json().items.find((item) => item.productId === 'pan').units;

        const eat = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-1' },
          payload: { productId: 'pan', units: 1 },
        });
        assert.equal(eat.statusCode, 200);
        assert.equal(eat.json().consumed.productId, 'pan');
        assert.equal(eat.json().consumed.replayed, false);
        assert.equal(eat.json().consumed.satietyDelta, 12);
        assert.equal(eat.json().life.hunger, 62);
        assert.equal(
          eat.json().inventory.find((item) => item.productId === 'pan').units,
          panBefore - 1,
          'la respuesta devuelve el inventario ya actualizado',
        );

        const replay = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-1' },
          payload: { productId: 'pan', units: 1 },
        });
        assert.equal(replay.statusCode, 200);
        assert.equal(replay.json().consumed.replayed, true);
        const after = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/inventory`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(
          after.json().items.find((item) => item.productId === 'pan').units,
          panBefore - 1,
          'repetir la clave no descuenta dos veces',
        );
      });

      await test('la API de alimentación rechaza campos prohibidos, producto ajeno y no comestible', async () => {
        const bad = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-2' },
          payload: { productId: 'pan', characterId: 'otro' },
        });
        assert.equal(bad.statusCode, 400);

        const recovery = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-3' },
          payload: { productId: 'pan', satietyDelta: 100 },
        });
        assert.equal(recovery.statusCode, 400);

        const jabon = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-4' },
          payload: { productId: 'jabon' },
        });
        assert.equal(jabon.statusCode, 409);
        assert.equal(jabon.json().error, 'product_not_edible');

        const notOwned = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-5' },
          payload: { productId: 'aceite' },
        });
        assert.equal(notOwned.statusCode, 409);
        assert.equal(notOwned.json().error, 'inventory_insufficient');

        const forbidden = await app.inject({
          method: 'POST',
          url: `/worlds/other-world/players/me/eat`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'api-eat-key-6' },
          payload: { productId: 'pan' },
        });
        assert.equal(forbidden.statusCode, 403);

        const anonymous = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/eat`,
          headers: { 'idempotency-key': 'api-eat-key-7' },
          payload: { productId: 'pan' },
        });
        assert.equal(anonymous.statusCode, 401);
      });

      await test('la siesta conserva el desplazamiento al completarse y tras reiniciar', async () => {
        const start = 5_100_000;
        const base = (await game.getLife(WORLD, characterId, start)).timeOffsetMs;
        const during = await game.getLife(WORLD, characterId, start + 20_000);
        assert.ok(during.siesta);
        assert.equal(during.timeOffsetMs, base);
        const completed = await game.getLife(WORLD, characterId, start + 30_000);
        assert.equal(completed.siesta, null);
        assert.equal(completed.timeOffsetMs, base + 30_000);
        const clockAt30 = await game.getClock(WORLD, start + 30_000);
        assert.equal(completed.worldTimeMs, clockAt30.worldTimeMs - base - 30_000);
        const later = await game.getLife(WORLD, characterId, start + 300_000);
        const clockLater = await game.getClock(WORLD, start + 300_000);
        assert.equal(later.timeOffsetMs, base + 30_000);
        assert.equal(later.worldTimeMs, clockLater.worldTimeMs - base - 30_000);
        const repeated = await game.getLife(WORLD, characterId, start + 300_000);
        assert.equal(repeated.worldTimeMs, later.worldTimeMs);
        const restartedPool = createPgPool({
          connectionString: pool.options.connectionString,
          maxConnections: 2,
          applicationName: 'game-lab-restart',
        });
        try {
          const restarted = new GameStore({ pool: restartedPool });
          const persisted = await restarted.getLife(WORLD, characterId, start + 300_000);
          assert.equal(persisted.timeOffsetMs, base + 30_000);
          assert.equal(persisted.worldTimeMs, later.worldTimeMs);
        } finally {
          await restartedPool.end();
        }
      });

      await test('los límites 29 999 / 30 000 / 31 000 ms y las lecturas concurrentes son idempotentes', async () => {
        const start = 6_000_000;
        const base = (await game.getLife(WORLD, characterId, start)).timeOffsetMs;
        await game.startSiesta(WORLD, characterId, start);
        const before = await game.getLife(WORLD, characterId, start + 29_999);
        assert.ok(before.siesta);
        const at30 = await game.getLife(WORLD, characterId, start + 30_000);
        assert.equal(at30.siesta, null);
        assert.equal(at30.timeOffsetMs, base + 30_000);
        const at31 = await game.getLife(WORLD, characterId, start + 31_000);
        assert.equal(at31.timeOffsetMs, base + 30_000);
        const clock = await game.getClock(WORLD, start + 31_000);
        assert.equal(at31.worldTimeMs, clock.worldTimeMs - base - 30_000);

        const concurrentStart = 7_000_000;
        const baseConcurrent = (await game.getLife(WORLD, characterId, concurrentStart))
          .timeOffsetMs;
        await game.upsertMission({
          worldId: WORLD,
          missionId: 'descanso-real',
          title: 'Descansa',
          condition: { type: 'siesta_count', min: 100 },
        });
        const naps = async () =>
          (await game.listMissions(WORLD, characterId)).find((m) => m.missionId === 'descanso-real')
            .current;
        const priorNaps = await naps();
        await game.startSiesta(WORLD, characterId, concurrentStart, true);
        await game.startSiesta(WORLD, characterId, concurrentStart + 1, true);
        assert.equal(await naps(), priorNaps);
        const reads = await Promise.all(
          Array.from({ length: 10 }, () =>
            game.getLife(WORLD, characterId, concurrentStart + 31_000),
          ),
        );
        assert.ok(reads.every((read) => read.siesta === null));
        assert.ok(reads.every((read) => read.timeOffsetMs === baseConcurrent + 30_000));
        assert.equal(await naps(), priorNaps + 1);
        const clockConcurrent = await game.getClock(WORLD, concurrentStart + 31_000);
        assert.ok(
          reads.every(
            (read) => read.worldTimeMs === clockConcurrent.worldTimeMs - baseConcurrent - 30_000,
          ),
        );
        // Completion alone advances the mission even when no start audit was requested.
        await game.startSiesta(WORLD, characterId, concurrentStart + 40000, false);
        assert.equal(await naps(), priorNaps + 1);
        await game.getLife(WORLD, characterId, concurrentStart + 70000);
        assert.equal(await naps(), priorNaps + 2);
      });

      await test('la API de NPC crea, lista y decide', async () => {
        const state = {
          npcId: 'npc-api',
          locationId: 'havana-centro',
          needs: [
            { key: 'energy', value: 10, weight: 1 },
            { key: 'hunger', value: 50, weight: 1 },
          ],
          mood: 50,
          goals: [],
          memory: [],
          cooldownUntilMs: {},
        };
        const created = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/admin/npcs/npc-api`,
          headers: { authorization: 'Bearer admin-token' },
          payload: { displayName: 'Vecino API', state },
        });
        assert.equal(created.statusCode, 200);
        const list = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/npcs`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(list.statusCode, 200);
        assert.ok(list.json().items.some((item) => item.npcId === 'npc-api'));
        const decided = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/npcs/npc-api/decide`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            perception: {
              nowMs: 5_100_000,
              locationId: 'havana-centro',
              availableActions: [
                { id: 'rest', kind: 'rest', durationMinutes: 30, effects: { energy: 40 } },
              ],
              nearbyNpcIds: [],
              moneyMinor: 0,
            },
          },
        });
        assert.equal(decided.statusCode, 200);
        assert.equal(decided.json().decision.actionId, 'rest');
      });

      await test('la API de misiones crea, lista y reclama', async () => {
        const created = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/admin/missions/api-mission`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            title: 'Misión API',
            condition: { type: 'siesta_count', min: 1 },
            rewardCupMinor: 31,
          },
        });
        assert.equal(created.statusCode, 200);
        const list = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/missions`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(list.statusCode, 200);
        assert.ok(list.json().items.some((item) => item.missionId === 'api-mission'));
        const before = await economy.getWallet(WORLD, characterId);
        const claimed = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/missions/api-mission/claim`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(claimed.statusCode, 200);
        assert.equal(claimed.json().status, 'paid');
        assert.equal(claimed.json().rewardCupMinor, 31);
        assert.ok(claimed.json().journalId);
        const after = await economy.getWallet(WORLD, characterId);
        assert.equal(after.balances.CUP, before.balances.CUP + 31);
      });

      await test('la API de misiones rechaza ventanas inválidas, futuras y caducadas', async () => {
        const invalid = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/admin/missions/api-window-invalid`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            title: 'Ventana inválida',
            condition: { type: 'purchase_count', min: 1 },
            startsAtMs: 200,
            expiresAtMs: 100,
          },
        });
        assert.equal(invalid.statusCode, 400);
        assert.equal(invalid.json().error, 'invalid_window');

        const scheduled = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/admin/missions/api-window-future`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            title: 'Ventana futura',
            condition: { type: 'purchase_count', min: 1 },
            startsAtMs: Date.now() + 3_600_000,
          },
        });
        assert.equal(scheduled.statusCode, 200);
        const listed = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/missions`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(
          listed.json().items.find((item) => item.missionId === 'api-window-future')?.availability,
          'scheduled',
        );
        const early = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/missions/api-window-future/claim`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(early.statusCode, 409);
        assert.equal(early.json().error, 'mission_not_available');

        const expired = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/admin/missions/api-window-expired`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            title: 'Ventana caducada',
            condition: { type: 'purchase_count', min: 1 },
            expiresAtMs: Date.now() - 1_000,
          },
        });
        assert.equal(expired.statusCode, 200);
        const late = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/missions/api-window-expired/claim`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(late.statusCode, 409);
        assert.equal(late.json().error, 'mission_expired');
      });

      await test('la API de eventos responde autenticada', async () => {
        const response = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/events?limit=5`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(response.statusCode, 200);
        assert.ok(Array.isArray(response.json().items));
      });

      await test('la API social crea, lista y elimina relaciones', async () => {
        const created = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/relationships/${targetCharacterId}`,
          headers: { authorization: 'Bearer token-game' },
          payload: { kind: 'friend' },
        });
        assert.equal(created.statusCode, 200);
        const list = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/relationships`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.ok(list.json().items.some((item) => item.targetId === targetCharacterId));
        const removed = await app.inject({
          method: 'DELETE',
          url: `/worlds/${WORLD}/players/me/relationships/${targetCharacterId}?kind=friend`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(removed.json().removed, true);
      });

      await test('la API social expone perfil, solicitud, amistad, visita y resumen', async () => {
        await game.removeRelationship(WORLD, characterId, apiFriendId, 'friend');
        await game.removeRelationship(WORLD, apiFriendId, characterId, 'friend');
        const profile = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/profile`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(profile.statusCode, 200);
        const updated = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/profile`,
          headers: { authorization: 'Bearer token-game' },
          payload: { bio: 'Perfil API', city: 'La Habana', showBio: true, showCity: false },
        });
        assert.equal(updated.statusCode, 200);
        assert.equal(updated.json().visibility.city, false);
        const publicProfile = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/${characterId}/profile`,
          headers: { authorization: 'Bearer token-target' },
        });
        assert.equal(publicProfile.statusCode, 200);
        assert.equal(publicProfile.json().bio, 'Perfil API');
        assert.equal(publicProfile.json().city, undefined);
        const sent = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/friend-requests`,
          headers: { authorization: 'Bearer token-game' },
          payload: { targetId: apiFriendId, message: 'Hola' },
        });
        assert.equal(sent.statusCode, 201);
        const requestId = sent.json().requestId;
        const outgoing = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/friend-requests?direction=outgoing`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.ok(outgoing.json().items.some((item) => item.requestId === requestId));
        const accepted = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/friend-requests/${requestId}/accept`,
          headers: { authorization: 'Bearer token-api-friend' },
        });
        assert.equal(accepted.statusCode, 200);
        assert.equal(accepted.json().status, 'accepted');
        const friends = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/friends`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.ok(friends.json().items.some((item) => item.targetId === apiFriendId));
        const visited = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/${targetCharacterId}/visit`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(visited.statusCode, 200);
        const summary = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/me/social-summary`,
          headers: { authorization: 'Bearer token-target' },
        });
        assert.equal(summary.statusCode, 200);
        assert.ok(summary.json().visitsReceived30d >= 1);
        const search = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/search?q=game_api_friend`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(search.statusCode, 200);
        assert.equal(search.json().items[0]?.username, 'game_api_friend');
        assert.equal(search.json().items[0]?.relationship, 'friend');
        const badSearch = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/search?q=x`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(badSearch.statusCode, 400);
      });

      await test('la administración social exige token y agrega métricas', async () => {
        const denied = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/admin/social/overview`,
        });
        assert.equal(denied.statusCode, 403);
        const overview = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/admin/social/overview`,
          headers: { authorization: 'Bearer admin-token' },
        });
        assert.equal(overview.statusCode, 200);
        assert.ok(overview.json().friends >= 2, JSON.stringify(overview.json()));
        const player = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/admin/players/${characterId}/social`,
          headers: { authorization: 'Bearer admin-token' },
        });
        assert.equal(player.statusCode, 200);
        assert.equal(player.json().profile.characterId, characterId);
        const removed = await app.inject({
          method: 'DELETE',
          url: `/worlds/${WORLD}/admin/social/relationships/${characterId}/${apiFriendId}/friend`,
          headers: { authorization: 'Bearer admin-token' },
        });
        assert.equal(removed.statusCode, 200);
        assert.equal(removed.json().removed, true);
      });

      await test('la API de políticas crea, activa y evalúa', async () => {
        const created = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/policies/api-limit`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            scope: 'economy.transfer',
            priority: 10,
            conditions: { field: 'amountMinor', op: 'gt', value: 100000 },
            actions: [{ type: 'deny', reason: 'límite' }],
          },
        });
        assert.equal(created.statusCode, 201);
        const version = created.json().version;
        const activated = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/policies/api-limit/${version}/activate`,
          headers: { authorization: 'Bearer admin-token' },
        });
        assert.equal(activated.statusCode, 200);
        const evaluated = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/policies/evaluate`,
          headers: { authorization: 'Bearer admin-token' },
          payload: { scope: 'economy.transfer', context: { amountMinor: 200000 } },
        });
        assert.equal(evaluated.statusCode, 200);
        assert.ok(evaluated.json().trace.some((item) => item.decision === 'deny'));
      });

      await test('la API de chat crea privado, envía, lee, reporta y exige admin', async () => {
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'friend');
        await game.upsertRelationship(WORLD, targetCharacterId, characterId, 'friend');
        const anonymous = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations`,
        });
        assert.equal(anonymous.statusCode, 401);
        const list = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(list.statusCode, 200);
        const national = list.json().items.find((item) => item.kind === 'country');
        assert.ok(national);
        const nationalWrite = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/conversations/${national.conversationId}/messages`,
          headers: {
            authorization: 'Bearer token-game',
            'idempotency-key': 'chat-http-national-1',
          },
          payload: { body: 'no permitido' },
        });
        assert.equal(nationalWrite.statusCode, 409);

        const privateChat = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/private`,
          headers: { authorization: 'Bearer token-game' },
          payload: { targetId: targetCharacterId },
        });
        assert.equal(privateChat.statusCode, 200);
        const conversationId = privateChat.json().conversationId;

        const sent = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'chat-http-message-1' },
          payload: { body: 'Hola por HTTP' },
        });
        assert.equal(sent.statusCode, 201);
        const duplicate = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages`,
          headers: { authorization: 'Bearer token-game', 'idempotency-key': 'chat-http-message-1' },
          payload: { body: 'Hola por HTTP' },
        });
        assert.equal(duplicate.statusCode, 201);
        assert.equal(duplicate.json().messageId, sent.json().messageId);

        const otherList = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations`,
          headers: { authorization: 'Bearer token-target' },
        });
        assert.ok(otherList.json().items.some((item) => item.conversationId === conversationId));
        const messages = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages`,
          headers: { authorization: 'Bearer token-target' },
        });
        assert.equal(messages.statusCode, 200);
        assert.ok(messages.json().items.some((item) => item.body === 'Hola por HTTP'));
        const badCursor = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages?afterSeq=-1`,
          headers: { authorization: 'Bearer token-target' },
        });
        assert.equal(badCursor.statusCode, 400);
        const bothCursors = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages?afterSeq=0&beforeSeq=10`,
          headers: { authorization: 'Bearer token-target' },
        });
        assert.equal(bothCursors.statusCode, 400);

        const forbidden = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages`,
          headers: { authorization: 'Bearer token-api-friend' },
        });
        assert.equal(forbidden.statusCode, 403);

        const read = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/read`,
          headers: { authorization: 'Bearer token-target' },
          payload: { seq: sent.json().seq },
        });
        assert.equal(read.statusCode, 200);
        assert.equal(read.json().unreadCount, 0);

        const report = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/conversations/${conversationId}/messages/${sent.json().messageId}/report`,
          headers: { authorization: 'Bearer token-target' },
          payload: { reason: 'contenido ofensivo' },
        });
        assert.equal(report.statusCode, 200);
        assert.equal(report.json().status, 'open');

        const adminDenied = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/admin/chat/overview`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(adminDenied.statusCode, 403);
        const admin = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/admin/chat/overview`,
          headers: { authorization: 'Bearer admin-token' },
        });
        assert.equal(admin.statusCode, 200);
        assert.ok(admin.json().messages24h >= 1);

        const announcement = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/chat/announcements`,
          headers: {
            authorization: 'Bearer admin-token',
            'idempotency-key': 'chat-http-announce-1',
          },
          payload: {
            conversationId: national.conversationId,
            body: 'Aviso HTTP oficial',
          },
        });
        assert.equal(announcement.statusCode, 200);
        assert.equal(announcement.json().senderKind, 'admin');
        const announcementDuplicate = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/chat/announcements`,
          headers: {
            authorization: 'Bearer admin-token',
            'idempotency-key': 'chat-http-announce-1',
          },
          payload: {
            conversationId: national.conversationId,
            body: 'Aviso HTTP oficial',
          },
        });
        assert.equal(announcementDuplicate.json().messageId, announcement.json().messageId);
        const playerAnnouncement = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/chat/announcements`,
          headers: {
            authorization: 'Bearer token-game',
            'idempotency-key': 'chat-http-announce-2',
          },
          payload: { conversationId: national.conversationId, body: 'no autorizado' },
        });
        assert.equal(playerAnnouncement.statusCode, 403);
        const nationalMessages = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations/${national.conversationId}/messages`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.ok(
          nationalMessages
            .json()
            .items.some((item) => item.messageId === announcement.json().messageId),
        );

        const channel = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/admin/chat/channels`,
          headers: { authorization: 'Bearer admin-token' },
          payload: {
            kind: 'province',
            scopeId: 'la-habana',
            title: 'La Habana (prueba)',
            status: 'test_only',
          },
        });
        assert.equal(channel.statusCode, 200);
        assert.equal(channel.json().status, 'test_only');
      });

      await test('el WebSocket entrega mensajes confirmados y rechaza sin sesión', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        await app.ready();
        const events = [];
        const ws = await app.injectWS(
          `/ws/chat?worldId=${WORLD}`,
          { headers: { authorization: 'Bearer token-game', origin: 'http://localhost' } },
          {
            onInit: (socket) => {
              socket.on('message', (raw) => events.push(JSON.parse(String(raw))));
            },
          },
        );
        for (let i = 0; i < 50 && !events.some((event) => event.type === 'subscribed'); i += 1) {
          ws.send(
            JSON.stringify({ type: 'subscribe', conversationId: conversation.conversationId }),
          );
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        assert.ok(events.some((event) => event.type === 'subscribed'));
        const subscribedBefore = events.filter((event) => event.type === 'subscribed').length;
        ws.send(JSON.stringify({ type: 'subscribe', conversationId: conversation.conversationId }));
        for (
          let i = 0;
          i < 50 &&
          events.filter((event) => event.type === 'subscribed').length <= subscribedBefore;
          i += 1
        ) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        assert.equal(
          chatHub.connectionCount(conversation.conversationId),
          1,
          'reenviar subscribe no debe duplicar el suscriptor en el hub',
        );
        const live = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/chat/conversations/${conversation.conversationId}/messages`,
          headers: { authorization: 'Bearer token-target', 'idempotency-key': 'chat-ws-0001' },
          payload: { body: 'mensaje en vivo' },
        });
        assert.equal(live.statusCode, 201);
        for (let i = 0; i < 50 && !events.some((event) => event.type === 'message'); i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const liveMessages = events
          .filter((event) => event.type === 'message')
          .map((event) => event.message.seq);
        assert.equal(new Set(liveMessages).size, liveMessages.length, 'sin duplicados por seq');
        assert.ok(
          events.some(
            (event) => event.type === 'message' && event.message.body === 'mensaje en vivo',
          ),
        );
        const replayEvents = [];
        const replay = await app.injectWS(
          `/ws/chat?worldId=${WORLD}`,
          { headers: { authorization: 'Bearer token-game', origin: 'http://localhost' } },
          {
            onInit: (socket) => {
              socket.on('message', (raw) => replayEvents.push(JSON.parse(String(raw))));
            },
          },
        );
        for (
          let i = 0;
          i < 50 && !replayEvents.some((event) => event.type === 'subscribed');
          i += 1
        ) {
          replay.send(
            JSON.stringify({ type: 'subscribe', conversationId: conversation.conversationId }),
          );
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const replaySubscribed = replayEvents.find((event) => event.type === 'subscribed');
        assert.ok(replaySubscribed);
        assert.ok(
          replaySubscribed.messages.some((message) => message.body === 'mensaje en vivo'),
          'el backlog de subscribed recupera mensajes ya confirmados',
        );
        replay.close();
        ws.close();

        const badOrigin = await app.injectWS(`/ws/chat?worldId=${WORLD}`, {
          headers: { authorization: 'Bearer token-game', origin: 'https://evil.example' },
        });
        assert.equal(
          await new Promise((resolve) => badOrigin.on('close', resolve)),
          1008,
          'un origen no autorizado se rechaza',
        );

        const revocable = await app.injectWS(`/ws/chat?worldId=${WORLD}`, {
          headers: { authorization: 'Bearer token-game', origin: 'http://localhost' },
        });
        const revocableEvents = [];
        revocable.on('message', (raw) => revocableEvents.push(String(raw)));
        for (
          let i = 0;
          i < 50 && !revocableEvents.some((raw) => raw.includes('subscribed'));
          i += 1
        ) {
          revocable.send(
            JSON.stringify({ type: 'subscribe', conversationId: conversation.conversationId }),
          );
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        chatSessionsValid = false;
        const revokeClose = await Promise.race([
          new Promise((resolve) => revocable.on('close', resolve)),
          new Promise((resolve) => setTimeout(() => resolve('timeout'), 2_000)),
        ]);
        chatSessionsValid = true;
        assert.equal(revokeClose, 1008, 'una sesión revocada cierra el WebSocket');

        const anonymous = await app.injectWS(`/ws/chat?worldId=${WORLD}`);
        const closeCode = await new Promise((resolve) => anonymous.on('close', resolve));
        assert.equal(closeCode, 1008);
      });

      await test('recupera más de 100 mensajes de backlog sin huecos ni duplicados', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const bulkBodies = [];
        for (let index = 0; index < 120; index += 1) {
          const body = `backlog-${index.toString().padStart(3, '0')}`;
          bulkBodies.push(body);
          const sent = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/chat/conversations/${conversation.conversationId}/messages`,
            headers: {
              authorization: index % 2 === 0 ? 'Bearer token-game' : 'Bearer token-target',
              'idempotency-key': `chat-backlog-${index}`,
            },
            payload: { body },
          });
          assert.equal(sent.statusCode, 201, `falló el mensaje ${index}`);
        }
        const events = [];
        const socket = await app.injectWS(
          `/ws/chat?worldId=${WORLD}`,
          { headers: { authorization: 'Bearer token-game', origin: 'http://localhost' } },
          {
            onInit: (ws) => {
              ws.on('message', (raw) => {
                const event = JSON.parse(String(raw));
                events.push(event);
                if (event.type === 'subscribed' && event.hasMore === true) {
                  const last = event.messages.at(-1)?.seq ?? 0;
                  ws.send(
                    JSON.stringify({
                      type: 'subscribe',
                      conversationId: conversation.conversationId,
                      afterSeq: last,
                    }),
                  );
                }
              });
            },
          },
        );
        socket.send(
          JSON.stringify({ type: 'subscribe', conversationId: conversation.conversationId }),
        );
        for (let attempt = 0; attempt < 200; attempt += 1) {
          const received = events
            .filter((event) => event.type === 'subscribed')
            .flatMap((event) => event.messages ?? [])
            .filter((message) => bulkBodies.includes(message.body));
          if (received.length >= 120) break;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        const pages = events.filter((event) => event.type === 'subscribed');
        const received = pages
          .flatMap((event) => event.messages ?? [])
          .filter((message) => bulkBodies.includes(message.body));
        const sequences = received.map((message) => message.seq).sort((a, b) => a - b);
        assert.equal(received.length, 120, 'deben recuperarse los 120 mensajes');
        assert.equal(new Set(sequences).size, 120, 'no puede haber duplicados');
        assert.deepEqual(
          sequences,
          Array.from({ length: 120 }, (_, index) => sequences[0] + index),
          'las secuencias deben ser contiguas',
        );
        assert.equal(pages.at(-1)?.hasMore, false, 'la última página no debe indicar hasMore');
        assert.equal(new Set(pages.map((page) => page.conversationId)).size, 1);
        socket.close();
      });

      await test('10.500 mensajes se recuperan por HTTP sin huecos ni duplicados', async () => {
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const total = 10_500;
        await pool.query('DELETE FROM chat_message WHERE conversation_id = $1::uuid', [
          conversation.conversationId,
        ]);
        await pool.query(
          `INSERT INTO chat_message
             (message_id, conversation_id, world_id, sender_id, seq, body, idempotency_key)
           SELECT gen_random_uuid(), $1::uuid, $2, $3::uuid, g,
                  'bulk-' || lpad(g::text, 5, '0'),
                  'bulk-' || lpad(g::text, 5, '0')
             FROM generate_series(1, $4::int) AS g`,
          [conversation.conversationId, WORLD, characterId, total],
        );
        const collected = [];
        let cursor = total + 1;
        let pages = 0;
        for (;;) {
          const page = await game.listChatMessagePage(
            WORLD,
            characterId,
            conversation.conversationId,
            { beforeSeq: cursor, limit: 100 },
          );
          collected.push(...page.items);
          pages += 1;
          if (!page.hasMore) break;
          const minimum = Math.min(...page.items.map((message) => message.seq));
          assert.ok(minimum < cursor, 'el cursor HTTP debe avanzar');
          cursor = minimum;
          assert.ok(pages < 200, 'la paginación no debe entrar en bucle');
        }
        const sequences = collected.map((message) => message.seq).sort((a, b) => a - b);
        assert.equal(collected.length, total, 'deben recuperarse los 10.500 mensajes');
        assert.equal(new Set(sequences).size, total, 'no puede haber duplicados');
        assert.equal(sequences[0], 1);
        assert.equal(sequences.at(-1), total);
        assert.deepEqual(
          sequences,
          Array.from({ length: total }, (_, index) => index + 1),
          'las secuencias deben ser contiguas',
        );
        assert.equal(pages, Math.ceil(total / 100));
      });

      await test('25 jugadores concurrentes: mensajes, lectura y bloqueo', async () => {
        const chatPolicy = {
          maxMessageLength: 120,
          rateLimitPerMinute: 1_000_000,
          playerRateLimitPerMinute: 1_000_000,
          allowLinks: false,
          newAccountMinAgeMs: 0,
          allowPublicWrite: false,
        };
        const password = await hashPassword('Load-Password-2026!');
        const players = [];
        for (let index = 0; index < 25; index += 1) {
          const username = `load_${index.toString().padStart(2, '0')}`;
          const registeredPlayer = await identity.register(
            {
              username,
              email: `${username}@example.invalid`,
              password,
              worldId: WORLD,
            },
            NOW,
          );
          assert.equal(registeredPlayer.ok, true, `no se creó ${username}`);
          const id = registeredPlayer.character.characterId;
          players.push(id);
          await game.upsertRelationship(WORLD, characterId, id, 'friend');
          await game.upsertRelationship(WORLD, id, characterId, 'friend');
        }
        const beforeMemory = process.memoryUsage().heapUsed;
        const startedAt = performance.now();
        const results = await Promise.all(
          players.map(async (otherId, index) => {
            const conversation = await game.createPrivateChat(WORLD, characterId, otherId);
            const sends = await Promise.all(
              Array.from({ length: 4 }, (_, offset) =>
                game.sendChatMessage(
                  WORLD,
                  offset % 2 === 0 ? characterId : otherId,
                  conversation.conversationId,
                  `load-${index}-${offset}`,
                  `load-${index}-${offset}-key`,
                  20_000 + index * 10 + offset,
                  chatPolicy,
                ),
              ),
            );
            const persisted = await game.listChatMessages(
              WORLD,
              characterId,
              conversation.conversationId,
            );
            const sequences = persisted.map((message) => message.seq).sort((a, b) => a - b);
            assert.equal(sequences.length, 4, 'deben persistir los 4 mensajes');
            assert.equal(new Set(sequences).size, 4, 'las secuencias no se duplican');
            assert.deepEqual(
              sequences,
              Array.from({ length: 4 }, (_, offset) => sequences[0] + offset),
              'las secuencias concurrentes deben ser contiguas',
            );
            const maxSeq = sequences.at(-1);
            const read = await game.markChatRead(
              WORLD,
              otherId,
              conversation.conversationId,
              maxSeq,
            );
            assert.equal(read.unreadCount, 0);
            return { conversationId: conversation.conversationId, sends, otherId };
          }),
        );
        const elapsedMs = performance.now() - startedAt;
        const afterMemory = process.memoryUsage().heapUsed;
        for (const result of results.slice(0, 3)) {
          await game.upsertRelationship(WORLD, characterId, result.otherId, 'blocked');
        }
        const blockedConversation = results[0].conversationId;
        await assert.rejects(
          () => game.listChatMessages(WORLD, characterId, blockedConversation),
          /bloqueo|no está disponible|denegado|bloquead/i,
          'el bloqueo debe impedir el historial privado',
        );
        console.log(
          `    25 jugadores · ${results.length * 4} mensajes · ${elapsedMs.toFixed(1)} ms ` +
            `(${((results.length * 4 * 1000) / elapsedMs).toFixed(1)} msg/s) · ` +
            `heap ${(afterMemory / 1024 / 1024).toFixed(1)} MB ` +
            `(Δ ${((afterMemory - beforeMemory) / 1024 / 1024).toFixed(1)} MB)`,
        );
      });

      await test('bloquear cierra el WebSocket del privado y deniega el historial', async () => {
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'friend');
        await game.upsertRelationship(WORLD, targetCharacterId, characterId, 'friend');
        const conversation = await game.createPrivateChat(WORLD, characterId, targetCharacterId);
        const events = [];
        const ws = await app.injectWS(
          `/ws/chat?worldId=${WORLD}`,
          { headers: { authorization: 'Bearer token-game', origin: 'http://localhost' } },
          {
            onInit: (socket) => {
              socket.on('message', (raw) => events.push(JSON.parse(String(raw))));
            },
          },
        );
        for (let i = 0; i < 50 && !events.some((event) => event.type === 'subscribed'); i += 1) {
          ws.send(
            JSON.stringify({ type: 'subscribe', conversationId: conversation.conversationId }),
          );
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        assert.ok(events.some((event) => event.type === 'subscribed'));
        const closePromise = new Promise((resolve) => ws.on('close', resolve));
        const blocked = await app.inject({
          method: 'PUT',
          url: `/worlds/${WORLD}/players/me/relationships/${targetCharacterId}`,
          headers: { authorization: 'Bearer token-game' },
          payload: { kind: 'blocked' },
        });
        assert.equal(blocked.statusCode, 200);
        const closeCode = await Promise.race([
          closePromise,
          new Promise((resolve) => setTimeout(() => resolve('timeout'), 2_000)),
        ]);
        assert.equal(closeCode, 1008, 'el socket abierto se cierra al bloquear');
        const history = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/chat/conversations/${conversation.conversationId}/messages`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(history.statusCode, 409);
        const profile = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/players/${targetCharacterId}/profile`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(profile.statusCode, 403);
        const visit = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/${targetCharacterId}/visit`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(visit.statusCode, 403);
        await game.removeRelationship(WORLD, characterId, targetCharacterId, 'blocked');
        await game.upsertRelationship(WORLD, characterId, targetCharacterId, 'friend');
        await game.upsertRelationship(WORLD, targetCharacterId, characterId, 'friend');
      });

      await test('la administración exige token y lista auditoría', async () => {
        const denied = await app.inject({ method: 'GET', url: `/worlds/${WORLD}/admin/audit` });
        assert.equal(denied.statusCode, 403);
        const audit = await app.inject({
          method: 'GET',
          url: `/worlds/${WORLD}/admin/audit?limit=5`,
          headers: { authorization: 'Bearer admin-token' },
        });
        assert.equal(audit.statusCode, 200);
        assert.ok(audit.json().total >= 1);
      });

      await app.close();
    });

    await group('persistencia', async () => {
      await test('el estado sobrevive a un pool nuevo', async () => {
        const before = await game.getLife(WORLD, characterId, 5_100_001);
        const other = createPgPool({
          connectionString: connectionString(server, `game_${RUN_ID}`),
          maxConnections: 2,
          applicationName: 'game-lab-reload',
        });
        try {
          const reloaded = new GameStore({ pool: other });
          const after = await reloaded.getLife(WORLD, characterId, 5_100_001);
          assert.equal(after.energy, before.energy);
          assert.equal(after.siesta?.startedAtMs, before.siesta?.startedAtMs);
        } finally {
          await other.end();
        }
      });
    });

    console.log(`\nRESULTADO: ${passed} PASS, ${failed} FAIL`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    shuttingDown = true;
    await pool.end().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await server.stop();
  }
}

main().catch((error) => {
  console.error('[game-lab] FALLÓ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
