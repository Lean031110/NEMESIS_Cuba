/**
 * Laboratorio GAME: reloj, vida, siesta, inventario y auditoría contra
 * PostgreSQL real. Sin mocks de los stores.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/game-core/run.mjs
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { startPostgres, REPO_ROOT } from '../runtime-hardening-pg17/lib/pg.mjs';
import {
  createPgPool,
  loadMigrations,
  migrationIdentities,
  runMigrations,
  sqlClientFrom,
} from '../../packages/runtime/dist/index.js';
import { GameStore, PolicyGate, PolicyStore } from '../../packages/game-store/dist/index.js';
import { EconomyStore } from '../../packages/economy-store/dist/index.js';
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';
import { StaticAdminResolver } from '../../services/api/dist/admin.js';
import { createGameStore } from '../../services/api/dist/wiring.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'game-lab';
const NOW = new Date('2026-12-08T12:00:00.000Z');

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  const versions = files.map((file) => file.version);
  assert.ok(
    versions.some((v) => v.startsWith('0007')),
    `falta la migración del núcleo lúdico (tenemos ${versions.join(', ')})`,
  );

  const server = await startPostgres({ database: `game_${RUN_ID}` });
  const pool = createPgPool({
    connectionString: connectionString(server, `game_${RUN_ID}`),
    maxConnections: 8,
    applicationName: 'game-lab',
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

    await group('reloj del mundo', async () => {
      await test('avanza y calcula ticks', async () => {
        const start = await game.getClock(WORLD, 1_000);
        assert.equal(start.worldTimeMs, 1_000);
        assert.equal(start.tick, 0);
        const later = await game.getClock(WORLD, 61_000);
        assert.equal(later.worldTimeMs, 61_000);
        assert.equal(later.tick, 1);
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
        assert.equal(later.hunger, 100);
      });

      await test('la siesta dura 30 s y no consume vida', async () => {
        const start = await game.startSiesta(WORLD, characterId, 4_000_000);
        assert.equal(start.siesta.endsAtMs - start.siesta.startedAtMs, 30_000);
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

    await group('API HTTP', async () => {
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
        },
        policies: {
          service: game,
          admins: new StaticAdminResolver({ 'admin-token': 'game-admin' }),
          audit: game,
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
        const rest = await app.inject({
          method: 'POST',
          url: `/worlds/${WORLD}/players/me/rest`,
          headers: { authorization: 'Bearer token-game' },
        });
        assert.equal(rest.statusCode, 200);
        assert.equal(rest.json().siesta.endsAtMs - rest.json().siesta.startedAtMs, 30_000);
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
        await game.startSiesta(WORLD, characterId, concurrentStart);
        const reads = await Promise.all(
          Array.from({ length: 10 }, () =>
            game.getLife(WORLD, characterId, concurrentStart + 31_000),
          ),
        );
        assert.ok(reads.every((read) => read.siesta === null));
        assert.ok(reads.every((read) => read.timeOffsetMs === baseConcurrent + 30_000));
        const clockConcurrent = await game.getClock(WORLD, concurrentStart + 31_000);
        assert.ok(
          reads.every(
            (read) => read.worldTimeMs === clockConcurrent.worldTimeMs - baseConcurrent - 30_000,
          ),
        );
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
    await pool.end().catch(() => undefined);
    await server.stop();
  }
}

main().catch((error) => {
  console.error('[game-lab] FALLÓ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
