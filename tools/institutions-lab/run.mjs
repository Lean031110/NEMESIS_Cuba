/**
 * Laboratorio de instituciones y membresías contra PostgreSQL real.
 *
 * Cubre creación idempotente, invitaciones, rangos, concurrencia, aislamiento
 * entre mundos, persistencia tras reiniciar el pool y las rutas HTTP.
 *
 * Ejecutar (desde la raíz, tras `npm run build`):
 *   node tools/institutions-lab/run.mjs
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
import {
  PlayerInstitutionError,
  PlayerInstitutionStore,
} from '../../packages/game-store/dist/index.js';
import { IdentityStore, hashPassword } from '../../services/api/dist/auth.js';
import { buildApp } from '../../services/api/dist/app.js';
import { createStaticTokenPrincipalResolver } from '../../services/api/dist/identity.js';

const MIGRATIONS_DIR = path.join(REPO_ROOT, 'db', 'migrations');
const RUN_ID = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`;
const WORLD = 'institutions-lab';
const OTHER_WORLD = 'other-world';
const NOW = Date.parse('2026-12-09T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function connectionString(server, database) {
  const auth =
    server.password === undefined
      ? encodeURIComponent(server.user)
      : `${encodeURIComponent(server.user)}:${encodeURIComponent(server.password)}`;
  return `postgres://${auth}@${server.host}:${server.port}/${database}`;
}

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
      connect: () => pool.connect(),
    },
    reset: () => {
      count = 0;
    },
    get count() {
      return count;
    },
  };
}

async function main() {
  const files = loadMigrations(MIGRATIONS_DIR);
  assert.ok(
    files.some((file) => file.version.startsWith('0023')),
    'falta la migración de instituciones (0023)',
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
        const replay = await store.respondInvitation(WORLD, memberId, invitationId, 'accept', NOW);
        assert.equal(replay.replayed, true);
        assert.equal(replay.membership?.roleKey, 'admin');
        const rows = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_membership
            WHERE world_id = $1 AND institution_id = $2 AND character_id = $3 AND status = 'active'`,
          [WORLD, communityId, memberId],
        );
        assert.equal(rows.rows[0].n, 1);
      });

      await test('reinvitar con otra clave reutiliza la invitación pendiente', async () => {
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
          { inviteeCharacterId: outsiderId, roleKey: 'admin' },
          'invite-outsider-0002',
          NOW + 1_000,
        );
        assert.equal(second.invitationId, first.invitationId);
        assert.equal(second.roleKey, 'admin');
        const pending = await pool.query(
          `SELECT count(*)::int AS n FROM player_institution_invitation
            WHERE world_id = $1 AND institution_id = $2 AND invitee_character_id = $3
              AND status = 'pending'`,
          [WORLD, communityId, outsiderId],
        );
        assert.equal(pending.rows[0].n, 1);
      });

      await test('rechazar una invitación y no poder aceptarla después', async () => {
        const inbox = await store.listInvitations(WORLD, outsiderId, NOW);
        const invitationId = inbox.items[0].invitationId;
        const declined = await store.respondInvitation(
          WORLD,
          outsiderId,
          invitationId,
          'decline',
          NOW,
        );
        assert.equal(declined.invitation.status, 'declined');
        const replay = await store.respondInvitation(
          WORLD,
          outsiderId,
          invitationId,
          'decline',
          NOW,
        );
        assert.equal(replay.replayed, true);
        await expectError(
          store.respondInvitation(WORLD, outsiderId, invitationId, 'accept', NOW),
          'invitation_not_pending',
          409,
        );
      });

      await test('una invitación vencida no se acepta y queda marcada', async () => {
        const invitation = await store.invite(
          WORLD,
          ownerId,
          communityId,
          { inviteeCharacterId: outsiderId, roleKey: 'member' },
          'invite-expired-0001',
          NOW,
        );
        await pool.query(
          `UPDATE player_institution_invitation
              SET expires_at = to_timestamp($3::double precision / 1000) - interval '1 second'
            WHERE world_id = $1 AND invitation_id = $2`,
          [WORLD, invitation.invitationId, NOW],
        );
        await expectError(
          store.respondInvitation(WORLD, outsiderId, invitation.invitationId, 'accept', NOW),
          'invitation_expired',
          410,
        );
        const row = await pool.query(
          `SELECT status FROM player_institution_invitation WHERE world_id = $1 AND invitation_id = $2`,
          [WORLD, invitation.invitationId],
        );
        assert.equal(row.rows[0].status, 'expired');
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
            { inviteeCharacterId: ownerId, roleKey: 'member' },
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
          store.changeRole(WORLD, memberId, communityId, ownerId, 'member'),
          'owner_immutable',
          409,
        );
      });

      await test('un administrador no remueve al fundador', async () => {
        await expectError(
          store.removeMember(WORLD, memberId, communityId, ownerId),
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

      await test('el fundador cambia el rol y el degradado pierde permisos', async () => {
        const changed = await store.changeRole(WORLD, ownerId, communityId, memberId, 'member');
        assert.equal(changed.roleKey, 'member');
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
        await store.changeRole(WORLD, ownerId, communityId, memberId, 'admin');
      });

      await test('remover a un miembro le quita el acceso y permite reintegrarlo', async () => {
        const removed = await store.removeMember(WORLD, ownerId, communityId, memberId);
        assert.equal(removed.removed, true);
        await expectError(store.listMembers(WORLD, memberId, communityId), 'not_member', 403);
        await expectError(store.leave(WORLD, memberId, communityId), 'not_member', 403);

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
        );
        assert.equal(accepted.membership?.status, 'active');
      });
    });

    await group('salida y archivo', async () => {
      await test('el fundador no puede salir; un miembro sí', async () => {
        await expectError(store.leave(WORLD, ownerId, communityId), 'owner_cannot_leave', 409);
        const left = await store.leave(WORLD, memberId, communityId);
        assert.equal(left.left, true);
        await expectError(store.leave(WORLD, memberId, communityId), 'not_member', 403);
      });

      await test('archivar revoca membresías e invitaciones y es idempotente', async () => {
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
          NOW,
        );
        const archived = await store.archive(WORLD, ownerId, hospitalId);
        assert.equal(archived.status, 'archived');
        const again = await store.archive(WORLD, ownerId, hospitalId);
        assert.equal(again.status, 'archived');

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
            NOW,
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
          store.update(OTHER_WORLD, foreignId, communityId, { name: 'Robada' }),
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
          store.update(WORLD, outsiderId, communityId, { name: 'Otra' }),
          'not_member',
          403,
        );
        await expectError(
          store.removeMember(WORLD, outsiderId, communityId, ownerId),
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
          store.respondInvitation(WORLD, outsiderId, invitation.invitationId, 'accept', NOW),
          store.respondInvitation(WORLD, outsiderId, invitation.invitationId, 'accept', NOW),
        ]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 2);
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

    await group('rendimiento de consultas', async () => {
      await test('el listado usa un número constante de consultas', async () => {
        const counter = countingPool(pool);
        const countedStore = new PlayerInstitutionStore({ pool: counter.proxy });
        counter.reset();
        const result = await countedStore.list(WORLD, ownerId, { limit: 50 });
        assert.ok(result.items.length >= 3);
        assert.equal(counter.count, 2);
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
      const app = buildApp({
        pool,
        nodeEnv: 'test',
        logger: false,
        expectedMigrations: migrationIdentities(files),
        institutions: {
          service: store,
          principals: createStaticTokenPrincipalResolver({
            'token-owner': { playerId: ownerId, worldIds: [WORLD] },
            'token-member': { playerId: memberId, worldIds: [WORLD] },
            'token-outsider': { playerId: outsiderId, worldIds: [WORLD] },
            'token-foreign': { playerId: foreignId, worldIds: [OTHER_WORLD] },
          }),
          now: () => NOW,
        },
      });
      const owner = { authorization: 'Bearer token-owner' };
      const outsider = { authorization: 'Bearer token-outsider' };
      const foreign = { authorization: 'Bearer token-foreign' };

      try {
        await test('sin sesión devuelve 401 y otro mundo 403', async () => {
          const anonymous = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/institutions`,
          });
          assert.equal(anonymous.statusCode, 401);
          const wrongWorld = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/institutions`,
            headers: foreign,
          });
          assert.equal(wrongWorld.statusCode, 403);
        });

        await test('crear exige idempotencia y rechaza characterId ajeno', async () => {
          const noKey = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions`,
            headers: owner,
            payload: { kind: 'community', name: 'API Club' },
          });
          assert.equal(noKey.statusCode, 400);
          const foreignIdBody = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions`,
            headers: { ...owner, 'idempotency-key': 'api-create-0001' },
            payload: { kind: 'community', name: 'API Club', characterId: outsiderId },
          });
          assert.equal(foreignIdBody.statusCode, 400);
        });

        let apiInstitutionId;
        await test('crear y repetir con la misma clave devuelve la misma institución', async () => {
          const first = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions`,
            headers: { ...owner, 'idempotency-key': 'api-create-0002' },
            payload: { kind: 'enterprise', name: 'API Taller' },
          });
          assert.equal(first.statusCode, 201);
          apiInstitutionId = first.json().institutionId;
          const replay = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions`,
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
            url: `/worlds/${WORLD}/institutions/${apiInstitutionId}/invitations`,
            headers: { ...owner, 'idempotency-key': 'api-invite-0001' },
            payload: { inviteeCharacterId: outsiderId, roleKey: 'worker' },
          });
          assert.equal(invitation.statusCode, 201);
          apiInvitationId = invitation.json().invitationId;

          const inbox = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/players/me/invitations`,
            headers: outsider,
          });
          assert.equal(inbox.statusCode, 200);
          assert.ok(inbox.json().items.some((item) => item.invitationId === apiInvitationId));

          const accepted = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/players/me/invitations/${apiInvitationId}/accept`,
            headers: outsider,
          });
          assert.equal(accepted.statusCode, 200);
          assert.equal(accepted.json().membership.roleKey, 'worker');
        });

        await test('otra persona no puede aceptar la invitación ajena', async () => {
          const otherInvitation = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions/${apiInstitutionId}/invitations`,
            headers: { ...owner, 'idempotency-key': 'api-invite-0002' },
            payload: { inviteeCharacterId: memberId, roleKey: 'worker' },
          });
          assert.equal(otherInvitation.statusCode, 201);
          const rejected = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/players/me/invitations/${otherInvitation.json().invitationId}/accept`,
            headers: outsider,
          });
          assert.equal(rejected.statusCode, 404);
        });

        await test('un no miembro no ve el padrón y el fundador no puede salir', async () => {
          const members = await app.inject({
            method: 'GET',
            url: `/worlds/${WORLD}/institutions/${apiInstitutionId}/members`,
            headers: { authorization: 'Bearer token-member' },
          });
          assert.equal(members.statusCode, 403);
          const leave = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions/${apiInstitutionId}/leave`,
            headers: owner,
          });
          assert.equal(leave.statusCode, 409);
        });

        await test('archivar por HTTP y comprobar el estado', async () => {
          const archived = await app.inject({
            method: 'POST',
            url: `/worlds/${WORLD}/institutions/${apiInstitutionId}/archive`,
            headers: owner,
          });
          assert.equal(archived.statusCode, 200);
          assert.equal(archived.json().status, 'archived');
        });
      } finally {
        await app.close();
      }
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
  console.error('[institutions-lab] FALLÓ:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
