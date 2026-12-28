/**
 * Laboratorio de instituciones y membresías contra PostgreSQL real.
 *
 * Cubre creación idempotente, invitaciones, rangos, concurrencia, aislamiento
 * entre mundos, persistencia tras reiniciar el pool y las rutas HTTP.
 *
 * Ejecutar (desde la raíz, tras preparar PostgreSQL y el build según docs/institutions/README.md):
 *   node tools/institutions-lab/run.mjs
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import path from 'node:path';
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
  PlayerInstitutionError,
  PlayerInstitutionStore,
} from '../../packages/game-store/dist/index.js';
import {
  IdentityStore,
  hashPassword,
  SessionPrincipalResolver,
  CaptureEmailTransport,
  SESSION_COOKIE,
  CSRF_COOKIE,
} from '../../services/api/dist/auth.js';
import { buildApp } from '../../services/api/dist/app.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'institutions-lab';
const OTHER_WORLD = 'other-world';
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

async function expectError(promise, code, status) {
  let thrown;
  try {
    await promise;
  } catch (error) {
    thrown = error;
  }
  assert.ok(thrown !== undefined, `se esperaba el error ${code}`);
  assert.ok(thrown instanceof PlayerInstitutionError, `error inesperado: ${String(thrown)}`);
  assert.equal(thrown.code, code);
  if (status !== undefined) assert.equal(thrown.status, status);
}

function countingPool(pool) {
  let count = 0;
  return {
    proxy: {
      query: (...args) => {
        count += 1;
        return pool.query(...args);
      },
      connect: async () => {
        const client = await pool.connect();
        return {
          query: (...args) => {
            count++;
            return client.query(...args);
          },
          release: (...args) => client.release(...args),
        };
      },
    },
    reset: () => {
      count = 0;
    },
    get count() {
      return count;
    },
  };
}

// pg_locks reads the live lock manager. A holder's pg_stat_activity snapshot can
// predate the waiting backend and stay unchanged until the holder ends its transaction.
async function waitForBlockedSession(observer, pid) {
  const deadline = performance.now() + 10000;
  while (performance.now() < deadline) {
    const r = await observer.query({
      text: 'SELECT EXISTS(SELECT FROM pg_locks WHERE NOT granted AND $1=ANY(pg_blocking_pids(pid))) AS waiting',
      values: [pid],
      query_timeout: Math.max(1, Math.ceil(deadline - performance.now())),
    });
    if (r.rows[0].waiting && performance.now() < deadline) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('no se observó la espera por la fila antes del plazo');
}

class FixtureInvalid extends Error {}
async function withDeadline(work, timeout, label) {
  let timer;
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
// Each race owns its worker connections so a stalled socket cannot hold the pool open.
function raceWorker(pool) {
  let stopped = false;
  const live = new Set();
  const connect = async () => {
    const client = await pool.connect();
    if (stopped) {
      client.release(true);
      throw new Error('worker cancelado');
    }
    const release = (discard = false) => {
      if (live.delete(release)) client.release(discard);
    };
    live.add(release);
    return { query: client.query.bind(client), release };
  };
  const store = new PlayerInstitutionStore({
    pool: {
      connect,
      query: async (...args) => {
        const c = await connect();
        try {
          return await c.query(...args);
        } finally {
          c.release();
        }
      },
    },
  });
  return {
    store,
    cancel() {
      stopped = true;
      for (const release of live) release(true);
    },
  };
}
function invalidFixture(...errors) {
  const all = errors.filter(Boolean);
  return new FixtureInvalid(all.map((e) => e.message).join('; '), { cause: all[0] });
}
async function finishLock(client, open, outcome, primary, restore, worker, uncertain = false) {
  let rollback, timeout;
  try {
    if (open && !uncertain) await client.query({ text: 'ROLLBACK', query_timeout: 3000 });
  } catch (e) {
    rollback = e;
  } finally {
    client.release(uncertain || Boolean(rollback));
  }
  if (outcome)
    try {
      await withDeadline(
        Promise.allSettled([outcome]),
        5000,
        'worker no terminó tras liberar el bloqueo',
      );
    } catch (e) {
      timeout = e;
      worker.cancel();
    }
  try {
    if (restore) await withDeadline(restore(), 5000, 'restauración fuera de plazo');
  } catch (e) {
    throw invalidFixture(primary, rollback, timeout, e);
  }
  if (timeout || rollback) throw invalidFixture(primary, rollback, timeout);
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  assert.ok(
    files.some((file) => file.version === '0029'),
    'falta la migración de instituciones (0029)',
  );

  const server = await startPostgres({ database: `institutions_${RUN_ID}` });
  const pool = createPgPool({
    connectionString: connectionString(server, `institutions_${RUN_ID}`),
    maxConnections: 8,
    applicationName: 'institutions-lab',
  });
  let shuttingDown = false;
  pool.on('error', (error) => {
    if (!shuttingDown) console.error('[institutions-lab] error de pool:', error.message);
  });

  let passed = 0;
  let failed = 0;

  async function group(name, fn) {
    console.log(`\n▶ ${name}`);
    try {
      await fn();
    } catch (error) {
      if (error instanceof FixtureInvalid) throw error;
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
      if (error instanceof FixtureInvalid) throw error;
      console.log(`  ✗ ${name}: ${error.message}`);
      failed += 1;
    }
  }

  let primaryFailure;
  try {
    const client = await pool.connect();
    try {
      await runMigrations(sqlClientFrom(client), files);
    } finally {
      client.release();
    }

    const identity = new IdentityStore(pool);
    const password = await hashPassword('Institutions-Password-2026!');
    async function register(username, worldId) {
      const result = await identity.register(
        { username, email: `${username}@example.invalid`, password, worldId },
        new Date(NOW),
      );
      assert.equal(result.ok, true, `no se pudo crear ${username}`);
      return result.character.characterId;
    }

    const ownerId = await register('inst_owner', WORLD);
    const memberId = await register('inst_member', WORLD);
    const outsiderId = await register('inst_outsider', WORLD);
    const foreignId = await register('inst_foreign', OTHER_WORLD);
    const limitOwnerId = await register('inst_limit_owner', WORLD);

    const store = new PlayerInstitutionStore({ pool });
    let communityId;
    let hospitalId;

    await group('creación', async () => {
      await test('crea la institución, su membresía de fundador y la auditoría', async () => {
        const created = await store.create(
          WORLD,
          ownerId,
          {
            kind: 'community',
            name: 'Bodega Central',
            description: '  Compra, venta y trueque del barrio.  ',
          },
          'create-key-0001',
        );
        communityId = created.institutionId;
        assert.equal(created.kind, 'community');
        assert.equal(created.name, 'Bodega Central');
        assert.ok(
          (await store.list(WORLD, ownerId, { query: 'Bodega   Central' })).items.some(
            (i) => i.institutionId === created.institutionId,
          ),
        );
        assert.equal(created.slug, 'bodega-central');
        assert.equal(created.description, 'Compra, venta y trueque del barrio.');
        assert.equal(created.status, 'active');
        assert.equal(created.ownerCharacterId, ownerId);
        assert.equal(created.memberCount, 1);
        assert.equal(created.myRole?.key, 'owner');
        assert.equal(created.myRole?.rank, 100);

        const audit = await pool.query(
          `SELECT action, subject FROM game_audit_log
            WHERE world_id = $1 AND action = 'player_institution.create' AND subject = $2`,
          [WORLD, communityId],
        );
        assert.equal(audit.rows.length, 1);
      });

      await test('la misma clave devuelve la misma institución sin duplicar', async () => {
        const replay = await store.create(
          WORLD,
          ownerId,
          {
            kind: 'community',
            name: 'Bodega Central',
            description: 'Compra, venta y trueque del barrio.',
          },
          'create-key-0001',
        );
        assert.equal(replay.institutionId, communityId);
        assert.equal(replay.memberCount, 1);
        const rows = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution WHERE world_id = $1 AND owner_character_id = $2`,
          [WORLD, ownerId],
        );
        assert.equal(rows.rows[0].n, 1);
      });

      await test('la misma clave con otro contenido se rechaza', async () => {
        await expectError(
          store.create(
            WORLD,
            ownerId,
            { kind: 'community', name: 'Otra Bodega' },
            'create-key-0001',
          ),
          'idempotency_conflict',
          409,
        );
      });

      await test('rechaza nombres inválidos antes de escribir', async () => {
        await expectError(
          store.create(WORLD, ownerId, { kind: 'community', name: 'ab' }, 'create-key-0002'),
          'invalid_name',
          400,
        );
        await expectError(
          store.create(WORLD, ownerId, { kind: 'nope', name: 'Bodega' }, 'create-key-0003'),
          'invalid_kind',
          400,
        );
      });

      await test('busca nombres Unicode contando puntos de código, no unidades UTF-16', async () => {
        const unicodeName = 'AB' + '𐐀'.repeat(30);
        assert.equal(unicodeName.length, 62);
        assert.equal([...unicodeName].length, 32);
        const created = await store.create(
          WORLD,
          ownerId,
          { kind: 'community', name: unicodeName },
          'create-unicode-name-0001',
        );
        await expectError(store.list(WORLD, outsiderId, { query: 'A\0B' }), 'invalid_query', 400);
        const found = await store.list(WORLD, outsiderId, { query: unicodeName });
        assert.ok(found.items.some((item) => item.institutionId === created.institutionId));
        await expectError(
          store.list(WORLD, outsiderId, { query: 'x'.repeat(61) }),
          'invalid_query',
          400,
        );
      });

      await test('dos personajes pueden usar el mismo nombre con slug distinto', async () => {
        const other = await store.create(
          WORLD,
          memberId,
          { kind: 'community', name: 'Bodega Central' },
          'create-key-member-0001',
        );
        assert.notEqual(other.slug, 'bodega-central');
        assert.ok(other.slug.startsWith('bodega-central'));
      });

      await test('el límite de instituciones por personaje se aplica', async () => {
        for (let index = 1; index <= 10; index += 1) {
          await store.create(
            WORLD,
            limitOwnerId,
            { kind: 'community', name: `Club ${index}` },
            `limit-key-${index}`,
          );
        }
        await expectError(
          store.create(WORLD, limitOwnerId, { kind: 'community', name: 'Club 11' }, 'limit-key-11'),
          'membership_limit',
          409,
        );
      });
    });

    await group('invitaciones y membresías', async () => {
      await test('invita, lista y acepta una membresía', async () => {
        const invitation = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: memberId, roleKey: 'admin' },
          'invite-key-0001',
          NOW,
        );
        assert.equal(invitation.status, 'pending');
        assert.equal(invitation.roleKey, 'admin');
        assert.equal(invitation.roleDisplayName, 'Administrador/a');
        assert.equal(invitation.inviteeCharacterId, memberId);
        assert.equal(invitation.expiresAt, new Date(NOW + 7 * DAY).toISOString());

        const inbox = await store.listInvitations(WORLD, memberId, NOW);
        assert.equal(inbox.items.length, 1);
        assert.equal(inbox.items[0].invitationId, invitation.invitationId);

        const result = await store.respondInvitation(
          WORLD,
          memberId,
          invitation.invitationId,
          'accept',
          NOW,
          `respond-${invitation.invitationId}-accept`,
        );
        assert.equal(result.invitation.status, 'accepted');
        assert.equal(result.membership?.roleKey, 'admin');
        assert.equal(result.replayed, false);

        const view = await store.get(WORLD, memberId, communityId);
        assert.equal(view.memberCount, 2);
        assert.equal(view.myRole?.key, 'admin');
      });

      await test('aceptar dos veces es idempotente', async () => {
        const inbox = await store.listInvitations(WORLD, memberId, NOW);
        assert.equal(inbox.items.length, 0);
        const invitationId = (
          await pool.query(
            `SELECT invitation_id FROM player_institution_invitation
              WHERE world_id = $1 AND institution_id = $2 AND invitee_character_id = $3
              ORDER BY created_at DESC LIMIT 1`,
            [WORLD, communityId, memberId],
          )
        ).rows[0].invitation_id;
        const replay = await store.respondInvitation(
          WORLD,
          memberId,
          invitationId,
          'accept',
          NOW,
          `respond-${invitationId}-accept`,
        );
        assert.equal(replay.replayed, true);
        assert.equal(replay.membership?.roleKey, 'admin');
        const rows = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_membership
            WHERE world_id = $1 AND institution_id = $2 AND character_id = $3 AND status = 'active'`,
          [WORLD, communityId, memberId],
        );
        assert.equal(rows.rows[0].n, 1);
      });

      await test('reinvitar con el mismo rol conserva la invitación y renueva su plazo', async () => {
        const first = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: outsiderId, roleKey: 'member' },
          'invite-outsider-0001',
          NOW,
        );
        const second = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: outsiderId, roleKey: 'member' },
          'invite-outsider-0002',
          NOW + 1_000,
        );
        assert.equal(second.invitationId, first.invitationId);
        assert.equal(second.roleKey, 'member');
        assert.equal(Date.parse(second.expiresAt) - Date.parse(first.expiresAt), 1_000);
        const pending = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_invitation
            WHERE world_id = $1 AND institution_id = $2 AND invitee_character_id = $3
              AND status = 'pending'`,
          [WORLD, communityId, outsiderId],
        );
        assert.equal(pending.rows[0].n, 1);
      });

      await test('reemplazar una oferta une el final, el alta y su auditoría', async () => {
        const target = await register('inst_offer_time', WORLD);
        const invite = (roleKey) =>
          store.invite(
            WORLD,
            ownerId,
            communityId,
            { inviteeCharacterId: target, roleKey },
            crypto.randomUUID(),
            NOW,
          );
        const old = await invite('admin');
        await pool.query(
          "UPDATE player_institution_invitation SET created_at=clock_timestamp()+interval '30 seconds' WHERE invitation_id=$1",
          [old.invitationId],
        );
        const next = await invite('member');
        assert.deepEqual(
          (
            await pool.query(
              `SELECT o.responded_at>=o.created_at AS ordered, o.responded_at=n.created_at AND n.created_at=a.created_at AS same FROM player_institution_invitation o JOIN player_institution_invitation n ON n.invitation_id=$2 JOIN game_audit_log a ON a.world_id=n.world_id AND a.details->>'invitationId'=n.invitation_id::text AND a.action='player_institution.invite' WHERE o.invitation_id=$1`,
              [old.invitationId, next.invitationId],
            )
          ).rows,
          [{ ordered: true, same: true }],
        );
      });
      await test('rechazar una invitación y no poder aceptarla después', async () => {
        const inbox = await store.listInvitations(WORLD, outsiderId, NOW);
        const invitationId = inbox.items[0].invitationId;
        await pool.query(
          "UPDATE player_institution_invitation SET created_at=clock_timestamp()+interval '1 minute' WHERE invitation_id=$1",
          [invitationId],
        );
        const declined = await store.respondInvitation(
          WORLD,
          outsiderId,
          invitationId,
          'decline',
          NOW,
          `respond-${invitationId}-decline`,
        );
        assert.equal(declined.invitation.status, 'declined');
        assert.deepEqual(
          (
            await pool.query(
              `SELECT i.responded_at > i.created_at AS ordered,i.responded_at=a.created_at AS same FROM player_institution_invitation i JOIN game_audit_log a ON a.world_id=i.world_id AND a.action='player_institution.invitation.decline' AND a.details->>'invitationId'=i.invitation_id::text WHERE i.invitation_id=$1`,
              [invitationId],
            )
          ).rows,
          [{ ordered: true, same: true }],
        );
        const replay = await store.respondInvitation(
          WORLD,
          outsiderId,
          invitationId,
          'decline',
          NOW,
          `respond-${invitationId}-decline`,
        );
        assert.equal(replay.replayed, true);
        await expectError(
          store.respondInvitation(
            WORLD,
            outsiderId,
            invitationId,
            'accept',
            NOW,
            `respond-${invitationId}-accept`,
          ),
          'invitation_not_pending',
          409,
        );
      });

      await test('rechaza una oferta cuyo vencimiento ya precede a la emisión', async () => {
        const id = await register('inst_skew', WORLD);
        await expectError(
          store.invite(
            WORLD,
            ownerId,
            communityId,
            { inviteeCharacterId: id, roleKey: 'member' },
            crypto.randomUUID(),
            NOW - 8 * DAY,
          ),
          'invitation_clock_skew',
          503,
        );
        assert.equal((await store.listInvitations(WORLD, id, NOW)).items.length, 0);
      });
      await test('una oferta nueva y el archivo siguen al rechazo aunque retroceda el reloj', async () => {
        const actor = await register('inst_reissue_owner', WORLD);
        const group = await store.create(
          WORLD,
          actor,
          { kind: 'community', name: 'Grupo de cronología' },
          crypto.randomUUID(),
          NOW,
        );
        const id = group.institutionId;
        let prior;
        for (let n = 0; n < 2; n++) {
          const next = await store.invite(
            WORLD,
            actor,
            id,
            { inviteeCharacterId: outsiderId, roleKey: 'member' },
            crypto.randomUUID(),
            NOW,
          );
          if (prior)
            assert.deepEqual(
              (
                await pool.query(
                  'SELECT a.created_at>b.responded_at AS ordered FROM player_institution_invitation a, player_institution_invitation b WHERE a.invitation_id=$1 AND b.invitation_id=$2',
                  [next.invitationId, prior],
                )
              ).rows,
              [{ ordered: true }],
            );
          else
            await pool.query(
              "UPDATE player_institution_invitation SET created_at=clock_timestamp()+interval '1 hour' WHERE invitation_id=$1",
              [next.invitationId],
            );
          await store.respondInvitation(
            WORLD,
            outsiderId,
            next.invitationId,
            'decline',
            NOW,
            crypto.randomUUID(),
          );
          prior = next.invitationId;
        }
        await store.archive(WORLD, actor, id, crypto.randomUUID(), NOW);
        assert.deepEqual(
          (
            await pool.query(
              'SELECT i.updated_at>o.responded_at AS ordered FROM player_institution i JOIN player_institution_invitation o USING (world_id,institution_id) WHERE o.invitation_id=$1',
              [prior],
            )
          ).rows,
          [{ ordered: true }],
        );
      });

      await test('los recibos conservan al actor hasta su retirada autorizada', async () => {
        const id = await register('inst_receipt_retire', WORLD);
        const args = [WORLD, id];
        const offer = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: id, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        await store.respondInvitation(
          WORLD,
          id,
          offer.invitationId,
          'decline',
          NOW,
          crypto.randomUUID(),
        );
        const db = await pool.connect();
        let transactionOpen = false;
        let discard = false;
        try {
          await assert.rejects(
            db.query('DELETE FROM character WHERE world_id=$1 AND character_id=$2', args),
            { code: '23503' },
          );
          await db.query('BEGIN');
          transactionOpen = true;
          assert.equal(
            (
              await db.query(
                'DELETE FROM player_institution_receipt WHERE world_id=$1 AND actor_id=$2',
                args,
              )
            ).rowCount,
            1,
          );
          assert.equal(
            (await db.query('DELETE FROM character WHERE world_id=$1 AND character_id=$2', args))
              .rowCount,
            1,
          );
          transactionOpen = false;
          try {
            await db.query({ text: 'ROLLBACK', query_timeout: 3000 });
          } catch (error) {
            discard = true;
            throw error;
          }
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM player_institution_receipt WHERE world_id=$1 AND actor_id=$2',
                args,
              )
            ).rowCount,
            1,
          );
        } finally {
          try {
            if (transactionOpen) await db.query({ text: 'ROLLBACK', query_timeout: 3000 });
          } catch {
            // Cleanup runs after the failing assertion: preserve its diagnostic.
            discard = true;
          } finally {
            db.release(discard);
          }
        }
      });
      for (const op of ['responder', 'renovar'])
        await test('la oferta vence durante la espera por el bloqueo: ' + op, async () => {
          const clockOwner = await register('race_' + op, WORLD);
          const raceId = (
            await store.create(
              WORLD,
              clockOwner,
              { kind: 'community', name: 'Reloj ' + op },
              crypto.randomUUID(),
            )
          ).institutionId;
          const offer = await store.invite(
            WORLD,
            clockOwner,
            raceId,
            { inviteeCharacterId: outsiderId, roleKey: 'member' },
            crypto.randomUUID(),
            NOW,
          );
          let clock = NOW;
          const worker = raceWorker(pool);
          const lock = await pool.connect();
          let outcome,
            primary,
            open = false;
          try {
            await lock.query('BEGIN');
            open = true;
            await lock.query(
              'SELECT 1 FROM player_institution WHERE institution_id=$1 FOR UPDATE',
              [raceId],
            );
            const pid = (await lock.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
            outcome =
              op === 'renovar'
                ? worker.store
                    .invite(
                      WORLD,
                      clockOwner,
                      raceId,
                      { inviteeCharacterId: outsiderId, roleKey: 'member' },
                      crypto.randomUUID(),
                      () => clock,
                    )
                    .then((renewed) => assert.notEqual(renewed.invitationId, offer.invitationId))
                : expectError(
                    worker.store.respondInvitation(
                      WORLD,
                      outsiderId,
                      offer.invitationId,
                      'accept',
                      () => clock,
                      crypto.randomUUID(),
                    ),
                    'invitation_expired',
                    410,
                  );
            void outcome.catch(() => undefined);
            await waitForBlockedSession(lock, pid);
          } catch (e) {
            primary = e;
            throw e;
          } finally {
            clock = Date.parse(offer.expiresAt) + 1;
            await finishLock(lock, open, outcome, primary, undefined, worker);
          }
          await outcome;
          assert.deepEqual(
            (
              await pool.query(
                'SELECT status,responded_at>=expires_at AS ordered FROM player_institution_invitation WHERE invitation_id=$1',
                [offer.invitationId],
              )
            ).rows,
            [{ status: 'expired', ordered: true }],
          );
        });

      for (const action of ['accept', 'decline'])
        await test('expiración atómica y replay: ' + action, async () => {
          const clockOwner = await register('expiry_' + action, WORLD);
          const expiryId = (
            await store.create(
              WORLD,
              clockOwner,
              { kind: 'community', name: 'Expiración ' + action },
              crypto.randomUUID(),
            )
          ).institutionId;
          const invite = (at = NOW) =>
            store.invite(
              WORLD,
              clockOwner,
              expiryId,
              { inviteeCharacterId: outsiderId, roleKey: 'member' },
              crypto.randomUUID(),
              at,
            );
          const id = (await invite()).invitationId;
          const key = crypto.randomUUID();
          const respond = (target = id) =>
            store.respondInvitation(WORLD, outsiderId, target, action, NOW + 365 * 86400000, key);
          const audit = () =>
            pool.query(
              "SELECT 1 FROM game_audit_log WHERE action='player_institution.invitation.expire' AND details->>'invitationId'=$1",
              [id],
            );
          const status = async () =>
            (
              await pool.query(
                'SELECT status FROM player_institution_invitation WHERE invitation_id=$1',
                [id],
              )
            ).rows[0].status;
          await pool.query(
            'ALTER TABLE player_institution_receipt ADD CONSTRAINT lab_expiry_fault CHECK (result IS DISTINCT FROM \'{"error":"invitation_expired"}\'::jsonb) NOT VALID',
          );
          let primary;
          try {
            await assert.rejects(respond(), { code: '23514' });
            assert.equal(await status(), 'pending');
            assert.equal((await audit()).rowCount, 0);
            assert.equal(
              (
                await pool.query(
                  'SELECT 1 FROM player_institution_receipt WHERE idempotency_key=$1',
                  [key],
                )
              ).rowCount,
              0,
            );
          } catch (e) {
            primary = e;
          }
          try {
            await pool.query(
              'ALTER TABLE player_institution_receipt DROP CONSTRAINT lab_expiry_fault',
            );
          } catch (e) {
            throw invalidFixture(primary, e);
          }
          if (primary) throw primary;
          for (let n = 0; n < 2; n++) await expectError(respond(), 'invitation_expired', 410);
          assert.equal(await status(), 'expired');
          await expectError(
            store.respondInvitation(WORLD, outsiderId, id, action, NOW, crypto.randomUUID()),
            'invitation_expired',
            410,
          );
          assert.equal((await audit()).rowCount, 1);
          assert.deepEqual(
            (
              await pool.query(
                'SELECT responded_at>=expires_at AS ordered FROM player_institution_invitation WHERE invitation_id=$1',
                [id],
              )
            ).rows,
            [{ ordered: true }],
          );
          assert.equal(
            (
              await pool.query(
                "SELECT 1 FROM player_institution_membership WHERE institution_id=$1 AND character_id=$2 AND status='active'",
                [expiryId, outsiderId],
              )
            ).rowCount,
            0,
          );
          assert.equal(
            (await pool.query('SELECT 1 FROM player_institution_receipt WHERE result IS NULL'))
              .rowCount,
            0,
          );
          const next = (await invite(NOW + 366 * DAY)).invitationId;
          await expectError(respond(next), 'idempotency_conflict', 409);
          await pool.query(
            "UPDATE player_institution_invitation SET status='revoked' WHERE invitation_id=$1",
            [next],
          );
          await pool.query(
            'UPDATE player_institution_receipt SET result=NULL WHERE idempotency_key=$1',
            [key],
          );
          try {
            await assert.rejects(respond(), /inconsistent institution receipt/);
          } finally {
            await pool.query('DELETE FROM player_institution_receipt WHERE idempotency_key=$1', [
              key,
            ]);
          }
        });

      await test('un rollback incierto después de crear descarta el cliente y no deja recibos ni membresías', async () => {
        const key = crypto.randomUUID();
        let discarded = false,
          id;
        const guarded = new PlayerInstitutionStore({
          pool: {
            connect: async () => {
              const writer = await pool.connect();
              return {
                query: async (...args) => {
                  if (args[0] === 'ROLLBACK') throw Error('rollback perdido');
                  const result = await writer.query(...args);
                  if (String(args[0]).includes('INSERT INTO player_institution_membership')) {
                    id = args[1][1];
                    throw Error('respuesta perdida');
                  }
                  return result;
                },
                release: (flag) => {
                  discarded = flag;
                  writer.release(flag);
                },
              };
            },
          },
        });
        await assert.rejects(
          guarded.create(WORLD, ownerId, { kind: 'community', name: 'Prueba transaccional' }, key),
          /respuesta perdida/,
        );
        assert.ok(discarded);
        assert.ok(id);
        assert.deepEqual(
          (
            await pool.query(
              `SELECT EXISTS(SELECT FROM player_institution_receipt WHERE idempotency_key=$1) AS receipt,
        EXISTS(SELECT FROM player_institution WHERE institution_id=$2) AS institution, EXISTS(SELECT FROM player_institution_membership WHERE institution_id=$2) AS membership`,
              [key, id],
            )
          ).rows,
          [{ receipt: false, institution: false, membership: false }],
        );
      });

      await test('la baja no puede eliminar al invitado entre su validación y la escritura', async () => {
        const id = await register('pending_offboard', WORLD);
        let checked = false;
        const guarded = new PlayerInstitutionStore({
          pool: {
            connect: async () => {
              const writer = await pool.connect();
              return {
                query: async (...args) => {
                  const result = await writer.query(...args);
                  if (!checked && String(args[0]).includes('SELECT 1 FROM character WHERE')) {
                    const admin = await pool.connect();
                    let rollbackError;
                    try {
                      await admin.query('BEGIN');
                      await admin.query("SET LOCAL lock_timeout='150ms'");
                      await assert.rejects(
                        admin.query('DELETE FROM character WHERE world_id=$1 AND character_id=$2', [
                          WORLD,
                          id,
                        ]),
                        (e) => e.code === '55P03',
                      );
                      checked = true;
                    } finally {
                      let discard = false;
                      try {
                        await admin.query('ROLLBACK');
                      } catch (error) {
                        discard = true;
                        rollbackError = error;
                      } finally {
                        admin.release(discard);
                      }
                    }
                    if (rollbackError) throw rollbackError;
                  }
                  return result;
                },
                release: (discard) => writer.release(discard),
              };
            },
          },
        });
        const result = await guarded.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: id, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        assert.ok(checked);
        assert.equal(result.inviteeCharacterId, id);
      });

      await test('no se invita a un personaje de otro mundo ni a uno mismo', async () => {
        await expectError(
          store.invite(
            WORLD,
            ownerId,
            communityId,
            { inviteeCharacterId: foreignId, roleKey: 'member' },
            'invite-foreign-0001',
            NOW,
          ),
          'character_not_found',
          404,
        );
        await expectError(
          store.invite(
            WORLD,
            ownerId,
            communityId,
            { inviteeCharacterId: ownerId.toUpperCase(), roleKey: 'member' },
            'invite-self-0001',
            NOW,
          ),
          'cannot_invite_self',
          409,
        );
      });
    });

    await group('rangos y permisos', async () => {
      await test('un administrador invita miembros, pero no iguales ni superiores', async () => {
        const accepted = await store.invite(
          WORLD,
          memberId,
          communityId,
          { inviteeCharacterId: outsiderId, roleKey: 'member' },
          'invite-admin-0001',
          NOW,
        );
        assert.equal(accepted.status, 'pending');
        await expectError(
          store.invite(
            WORLD,
            memberId,
            communityId,
            { inviteeCharacterId: outsiderId, roleKey: 'admin' },
            'invite-admin-0002',
            NOW,
          ),
          'forbidden',
          403,
        );
      });

      await test('nadie cambia el rol del fundador', async () => {
        await expectError(
          store.changeRole(WORLD, memberId, communityId, ownerId, 'member', crypto.randomUUID()),
          'owner_immutable',
          409,
        );
      });

      await test('un administrador no remueve al fundador', async () => {
        await expectError(
          store.removeMember(WORLD, memberId, communityId, ownerId, crypto.randomUUID()),
          'owner_immutable',
          409,
        );
      });

      await test('un no miembro no puede invitar ni ver el padrón', async () => {
        await expectError(
          store.invite(
            WORLD,
            outsiderId,
            communityId,
            { inviteeCharacterId: memberId, roleKey: 'member' },
            'invite-outsider-0003',
            NOW,
          ),
          'not_member',
          403,
        );
        await expectError(store.listMembers(WORLD, outsiderId, communityId), 'not_member', 403);
      });

      await test('una degradación mientras el padrón espera devuelve el rol y versión nuevos', async () => {
        const worker = raceWorker(pool);
        const writer = await pool.connect();
        let reader,
          primary,
          attempted = false,
          committed = false,
          open = false;
        try {
          await writer.query('BEGIN');
          open = true;
          const changed = await writer.query(
            "UPDATE player_institution_membership SET role_key='member',version=version+1 WHERE institution_id=$1 AND character_id=$2 RETURNING version",
            [communityId, memberId],
          );
          reader = Promise.allSettled([worker.store.listMembers(WORLD, memberId, communityId)]);
          // Observe the actual lock wait; do not use a sleep to order the transactions.
          const pid = (await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
          await waitForBlockedSession(writer, pid);
          attempted = true;
          await writer.query({ text: 'COMMIT', query_timeout: 3000 });
          open = false;
          committed = true;
          const [r] = await withDeadline(reader, 5000, 'padrón bloqueado tras COMMIT');
          assert.equal(r.status, 'fulfilled');
          const member = r.value.items.find((m) => m.characterId === memberId);
          assert.equal(member.roleKey, 'member');
          assert.equal(member.version, Number(changed.rows[0].version));
        } catch (e) {
          primary = e;
          throw e;
        } finally {
          await finishLock(
            writer,
            open,
            reader,
            primary,
            attempted
              ? async () => {
                  const result = await pool.query({
                    text: "UPDATE player_institution_membership SET role_key='admin',version=version+1 WHERE world_id=$1 AND institution_id=$2 AND character_id=$3 RETURNING status",
                    values: [WORLD, communityId, memberId],
                    query_timeout: 3000,
                  });
                  assert.deepEqual(result.rows, [{ status: 'active' }]);
                }
              : undefined,
            worker,
            attempted && !committed,
          );
        }
      });
      await test('la revocación concurrente no entrega el padrón privado', async () => {
        const worker = raceWorker(pool);
        const writer = await pool.connect();
        let reader,
          primary,
          attempted = false,
          committed = false,
          open = false;
        try {
          await writer.query('BEGIN');
          open = true;
          await writer.query(
            "UPDATE player_institution_membership SET status='removed' WHERE institution_id=$1 AND character_id=$2",
            [communityId, memberId],
          );
          reader = Promise.allSettled([
            expectError(worker.store.listMembers(WORLD, memberId, communityId), 'not_member', 403),
          ]);
          // Observe the actual lock wait; do not use a sleep to order the transactions.
          const pid = (await writer.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
          await waitForBlockedSession(writer, pid);
          attempted = true;
          await writer.query({ text: 'COMMIT', query_timeout: 3000 });
          open = false;
          committed = true;
          assert.equal(
            (await withDeadline(reader, 5000, 'lector bloqueado después de COMMIT'))[0].status,
            'fulfilled',
          );
        } catch (e) {
          primary = e;
          throw e;
        } finally {
          await finishLock(
            writer,
            open,
            reader,
            primary,
            attempted
              ? async () => {
                  const result = await pool.query({
                    text: "UPDATE player_institution_membership SET status='active' WHERE world_id=$1 AND institution_id=$2 AND character_id=$3 RETURNING status",
                    values: [WORLD, communityId, memberId],
                    query_timeout: 3000,
                  });
                  assert.deepEqual(result.rows, [{ status: 'active' }]);
                }
              : undefined,
            worker,
            attempted && !committed,
          );
        }
      });
      await test('SQL directo no reasigna el historial al remover', async () => {
        const destination = await store.create(
          WORLD,
          ownerId,
          { kind: 'community', name: 'Destino de identidad' },
          crypto.randomUUID(),
        );
        for (const [column, value] of [
          ['world_id', OTHER_WORLD],
          ['institution_id', destination.institutionId],
          ['character_id', outsiderId],
        ]) {
          await assert.rejects(
            pool.query(
              `UPDATE player_institution_membership SET status='removed', ${column}=$3 WHERE institution_id=$1 AND character_id=$2`,
              [communityId, memberId, value],
            ),
            (e) => e.code === '23514' && e.message.includes('immutable membership identity'),
          );
        }
      });
      await test('la renovación conserva el emisor original y muestra quién confirmó los términos', async () => {
        const recipient = await register('renewal_target', WORLD);
        const original = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: recipient, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        const renewed = await store.invite(
          WORLD,
          memberId,
          communityId,
          { inviteeCharacterId: recipient, roleKey: 'member' },
          crypto.randomUUID(),
          NOW + 1,
        );
        const earlier = await store.invite(
          WORLD,
          memberId,
          communityId,
          { inviteeCharacterId: recipient, roleKey: 'member' },
          crypto.randomUUID(),
          NOW - DAY,
        );
        assert.equal(earlier.expiresAt, renewed.expiresAt);
        assert.equal(renewed.invitationId, original.invitationId);
        assert.equal(renewed.invitedByCharacterId, memberId);
        const record = (
          await pool.query(
            'SELECT invited_by_character_id,renewed_by FROM player_institution_invitation WHERE invitation_id=$1',
            [renewed.invitationId],
          )
        ).rows[0];
        assert.deepEqual(record, { invited_by_character_id: ownerId, renewed_by: memberId });
      });
      await test('un administrador no reemplaza una oferta de rango igual', async () => {
        const offer = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: outsiderId, roleKey: 'admin' },
          crypto.randomUUID(),
          NOW,
        );
        await expectError(
          store.invite(
            WORLD,
            memberId,
            communityId,
            { inviteeCharacterId: outsiderId, roleKey: 'member' },
            crypto.randomUUID(),
            NOW,
          ),
          'forbidden',
          403,
        );
        assert.equal(
          (
            await pool.query(
              'SELECT status FROM player_institution_invitation WHERE invitation_id=$1',
              [offer.invitationId],
            )
          ).rows[0].status,
          'pending',
        );
      });
      await test('el fundador cambia el rol y el degradado pierde permisos', async () => {
        const floor = (
          await pool.query(
            "UPDATE player_institution SET updated_at=clock_timestamp()+interval '30 minutes' WHERE world_id=$1 AND institution_id=$2 RETURNING updated_at::text AS at",
            [WORLD, communityId],
          )
        ).rows[0].at;
        const recipient = await register('inst_before_demotion', WORLD);
        const lastOffer = await store.invite(
          WORLD,
          memberId,
          communityId,
          { inviteeCharacterId: recipient, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        const changed = await store.changeRole(
          WORLD,
          ownerId,
          communityId,
          memberId,
          'member',
          crypto.randomUUID(),
        );
        assert.deepEqual(
          (
            await pool.query(
              'SELECT updated_at>$4::timestamptz AS ordered FROM player_institution_membership WHERE world_id=$1 AND institution_id=$2 AND character_id=$3',
              [WORLD, communityId, memberId, floor],
            )
          ).rows,
          [{ ordered: true }],
        );
        assert.deepEqual(
          (
            await pool.query(
              `SELECT m.updated_at>i.created_at AS ordered FROM player_institution_membership m JOIN player_institution_invitation i ON i.world_id=m.world_id AND i.institution_id=m.institution_id AND i.invited_by_character_id=m.character_id WHERE i.invitation_id=$1`,
              [lastOffer.invitationId],
            )
          ).rows,
          [{ ordered: true }],
        );
        assert.equal(changed.roleKey, 'member');
        assert.equal(
          (
            await pool.query(
              `SELECT EXISTS (SELECT FROM player_institution_membership m JOIN game_audit_log a ON a.created_at=m.updated_at AND a.subject=m.institution_id::text AND a.world_id=m.world_id WHERE m.character_id=$1 AND a.action='player_institution.member.role' AND a.details->>'targetId'=$1::text) AS same`,
              [memberId],
            )
          ).rows[0].same,
          true,
        );
        await expectError(
          store.invite(
            WORLD,
            memberId,
            communityId,
            { inviteeCharacterId: outsiderId, roleKey: 'member' },
            'invite-degraded-0001',
            NOW,
          ),
          'forbidden',
          403,
        );
        const previous = (
          await pool.query(
            'SELECT updated_at::text AS at FROM player_institution_membership WHERE world_id=$1 AND institution_id=$2 AND character_id=$3',
            [WORLD, communityId, memberId],
          )
        ).rows[0].at;
        await store.changeRole(WORLD, ownerId, communityId, memberId, 'admin', crypto.randomUUID());
        assert.deepEqual(
          (
            await pool.query(
              'SELECT updated_at>$4::timestamptz AS newer FROM player_institution_membership WHERE world_id=$1 AND institution_id=$2 AND character_id=$3',
              [WORLD, communityId, memberId, previous],
            )
          ).rows,
          [{ newer: true }],
        );
      });

      await test('remover a un miembro le quita el acceso y permite reintegrarlo', async () => {
        const stale = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: memberId, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        await pool.query(
          "UPDATE player_institution_invitation SET created_at=clock_timestamp()+interval '2 minutes' WHERE invitation_id=$1",
          [stale.invitationId],
        );
        const removed = await store.removeMember(
          WORLD,
          ownerId,
          communityId,
          memberId,
          crypto.randomUUID(),
          NOW,
        );
        assert.deepEqual(
          (
            await pool.query(
              `SELECT i.responded_at>i.created_at AS ordered, i.responded_at=m.updated_at AND m.updated_at=a.created_at AS same FROM player_institution_invitation i JOIN player_institution_membership m ON (m.world_id,m.institution_id,m.character_id)=(i.world_id,i.institution_id,i.invitee_character_id) JOIN game_audit_log a ON a.world_id=i.world_id AND a.action='player_institution.member.remove' AND a.details->'revokedInvitations' ? i.invitation_id::text WHERE i.invitation_id=$1`,
              [stale.invitationId],
            )
          ).rows,
          [{ ordered: true, same: true }],
        );
        assert.equal(removed.removed, true);
        await expectError(store.listMembers(WORLD, memberId, communityId), 'not_member', 403);
        await expectError(
          store.leave(WORLD, memberId, communityId, crypto.randomUUID()),
          'not_member',
          403,
        );

        await expectError(
          store.respondInvitation(
            WORLD,
            memberId,
            stale.invitationId,
            'accept',
            NOW,
            crypto.randomUUID(),
          ),
          'invitation_not_pending',
          409,
        );
        await expectError(store.listMembers(WORLD, memberId, communityId), 'not_member', 403);

        const reinvite = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: memberId, roleKey: 'member' },
          'reinvite-member-0001',
          NOW,
        );
        const accepted = await store.respondInvitation(
          WORLD,
          memberId,
          reinvite.invitationId,
          'accept',
          NOW,
          `respond-${reinvite.invitationId}-accept`,
        );
        assert.deepEqual(
          (
            await pool.query(
              `SELECT m.joined_at>=old.responded_at AND m.joined_at>i.created_at AS ordered, m.joined_at=m.updated_at AND m.joined_at=i.responded_at AND i.responded_at=a.created_at AS same FROM player_institution_invitation i JOIN player_institution_invitation old ON old.invitation_id=$2 JOIN player_institution_membership m ON (m.world_id,m.institution_id,m.character_id)=(i.world_id,i.institution_id,i.invitee_character_id) JOIN game_audit_log a ON a.world_id=i.world_id AND a.action='player_institution.invitation.accept' AND a.details->>'invitationId'=i.invitation_id::text WHERE i.invitation_id=$1`,
              [reinvite.invitationId, stale.invitationId],
            )
          ).rows,
          [{ ordered: true, same: true }],
        );
        assert.equal(accepted.membership?.status, 'active');
      });
    });

    await group('salida y archivo', async () => {
      await test('el fundador no puede salir; un miembro sí', async () => {
        await expectError(
          store.leave(WORLD, ownerId, communityId, crypto.randomUUID()),
          'owner_cannot_leave',
          409,
        );
        await expectError(
          store.leave(WORLD, ownerId.toUpperCase(), communityId, crypto.randomUUID()),
          'owner_cannot_leave',
          409,
        );
        // The wall clock may have moved back since the previous role edit.
        const prev = (
          await pool.query(
            "UPDATE player_institution_membership SET updated_at=clock_timestamp()+interval '2 minutes' WHERE world_id=$1 AND institution_id=$2 AND character_id=$3 RETURNING updated_at::text AS at",
            [WORLD, communityId, memberId],
          )
        ).rows[0].at;
        const parentAt = (
          await pool.query(
            "UPDATE player_institution SET updated_at=clock_timestamp()+interval '60 minutes' WHERE world_id=$1 AND institution_id=$2 RETURNING updated_at::text AS at",
            [WORLD, communityId],
          )
        ).rows[0].at;
        const left = await store.leave(WORLD, memberId, communityId, crypto.randomUUID());
        const times = await pool.query(
          `SELECT m.updated_at > $4::timestamptz AND m.updated_at > $5::timestamptz AS monotonic,m.updated_at=a.created_at AS same
           FROM player_institution_membership m JOIN game_audit_log a ON a.world_id=m.world_id
           AND a.subject=m.institution_id::text AND a.actor_id=m.character_id::text AND a.action='player_institution.leave'
           WHERE m.world_id=$1 AND m.institution_id=$2 AND m.character_id=$3`,
          [WORLD, communityId, memberId, prev, parentAt],
        );
        assert.deepEqual(times.rows, [{ monotonic: true, same: true }]);
        assert.equal(left.left, true);
        await expectError(
          store.leave(WORLD, memberId, communityId, crypto.randomUUID()),
          'not_member',
          403,
        );
      });

      await test('archivar revoca membresías e invitaciones y es idempotente', async () => {
        const baseline = (await pool.query('SELECT clock_timestamp() AS sampled')).rows[0].sampled;
        const sample = baseline.getTime();
        const hospital = await store.create(
          WORLD,
          ownerId,
          { kind: 'hospital', name: 'Hospital del Vedado' },
          'create-hospital-0001',
        );
        hospitalId = hospital.institutionId;
        const invitation = await store.invite(
          WORLD,
          ownerId,
          hospitalId,
          { inviteeCharacterId: outsiderId, roleKey: 'nurse' },
          'invite-nurse-0001',
          sample,
        );
        await pool.query(
          "UPDATE player_institution_membership SET updated_at=$3::timestamptz+interval '3 minutes' WHERE world_id=$1 AND institution_id=$2",
          [WORLD, hospitalId, baseline],
        );
        const latestChild = (
          await pool.query(
            "UPDATE player_institution_invitation SET created_at=$2::timestamptz+interval '5 minutes' WHERE invitation_id=$1 RETURNING created_at::text AS at",
            [invitation.invitationId, baseline],
          )
        ).rows[0].at;
        const expired = await store.invite(
          WORLD,
          ownerId,
          hospitalId,
          { inviteeCharacterId: memberId, roleKey: 'nurse' },
          crypto.randomUUID(),
          sample,
        );
        // A historical row is allowed to predate this writer; the live issuance path rejects skew.
        expired.expiresAt = (
          await pool.query(
            "UPDATE player_institution_invitation SET created_at=$2::timestamptz-interval '9 days',expires_at=$2::timestamptz-interval '2 days' WHERE invitation_id=$1 RETURNING expires_at",
            [expired.invitationId, baseline],
          )
        ).rows[0].expires_at.toISOString();
        await store.invite(
          WORLD,
          ownerId,
          hospitalId,
          { inviteeCharacterId: outsiderId, roleKey: 'nurse' },
          crypto.randomUUID(),
          sample,
        );
        assert.ok(
          (
            await pool.query(
              "SELECT min(a.created_at) > i.created_at AS ordered FROM game_audit_log a JOIN player_institution_invitation i ON i.invitation_id=$1 WHERE a.subject=$2 AND a.action='player_institution.invite.update' GROUP BY i.created_at",
              [invitation.invitationId, hospitalId],
            )
          ).rows[0].ordered,
        );
        await pool.query(
          "UPDATE game_audit_log SET created_at=$2::timestamptz+interval '20 minutes' WHERE subject=$1 AND action='player_institution.invite.update'",
          [hospitalId, baseline],
        );
        await store.invite(
          WORLD,
          ownerId,
          hospitalId.toUpperCase(),
          { inviteeCharacterId: outsiderId, roleKey: 'nurse' },
          crypto.randomUUID(),
          sample,
        );
        const renewal = await pool.query(
          "SELECT max(created_at)-min(created_at) AS gap, max(created_at)::text AS at FROM game_audit_log WHERE subject=$1 AND action='player_institution.invite.update'",
          [hospitalId],
        );
        assert.equal(renewal.rows[0].gap.milliseconds, 0.001);
        assert.ok(
          (
            await pool.query(
              "SELECT min(a.created_at) > i.created_at AS ordered FROM game_audit_log a JOIN player_institution_invitation i ON i.invitation_id=$1 WHERE a.subject=$2 AND a.action='player_institution.invite.update' GROUP BY i.created_at",
              [invitation.invitationId, hospitalId],
            )
          ).rows[0].ordered,
        );
        const parent = await pool.query(
          'SELECT updated_at=$2::timestamptz AS keyed FROM player_institution WHERE institution_id=$1',
          [hospitalId, renewal.rows[0].at],
        );
        assert.deepEqual(parent.rows, [{ keyed: true }]);
        await store.update(
          WORLD,
          ownerId,
          hospitalId,
          { description: 'Después de renovación' },
          crypto.randomUUID(),
        );
        assert.equal(
          (
            await pool.query(
              'SELECT updated_at > $2::timestamptz AS ordered FROM player_institution WHERE institution_id=$1',
              [hospitalId, renewal.rows[0].at],
            )
          ).rows[0].ordered,
          true,
        );
        // This offer lies between the application sample and the durable future renewal.
        await pool.query(
          "UPDATE player_institution_invitation SET expires_at=$2::timestamptz - interval '1 second' WHERE invitation_id=$1",
          [invitation.invitationId, renewal.rows[0].at],
        );
        const between = await pool.query(
          'SELECT expires_at>$2 AND expires_at<$3 AS valid FROM player_institution_invitation WHERE invitation_id=$1',
          [invitation.invitationId, baseline, renewal.rows[0].at],
        );
        assert.deepEqual(between.rows, [{ valid: true }]);
        assert.ok(Date.parse(expired.expiresAt) <= sample);
        await pool.query(
          "UPDATE player_institution_invitation SET created_at=clock_timestamp()+interval '2 hours' WHERE invitation_id=$1",
          [expired.invitationId],
        );
        const futureMember = await pool.query(
          "UPDATE player_institution_membership SET updated_at=clock_timestamp()+interval '4 hours' WHERE institution_id=$1 AND status='active' RETURNING updated_at::text AS at",
          [hospitalId],
        );
        assert.ok(futureMember.rowCount > 0);
        const archived = await store.archive(
          WORLD,
          ownerId,
          hospitalId,
          'lab-retry-0001',
          () => sample,
        );
        assert.ok(
          (
            await pool.query(
              "SELECT status='revoked' AND responded_at>$2::timestamptz AS ordered FROM player_institution_invitation WHERE invitation_id=$1",
              [invitation.invitationId, renewal.rows[0].at],
            )
          ).rows[0].ordered,
        );
        for (let i = 0; i < 2; i++)
          await expectError(
            store.respondInvitation(
              WORLD,
              memberId,
              expired.invitationId,
              'accept',
              sample,
              'archive-expired-replay',
            ),
            'invitation_expired',
            410,
          );
        assert.deepEqual(
          (
            await pool.query(
              'SELECT updated_at>$2::timestamptz AS ordered FROM player_institution WHERE institution_id=$1',
              [hospitalId, futureMember.rows[0].at],
            )
          ).rows,
          [{ ordered: true }],
        );
        assert.equal(archived.status, 'archived');
        const again = await store.archive(
          WORLD,
          ownerId.toUpperCase(),
          hospitalId,
          'lab-retry-0001',
        );
        assert.equal(again.status, 'archived');
        await expectError(
          store.archive(WORLD, ownerId.toUpperCase(), hospitalId, 'fresh-archive-0001'),
          'institution_archived',
          409,
        );
        assert.deepEqual(
          (
            await pool.query(
              'SELECT responded_at>=expires_at AND responded_at>created_at AS ordered FROM player_institution_invitation WHERE invitation_id=$1',
              [expired.invitationId],
            )
          ).rows,
          [{ ordered: true }],
        );
        assert.equal(
          (
            await pool.query(
              'SELECT responded_at>=created_at AND responded_at>=$2::timestamptz AS ordered FROM player_institution_invitation WHERE invitation_id=$1',
              [invitation.invitationId, latestChild],
            )
          ).rows[0].ordered,
          true,
        );
        const transition = await pool.query(
          "SELECT i.updated_at = a.created_at AS same FROM player_institution i JOIN game_audit_log a ON a.world_id=i.world_id AND a.subject=i.institution_id::text WHERE i.world_id=$1 AND i.institution_id=$2 AND a.action='player_institution.archive'",
          [WORLD, hospitalId],
        );
        assert.deepEqual(transition.rows, [{ same: true }]);

        const memberships = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_membership
            WHERE world_id = $1 AND institution_id = $2 AND status = 'active'`,
          [WORLD, hospitalId],
        );
        assert.equal(memberships.rows[0].n, 0);
        const invitationRow = await pool.query(
          `SELECT status FROM player_institution_invitation WHERE world_id = $1 AND invitation_id = $2`,
          [WORLD, invitation.invitationId],
        );
        assert.equal(invitationRow.rows[0].status, 'revoked');
        await expectError(
          store.invite(
            WORLD,
            ownerId,
            hospitalId,
            { inviteeCharacterId: outsiderId, roleKey: 'nurse' },
            'invite-archived-0001',
            sample,
          ),
          'institution_archived',
          409,
        );
      });
    });

    await group('aislamiento entre mundos y personas', async () => {
      await test('otro mundo no ve ni modifica la institución', async () => {
        await expectError(
          store.get(OTHER_WORLD, foreignId, communityId),
          'institution_not_found',
          404,
        );
        await expectError(
          store.update(
            OTHER_WORLD,
            foreignId,
            communityId,
            { name: 'Robada' },
            crypto.randomUUID(),
          ),
          'institution_not_found',
          404,
        );
        const list = await store.list(OTHER_WORLD, foreignId);
        assert.equal(list.items.length, 0);
        const mine = await store.listMine(OTHER_WORLD, foreignId);
        assert.equal(mine.items.length, 0);
      });

      await test('otra persona no edita ni remueve miembros', async () => {
        await expectError(
          store.update(WORLD, outsiderId, communityId, { name: 'Otra' }, crypto.randomUUID()),
          'not_member',
          403,
        );
        await expectError(
          store.removeMember(WORLD, outsiderId, communityId, ownerId, crypto.randomUUID()),
          'not_member',
          403,
        );
      });
    });

    await group('concurrencia', async () => {
      await test('dos aceptaciones simultáneas dejan una sola membresía', async () => {
        const invitation = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: outsiderId, roleKey: 'member' },
          'concurrent-accept-0001',
          NOW,
        );
        const results = await Promise.allSettled([
          store.respondInvitation(
            WORLD,
            outsiderId,
            invitation.invitationId,
            'accept',
            NOW,
            `respond-${invitation.invitationId}-accept`,
          ),
          store.respondInvitation(
            WORLD,
            outsiderId,
            invitation.invitationId,
            'accept',
            NOW,
            `respond-${invitation.invitationId}-accept`,
          ),
        ]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 2);
        assert.deepEqual(results.map((r) => r.value.replayed).sort(), [false, true]);
        assert.equal(
          (
            await pool.query(
              "SELECT 1 FROM game_audit_log WHERE world_id=$1 AND subject=$2 AND actor_id=$3 AND action='player_institution.invitation.accept' AND details->>'invitationId'=$4",
              [WORLD, communityId, outsiderId, invitation.invitationId],
            )
          ).rowCount,
          1,
        );
        const rows = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_membership
            WHERE world_id = $1 AND institution_id = $2 AND character_id = $3 AND status = 'active'`,
          [WORLD, communityId, outsiderId],
        );
        assert.equal(rows.rows[0].n, 1);
      });

      await test('dos invitaciones simultáneas dejan una sola pendiente', async () => {
        await pool.query(
          `UPDATE player_institution_invitation SET status = 'revoked'
            WHERE world_id = $1 AND institution_id = $2 AND invitee_character_id = $3
              AND status = 'pending'`,
          [WORLD, communityId, outsiderId],
        );
        const results = await Promise.allSettled([
          store.invite(
            WORLD,
            ownerId,
            communityId,
            { inviteeCharacterId: outsiderId, roleKey: 'member' },
            'concurrent-invite-0001',
            NOW,
          ),
          store.invite(
            WORLD,
            ownerId,
            communityId,
            { inviteeCharacterId: outsiderId, roleKey: 'member' },
            'concurrent-invite-0002',
            NOW,
          ),
        ]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 2);
        const rows = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_invitation
            WHERE world_id = $1 AND institution_id = $2 AND invitee_character_id = $3
              AND status = 'pending'`,
          [WORLD, communityId, outsiderId],
        );
        assert.equal(rows.rows[0].n, 1);
      });

      await test('dos creaciones simultáneas con la misma clave no duplican', async () => {
        const results = await Promise.allSettled([
          store.create(
            WORLD,
            ownerId,
            { kind: 'community', name: 'Concurrente' },
            'concurrent-create-0001',
          ),
          store.create(
            WORLD,
            ownerId,
            { kind: 'community', name: 'Concurrente' },
            'concurrent-create-0001',
          ),
        ]);
        const fulfilled = results.filter((result) => result.status === 'fulfilled');
        assert.equal(fulfilled.length, 2);
        assert.equal(fulfilled[0].value.institutionId, fulfilled[1].value.institutionId);
        const rows = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution
            WHERE world_id = $1 AND owner_character_id = $2 AND idempotency_key = $3`,
          [WORLD, ownerId, 'concurrent-create-0001'],
        );
        assert.equal(rows.rows[0].n, 1);
      });

      await test('dos personajes crean el mismo nombre a la vez sin chocar', async () => {
        const results = await Promise.allSettled([
          store.create(
            WORLD,
            ownerId,
            { kind: 'community', name: 'Mismo Nombre' },
            'same-name-0001',
          ),
          store.create(
            WORLD,
            memberId,
            { kind: 'community', name: 'Mismo Nombre' },
            'same-name-0002',
          ),
        ]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 2);
        const rows = await pool.query(
          `SELECT slug FROM player_institution WHERE world_id = $1 AND name = 'Mismo Nombre'`,
          [WORLD],
        );
        assert.equal(rows.rows.length, 2);
        assert.equal(new Set(rows.rows.map((row) => row.slug)).size, 2);
      });
    });

    await group('límites y atomicidad entre transacciones', async () => {
      const owner = await register('race_owner', WORLD);
      const subject = await register('race_subject', WORLD);
      const other = await register('race_other', WORLD);
      const create = (actor, name, key = crypto.randomUUID()) =>
        store.create(WORLD, actor, { name, kind: 'community' }, key);
      const invite = (inst, who, role = 'member', key = crypto.randomUUID()) =>
        store.invite(WORLD, owner, inst, { inviteeCharacterId: who, roleKey: role }, key, NOW);
      const accept = (inv, who, key = crypto.randomUUID()) =>
        store.respondInvitation(WORLD, who, inv.invitationId, 'accept', NOW, key);
      const count = async (inst, who) =>
        (
          await pool.query(
            "SELECT count(*)::int n FROM player_institution_membership WHERE world_id=$1 AND status='active' AND ($2::uuid IS NULL OR institution_id=$2) AND ($3::uuid IS NULL OR character_id=$3)",
            [WORLD, inst, who],
          )
        ).rows[0].n;
      const a = (await create(owner, 'Primer centro', 'original-receipt')).institutionId;
      const b = (await create(owner, 'Segundo centro')).institutionId;
      await test('replay tras editar, y claves compartidas entre instituciones', async () => {
        await store.update(WORLD, owner, a, { name: 'Nuevo nombre' }, crypto.randomUUID());
        const stamp = await pool.query(
          "SELECT i.updated_at=a.created_at AS same_instant FROM player_institution i JOIN game_audit_log a ON a.subject=i.institution_id::text AND a.world_id=i.world_id AND a.action='player_institution.update' WHERE i.institution_id=$1 AND i.world_id=$2 ORDER BY i.version DESC,a.created_at DESC LIMIT 1",
          [a, WORLD],
        );
        assert.equal(stamp.rows[0]?.same_instant, true);

        const replay = await create(owner, 'Primer centro', 'original-receipt');
        assert.equal(replay.name, 'Primer centro');
        const both = await Promise.allSettled([
          invite(a, other, 'member', 'same-invite-key'),
          invite(b, other, 'member', 'same-invite-key'),
        ]);
        assert.equal(both.filter((r) => r.status === 'fulfilled').length, 1);
        assert.equal(both.find((r) => r.status === 'rejected').reason.code, 'idempotency_conflict');
        const initial = await invite(a, other, 'member', 'pending-before');
        assert.deepEqual(
          await invite(a.toUpperCase(), other.toUpperCase(), 'member', 'pending-before'),
          initial,
        );
        // Older writers hashed the original spelling; an exact replay still returns its historical result.
        const original = [a.toUpperCase(), other.toUpperCase(), 'member'];
        const historical = await invite(original[0], original[1], original[2], 'legacy-uppercase');
        await pool.query(
          "UPDATE player_institution_receipt SET request_hash=$2 WHERE world_id=$1 AND actor_id=$3 AND operation='invite' AND idempotency_key='legacy-uppercase'",
          [WORLD, createHash('sha256').update(JSON.stringify(original)).digest('hex'), owner],
        );
        assert.deepEqual(
          await invite(original[0], original[1], original[2], 'legacy-uppercase'),
          historical,
        );
        const replacement = await invite(a, other, 'admin', 'pending-update');
        assert.notEqual(replacement.invitationId, initial.invitationId);
        await expectError(accept(initial, other), 'invitation_not_pending', 409);
        assert.equal(await count(a, other), 0);
        assert.equal((await accept(replacement, other)).membership.roleKey, 'admin');
        assert.deepEqual(await invite(a, other, 'admin', 'pending-update'), replacement);
        assert.deepEqual(await invite(a, other, 'member', 'pending-before'), initial);
        await assert.rejects(
          invite(b, other, 'admin', 'pending-update'),
          (e) => e.code === 'idempotency_conflict',
        );
      });
      await test('solo el actor autorizado puede repetir el cambio de rol tras la expulsión', async () => {
        const inst = (await create(owner, 'Roles históricos')).institutionId;
        const target = await register('historical_role_target', WORLD);
        await accept(await invite(inst, target), target);
        const key = crypto.randomUUID();
        const prior = await store.changeRole(WORLD, owner, inst, target, 'admin', key);
        await store.removeMember(WORLD, owner, inst, target, crypto.randomUUID());
        assert.deepEqual(await store.changeRole(WORLD, owner, inst, target, 'admin', key), prior);
        await expectError(
          store.changeRole(WORLD, owner, inst, target, 'admin', crypto.randomUUID()),
          'member_not_found',
          404,
        );
        await expectError(
          store.changeRole(WORLD, target, inst, target, 'admin', key),
          'not_member',
          403,
        );
        assert.equal(await count(inst, target), 0);
      });
      await test('dos instituciones compiten por la décima membresía y SQL no admite la undécima', async () => {
        for (let i = 0; i < 9; i++) await create(subject, 'Centro propio ' + i);
        const invitations = await Promise.all([invite(a, subject), invite(b, subject)]);
        const results = await Promise.allSettled(invitations.map((inv) => accept(inv, subject)));
        assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
        assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'membership_limit');
        assert.equal(await count(null, subject), 10);
        const missing = (await count(a, subject)) === 0 ? a : b;
        await assert.rejects(
          pool.query(
            "INSERT INTO player_institution_membership(world_id,institution_id,character_id,role_key) VALUES($1,$2,$3,'member')",
            [WORLD, missing, subject],
          ),
          (e) => e.code === '23514',
        );
      });
      await test('dos invitaciones distintas compiten por la plaza 200', async () => {
        const full = (await create(owner, 'Centro grande')).institutionId;
        for (let i = 0; i < 198; i++) {
          const id = await register('race_fill_' + i, WORLD);
          await pool.query(
            "INSERT INTO player_institution_membership(world_id,institution_id,character_id,role_key) VALUES($1,$2,$3,'member')",
            [WORLD, full, id],
          );
        }
        const people = await Promise.all([register('race_a', WORLD), register('race_b', WORLD)]);
        const invitations = await Promise.all(people.map((id) => invite(full, id)));
        const results = await Promise.allSettled(
          invitations.map((inv, i) => accept(inv, people[i])),
        );
        assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
        assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'member_limit');
        assert.equal(await count(full, null), 200);
        // Reopen one seat, then bypass the store from two independent clients.
        await pool.query(
          "UPDATE player_institution_membership SET status='removed' WHERE world_id=$1 AND institution_id=$2 AND character_id IN ($3,$4)",
          [WORLD, full, ...people],
        );
        const raw = await Promise.allSettled(
          people.map((person) =>
            pool.query(
              "INSERT INTO player_institution_membership(world_id,institution_id,character_id,role_key) VALUES($1,$2,$3,'member') ON CONFLICT(world_id,institution_id,character_id) DO UPDATE SET status='active'",
              [WORLD, full, person],
            ),
          ),
        );
        assert.equal(raw.filter((r) => r.status === 'fulfilled').length, 1);
        assert.ok(
          ['23514', '23505'].includes(raw.find((r) => r.status === 'rejected').reason.code),
        );
        assert.equal(await count(full, null), 200);
      });
      await test('aceptar frente a archivo y revocación condicional', async () => {
        const inst = (await create(owner, 'Para archivar')).institutionId;
        const inv = await invite(inst, other);
        const outcomes = await Promise.allSettled([
          accept(inv, other),
          store.archive(WORLD, owner, inst, 'archive-contended', NOW),
        ]);
        assert.equal(outcomes[1].status, 'fulfilled');
        if (outcomes[0].status === 'rejected') {
          assert.equal(outcomes[0].reason.code, 'invitation_not_pending');
          assert.equal(outcomes[0].reason.status, 409);
        }
        assert.equal(await count(inst, null), 0);
        await assert.rejects(
          store.archive(WORLD, other, inst, 'archive-contended'),
          (e) => e.status === 403,
        );
        const fresh = (await create(owner, 'Para revocar')).institutionId;
        const rev = await invite(fresh, other);
        const [decision, revoked, refreshed] = await Promise.allSettled([
          accept(rev, other),
          pool.query(
            "UPDATE player_institution_invitation SET status='revoked' WHERE invitation_id=$1 AND status='pending'",
            [rev.invitationId],
          ),
          invite(fresh, other),
        ]);
        assert.equal(refreshed.status, 'fulfilled');
        assert.equal(revoked.status, 'fulfilled');
        if (decision.status === 'rejected') {
          assert.equal(decision.reason.code, 'invitation_not_pending');
          assert.equal(decision.reason.status, 409);
        }
        assert.equal(revoked.value.rowCount + (decision.status === 'fulfilled' ? 1 : 0), 1);
        assert.equal(await count(fresh, other), decision.status === 'fulfilled' ? 1 : 0);
      });
      await test('dos administradores cambian un rol sin elevación ni escrituras parciales', async () => {
        const inst = (await create(owner, 'Rangos')).institutionId;
        const admins = await Promise.all([
          register('race_admin_a', WORLD),
          register('race_admin_b', WORLD),
        ]);
        for (const admin of admins) await accept(await invite(inst, admin, 'admin'), admin);
        await accept(await invite(inst, other), other);
        const result = await Promise.allSettled([
          store.changeRole(WORLD, admins[0], inst, other, 'member', crypto.randomUUID()),
          store.changeRole(WORLD, owner, inst, other, 'admin', crypto.randomUUID()),
        ]);
        assert.equal(result[1].status, 'fulfilled');
        if (result[0].status === 'fulfilled') assert.equal(result[0].value.roleKey, 'member');
        else {
          assert.ok(result[0].reason instanceof PlayerInstitutionError);
          assert.equal(result[0].reason.code, 'forbidden');
          assert.equal(result[0].reason.status, 403);
        }
        await expectError(
          store.changeRole(WORLD, admins[0], inst, other, 'member', crypto.randomUUID()),
          'forbidden',
          403,
        );
        assert.equal((await store.get(WORLD, other, inst)).myRole.key, 'admin');
      });
      await test('expulsar respeta el rango de ofertas pendientes y no deja efectos parciales', async () => {
        const inst = (await create(owner, 'Ofertas de rango')).institutionId;
        const moderator = await register('removal_admin', WORLD);
        const target = await register('removal_target', WORLD);
        await accept(await invite(inst, moderator, 'admin'), moderator);
        await accept(await invite(inst, target), target);
        const offer = await invite(inst, target, 'admin');
        await expectError(accept(offer, target), 'membership_role_conflict', 409);
        const key = crypto.randomUUID();
        const read = async () =>
          (
            await pool.query(
              `SELECT inv.status, m.status AS membership,
             (SELECT count(*)::int FROM player_institution_receipt WHERE idempotency_key=$2) AS receipts
           FROM player_institution_invitation inv JOIN player_institution_membership m
             ON m.institution_id=inv.institution_id AND m.character_id=inv.invitee_character_id
           WHERE inv.invitation_id=$1`,
              [offer.invitationId, key],
            )
          ).rows[0];
        await expectError(
          store.removeMember(WORLD, moderator, inst, target, key, NOW),
          'forbidden',
          403,
        );
        assert.deepEqual(await read(), { status: 'pending', membership: 'active', receipts: 0 });
        await store.removeMember(
          WORLD,
          moderator,
          inst,
          target,
          key,
          new Date(offer.expiresAt).getTime(),
        );
        assert.deepEqual(await read(), { status: 'expired', membership: 'removed', receipts: 1 });
      });
      await test('aceptar y expulsar en paralelo no restaura acceso ni afecta otra institución', async () => {
        const moderator = await register('race_remove_mod', WORLD);
        const target = await register('race_remove_target', WORLD);
        const inst = (await create(moderator, 'Centro de carrera')).institutionId;
        // Use an admin, not the founder, for the contested removal.
        const managed = (await create(owner, 'Centro moderado')).institutionId;
        await accept(await invite(managed, moderator, 'admin'), moderator);
        await accept(await invite(managed, target), target);
        const otherOffer = await store.invite(
          WORLD,
          moderator,
          inst,
          { inviteeCharacterId: target, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        const original = (await store.listMembers(WORLD, moderator, managed)).items.find(
          (m) => m.characterId === target,
        );
        const stale = await invite(managed, target);
        const key = crypto.randomUUID();
        const remove = () =>
          store.removeMember(WORLD, moderator, managed, target, key, NOW, original.version);
        const [decision, removed] = await Promise.allSettled([accept(stale, target), remove()]);
        assert.equal(removed.status, 'fulfilled');
        if (decision.status === 'rejected')
          assert.equal(decision.reason.code, 'invitation_not_pending');
        assert.equal(await count(managed, target), 0);
        await expectError(accept(stale, target), 'invitation_not_pending', 409);
        assert.equal((await accept(otherOffer, target)).membership.status, 'active');
        const fresh = await store.invite(
          WORLD,
          moderator,
          managed,
          { inviteeCharacterId: target, roleKey: 'member' },
          crypto.randomUUID(),
          NOW,
        );
        assert.notEqual(fresh.invitationId, stale.invitationId);
        assert.equal((await accept(fresh, target)).membership.roleKey, 'member');
        assert.deepEqual(await remove(), removed.value);
        assert.equal(await count(managed, target), 1);
        const current = (await store.listMembers(WORLD, moderator, managed)).items.find(
          (m) => m.characterId === target,
        );
        assert.ok(current.version > original.version);
        assert.equal(
          (await store.get(WORLD, target, managed)).myMembershipVersion,
          current.version,
        );
        await expectError(
          store.leave(WORLD, target, managed, crypto.randomUUID(), original.version),
          'membership_changed',
          409,
        );
        assert.equal(await count(managed, target), 1);
        await expectError(
          store.changeRole(
            WORLD,
            owner,
            managed,
            target,
            'admin',
            crypto.randomUUID(),
            original.version,
          ),
          'membership_changed',
          409,
        );
        const promotionKey = crypto.randomUUID();
        const promote = () =>
          store.changeRole(WORLD, owner, managed, target, 'admin', promotionKey, current.version);
        const promoted = await promote();
        assert.equal(promoted.roleKey, 'admin');
        assert.deepEqual(await promote(), promoted);
        await expectError(
          store.removeMember(
            WORLD,
            owner,
            managed,
            target,
            crypto.randomUUID(),
            NOW,
            original.version,
          ),
          'membership_changed',
          409,
        );
        assert.equal(await count(managed, target), 1);
      });
      await test('fallo al persistir el recibo revierte invitación, membresía y auditoría', async () => {
        const inst = (await create(owner, 'Prueba rollback')).institutionId;
        const inv = await invite(inst, other);
        await pool.query(
          "ALTER TABLE player_institution_receipt ADD CONSTRAINT lab_fault CHECK (idempotency_key <> 'force-rollback' OR result IS NULL) NOT VALID",
        );
        try {
          await assert.rejects(accept(inv, other, 'force-rollback'), (e) => e.code === '23514');
          assert.equal(await count(inst, other), 0);
          assert.equal(
            (
              await pool.query(
                'SELECT status FROM player_institution_invitation WHERE invitation_id=$1',
                [inv.invitationId],
              )
            ).rows[0].status,
            'pending',
          );
          assert.equal(
            (
              await pool.query(
                "SELECT 1 FROM player_institution_receipt WHERE idempotency_key='force-rollback'",
              )
            ).rowCount,
            0,
          );
          assert.equal(
            (
              await pool.query(
                "SELECT 1 FROM game_audit_log WHERE action='player_institution.invitation.accept' AND subject=$1",
                [inst],
              )
            ).rowCount,
            0,
          );
        } finally {
          await pool.query('ALTER TABLE player_institution_receipt DROP CONSTRAINT lab_fault');
        }
      });
    });

    await group('rendimiento de consultas', async () => {
      await test('la página y el total buscan comodines como caracteres literales', async () => {
        const named = await store.create(
          WORLD,
          ownerId,
          { kind: 'community', name: 'Café_Centro' },
          crypto.randomUUID(),
        );
        const exact = await store.list(WORLD, ownerId, { query: 'Cafe\u0301_' });
        assert.deepEqual(
          exact.items.map((r) => r.institutionId),
          [named.institutionId],
        );
        assert.equal(exact.total, 1);
        const emptyPage = await store.list(WORLD, ownerId, { query: 'Café_', offset: 1 });
        assert.deepEqual(emptyPage, { items: [], total: 1 });
        const cjk = await store.create(
          WORLD,
          ownerId,
          { kind: 'community', name: '中央医院' },
          crypto.randomUUID(),
        );
        assert.match(cjk.slug, /^inst-/);
        for (const query of ['%', '!', '_']) {
          const result = await store.list(WORLD, ownerId, { query });
          assert.equal(result.total, result.items.length);
          assert.ok(result.items.every((r) => r.name.includes(query) || r.slug.includes(query)));
        }
      });
      await test('el listado usa un número constante de consultas', async () => {
        const counter = countingPool(pool);
        const countedStore = new PlayerInstitutionStore({ pool: counter.proxy });
        counter.reset();
        const single = await countedStore.list(WORLD, ownerId, { limit: 1 });
        assert.equal(single.items.length, 1);
        const singleCount = counter.count;
        counter.reset();
        const result = await countedStore.list(WORLD, ownerId, { limit: 50 });
        assert.equal(counter.count, singleCount);
        assert.ok(result.items.length >= 3);
        const largePageQueries = counter.count;
        counter.reset();
        assert.equal((await countedStore.list(WORLD, ownerId, { limit: 1 })).items.length, 1);
        assert.equal(counter.count, largePageQueries);
        assert.equal(largePageQueries, 1);
      });
    });

    await group('persistencia', async () => {
      await test('el estado sobrevive a un pool nuevo', async () => {
        const before = await store.get(WORLD, ownerId, communityId);
        const other = createPgPool({
          connectionString: connectionString(server, `institutions_${RUN_ID}`),
          maxConnections: 2,
          applicationName: 'institutions-lab-reload',
        });
        try {
          const reloaded = new PlayerInstitutionStore({ pool: other });
          const after = await reloaded.get(WORLD, ownerId, communityId);
          assert.equal(after.institutionId, before.institutionId);
          assert.equal(after.memberCount, before.memberCount);
          const mine = await reloaded.listMine(WORLD, ownerId);
          assert.ok(mine.items.some((item) => item.institutionId === communityId));
        } finally {
          await other.end();
        }
      });
    });

    await group('API HTTP', async () => {
      let institutionNow = NOW;
      const now = () => new Date(NOW);
      const origin = 'https://institutions.example.test';
      const principals = new SessionPrincipalResolver(identity, now);
      const app = buildApp({
        pool,
        nodeEnv: 'test',
        logger: false,
        expectedMigrations: migrationIdentities(files),
        auth: {
          store: identity,
          config: {
            nodeEnv: 'test',
            appOrigin: origin,
            mail: new CaptureEmailTransport(),
            now,
            sessionTtlMs: 3600000,
            emailTokenTtlMs: 3600000,
            resetTokenTtlMs: 3600000,
          },
        },
        institutions: {
          service: store,
          principals,
          now: () => institutionNow,
        },
      });
      async function sessionHeaders(id) {
        const { rows } = await pool.query(
          'SELECT account_id FROM character WHERE character_id=$1',
          [id],
        );
        const session = await identity.createSession(rows[0].account_id, id, now(), 3600000, null);
        return {
          origin,
          cookie: `${SESSION_COOKIE}=${session.token}; ${CSRF_COOKIE}=${session.csrfToken}`,
          'x-csrf-token': session.csrfToken,
        };
      }
      const [owner, member, outsider, foreign] = await Promise.all(
        [ownerId, memberId, outsiderId, foreignId].map(sessionHeaders),
      );
      try {
        await test('sesión persistida, Origin, CSRF, mundo y actor en transporte HTTP', async () => {
          const address = await app.listen({ host: '127.0.0.1', port: 0 });
          const payload = { kind: 'community', name: 'Club con sesión' };
          for (const [field, value, reason] of [
            ['origin', null, 'forbidden_origin'],
            ['origin', 'https://incorrect.invalid', 'forbidden_origin'],
            ['x-csrf-token', null, 'invalid_csrf'],
            ['x-csrf-token', 'incorrect', 'invalid_csrf'],
            [null, null, null],
          ]) {
            const headers = {
              ...owner,
              'content-type': 'application/json',
              'idempotency-key': 'http-real-session',
            };
            if (field) {
              if (value === null) delete headers[field];
              else headers[field] = value;
            }
            const url = address + '/worlds/' + WORLD + '/player-institutions';
            const post = (url, body) =>
              fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
            if (!field) {
              assert.equal(
                (await post(address + '/worlds/' + OTHER_WORLD + '/player-institutions', payload))
                  .status,
                403,
              );
              assert.equal((await post(url, { ...payload, characterId: outsiderId })).status, 400);
            }
            const response = await post(url, payload);
            assert.equal(response.status, reason ? 403 : 201);
            if (reason) assert.equal((await response.json()).error, reason);
          }
        });
        await test('sin sesión devuelve 401 y otro mundo 403', async () => {
          const anonymous = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/player-institutions`,
          });
          assert.equal(anonymous.statusCode, 401);
          const wrongWorld = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/player-institutions`,
            headers: foreign,
          });
          assert.equal(wrongWorld.statusCode, 403);
        });

        await test('crear exige idempotencia y rechaza characterId ajeno', async () => {
          const noKey = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions`,
            headers: owner,
            payload: { kind: 'community', name: 'API Club' },
          });
          assert.equal(noKey.statusCode, 400);
          const foreignIdBody = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions`,
            headers: { ...owner, 'idempotency-key': 'api-create-0001' },
            payload: { kind: 'community', name: 'API Club', characterId: outsiderId },
          });
          assert.equal(foreignIdBody.statusCode, 400);
        });

        let apiInstitutionId;
        await test('crear y repetir con la misma clave devuelve la misma institución', async () => {
          const first = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions`,
            headers: { ...owner, 'idempotency-key': 'api-create-0002' },
            payload: { kind: 'enterprise', name: 'API Taller' },
          });
          assert.equal(first.statusCode, 201);
          apiInstitutionId = first.json().institutionId;
          const replay = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions`,
            headers: { ...owner, 'idempotency-key': 'api-create-0002' },
            payload: { kind: 'enterprise', name: 'API Taller' },
          });
          assert.equal(replay.statusCode, 201);
          assert.equal(replay.json().institutionId, apiInstitutionId);
        });

        let apiInvitationId;
        await test('invitar y aceptar desde la API', async () => {
          const invitation = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/${apiInstitutionId}/invitations`,
            headers: { ...owner, 'idempotency-key': 'api-invite-0001' },
            payload: { inviteeCharacterId: outsiderId, roleKey: 'worker' },
          });
          assert.equal(invitation.statusCode, 201);
          apiInvitationId = invitation.json().invitationId;

          const inbox = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/player-institutions/me/invitations`,
            headers: outsider,
          });
          assert.equal(inbox.statusCode, 200);
          assert.ok(inbox.json().items.some((item) => item.invitationId === apiInvitationId));

          const accepted = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/me/invitations/${apiInvitationId}/accept`,
            headers: { ...outsider, 'idempotency-key': 'lab-resource-001' },
          });
          assert.equal(accepted.statusCode, 200);
          assert.equal(accepted.json().membership.roleKey, 'worker');
        });

        await test('otra persona no puede aceptar la invitación ajena', async () => {
          const otherInvitation = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/${apiInstitutionId}/invitations`,
            headers: { ...owner, 'idempotency-key': 'api-invite-0002' },
            payload: { inviteeCharacterId: memberId, roleKey: 'worker' },
          });
          assert.equal(otherInvitation.statusCode, 201);
          const rejected = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/me/invitations/${otherInvitation.json().invitationId}/accept`,
            headers: { ...outsider, 'idempotency-key': 'lab-resource-001' },
          });
          assert.equal(rejected.statusCode, 404);
        });

        await test('un no miembro no ve el padrón y el fundador no puede salir', async () => {
          const members = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/player-institutions/${apiInstitutionId}/members`,
            headers: member,
          });
          assert.equal(members.statusCode, 403);
          const leave = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/${apiInstitutionId}/leave`,
            headers: { ...owner, 'idempotency-key': 'lab-resource-001' },
          });
          assert.equal(leave.statusCode, 409);
        });

        await test('archivar por HTTP usa la hora configurada para revocar una oferta vigente', async () => {
          const deadline = Date.now() - DAY;
          institutionNow = deadline - DAY;
          const offer = (
            await pool.query(
              "UPDATE player_institution_invitation SET expires_at=$3 WHERE institution_id=$1 AND invitee_character_id=$2 AND status='pending' RETURNING invitation_id",
              [apiInstitutionId, memberId, new Date(deadline)],
            )
          ).rows[0].invitation_id;

          const archived = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/${apiInstitutionId}/archive`,
            headers: { ...owner, 'idempotency-key': 'lab-resource-001' },
          });
          assert.equal(archived.statusCode, 200);
          assert.equal(archived.json().status, 'archived');
          assert.deepEqual(
            (
              await pool.query(
                'SELECT status FROM player_institution_invitation WHERE invitation_id=$1',
                [offer],
              )
            ).rows,
            [{ status: 'revoked' }],
          );
          const response = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/player-institutions/me/invitations/${offer}/accept`,
            headers: { ...member, 'idempotency-key': crypto.randomUUID() },
          });
          assert.equal(response.statusCode, 409);
        });
      } finally {
        await app.close();
      }
    });

    console.log(`\nRESULTADO: ${passed} PASS, ${failed} FAIL`);
    if (failed > 0) process.exitCode = 1;
  } catch (e) {
    primaryFailure = e;
  }
  shuttingDown = true;
  const failures = [primaryFailure];
  try {
    await withDeadline(pool.end(), 5000, 'cierre del pool fuera de plazo');
  } catch (e) {
    failures.push(e);
  }
  try {
    await server.stop();
  } catch (e) {
    failures.push(e);
  }
  if (failures.some(Boolean)) throw invalidFixture(...failures);
}

main().catch((error) => {
  console.error('[institutions-lab] FALLÓ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
