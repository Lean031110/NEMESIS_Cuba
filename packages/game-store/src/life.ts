import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  MAX_STAT,
  SIESTA_DURATION_MS,
  applyFoodEffect,
  applyPassiveDecay,
  clampStat,
  completeSiesta,
  createLifeState,
  deriveMood,
  foodEffectForUnits,
  startSiesta as createSiesta,
  type LifeRates,
  type LifeState,
  type Siesta,
} from '@nemesis/domain';
import { insertAudit } from './audit.js';
import { listInventoryWithFood, type InventoryItem } from './inventory.js';
import { characterWorldTimeAt, worldTimeAt, type ClockRow } from './clock.js';

export interface LifeView {
  readonly worldId: string;
  readonly characterId: string;
  readonly energy: number;
  readonly hunger: number;
  readonly mood: string;
  readonly siesta: Siesta | null;
  readonly timeOffsetMs: number;
  readonly siestaWorldStartMs: number | null;
  readonly version: number;
  readonly updatedAtMs: number;
}

export interface MetabolismReport {
  /** Filas candidatas leídas de la base en esta pasada. */
  readonly scanned: number;
  /** Personajes cuyo estado avanzó y se persistió. */
  readonly processed: number;
  /** Candidatos saltados (bloqueados por otro trabajador o ya al día). */
  readonly skipped: number;
  readonly errors: number;
  /** Mayor retraso (ms) entre `last_applied_ms` y `nowMs` de las filas procesadas. */
  readonly lagMs: number;
}

export interface MetabolismOptions {
  /** Tamaño máximo del lote; acotado para no bloquear la economía/NPC. */
  readonly batchSize?: number;
  /** Antigüedad mínima desde la última aplicación para considerar un personaje. */
  readonly minAgeMs?: number;
  readonly rates?: Partial<LifeRates>;
}

export interface EatInput {
  readonly productId: string;
  readonly units?: number;
}

export interface EatConsumed {
  readonly productId: string;
  readonly units: number;
  readonly satietyDelta: number;
  readonly energyDelta: number;
  readonly replayed: boolean;
}

export interface EatResult {
  readonly life: LifeView;
  readonly worldTimeMs: number;
  readonly inventory: InventoryItem[];
  readonly consumed: EatConsumed;
}

export const MAX_EAT_UNITS = 20;
const MAX_METABOLISM_BATCH = 1_000;
const EAT_OPERATION = 'game.life.eat';
const EAT_HASH_FORMAT = 'game-life-v1';

export class MetabolismError extends Error {
  override readonly name = 'MetabolismError';
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

interface LifeDbRow {
  world_id: string;
  character_id: string;
  energy: string;
  hunger: string;
  mood: string;
  siesta_started_ms: string | null;
  siesta_ends_ms: string | null;
  siesta_world_start_ms: string | null;
  time_offset_ms: string;
  last_applied_ms: string;
  version: string;
  updated_at: Date;
}

interface FoodRow {
  satiety_per_unit: number;
  energy_per_unit: number;
  description: string;
  display_name: string;
  active: boolean;
}

function toView(row: LifeDbRow): LifeView {
  return {
    worldId: row.world_id,
    characterId: row.character_id,
    energy: Number(row.energy),
    hunger: Number(row.hunger),
    mood: row.mood,
    siesta:
      row.siesta_started_ms === null || row.siesta_ends_ms === null
        ? null
        : { startedAtMs: Number(row.siesta_started_ms), endsAtMs: Number(row.siesta_ends_ms) },
    timeOffsetMs: Number(row.time_offset_ms),
    siestaWorldStartMs:
      row.siesta_world_start_ms === null ? null : Number(row.siesta_world_start_ms),
    version: Number(row.version),
    updatedAtMs: row.updated_at.getTime(),
  };
}

function siestaOf(row: LifeDbRow): Siesta | null {
  if (row.siesta_started_ms === null || row.siesta_ends_ms === null) return null;
  return { startedAtMs: Number(row.siesta_started_ms), endsAtMs: Number(row.siesta_ends_ms) };
}

function stateOf(row: LifeDbRow): LifeState {
  return { energy: Number(row.energy), hunger: Number(row.hunger) };
}

interface AdvancedLife {
  state: LifeState;
  siesta: Siesta | null;
  siestaWorldStartMs: number | null;
  timeOffsetMs: number;
  lastAppliedMs: number;
  changed: boolean;
}

/** Aplica el paso del tiempo sin permitir que la siesta consuma vida. */
export function advanceLife(
  state: LifeState,
  siesta: Siesta | null,
  lastAppliedMs: number,
  nowMs: number,
  timeOffsetMs = 0,
  siestaWorldStartMs: number | null = null,
  rates: Partial<LifeRates> = {},
): AdvancedLife {
  let current = createLifeState(state);
  let nextSiesta = siesta;
  let nextSiestaWorldStart = siestaWorldStartMs;
  const offset = timeOffsetMs;
  let last = lastAppliedMs;
  let changed = false;

  if (nowMs < last) {
    return {
      state: current,
      siesta: nextSiesta,
      siestaWorldStartMs: nextSiestaWorldStart,
      timeOffsetMs: offset,
      lastAppliedMs: last,
      changed,
    };
  }

  if (nextSiesta !== null && nowMs >= nextSiesta.endsAtMs) {
    if (last < nextSiesta.startedAtMs) {
      current = applyPassiveDecay(current, nextSiesta.startedAtMs - last, rates);
    }
    current = completeSiesta(current, nextSiesta, nowMs).state;
    const after = Math.max(nextSiesta.endsAtMs, last);
    if (nowMs > after) current = applyPassiveDecay(current, nowMs - after, rates);
    nextSiesta = null;
    nextSiestaWorldStart = null;
    last = nowMs;
    changed = true;
  } else if (nextSiesta !== null) {
    const activeUntil = Math.min(nowMs, nextSiesta.startedAtMs);
    if (activeUntil > last) {
      current = applyPassiveDecay(current, activeUntil - last, rates);
      changed = true;
    }
    if (nowMs > last) {
      last = nowMs;
      changed = true;
    }
  } else if (nowMs > last) {
    current = applyPassiveDecay(current, nowMs - last, rates);
    last = nowMs;
    changed = true;
  }

  return {
    state: current,
    siesta: nextSiesta,
    siestaWorldStartMs: nextSiestaWorldStart,
    timeOffsetMs: offset,
    lastAppliedMs: last,
    changed,
  };
}

const SELECT_LIFE = `SELECT world_id, character_id, energy, hunger, mood,
                            siesta_started_ms, siesta_ends_ms, siesta_world_start_ms,
                            time_offset_ms, last_applied_ms, version, updated_at
                     FROM game_character_life
                     WHERE world_id = $1 AND character_id = $2`;

function eatHash(productId: string, units: number): string {
  return createHash('sha256')
    .update(
      JSON.stringify({ format: EAT_HASH_FORMAT, operation: EAT_OPERATION, productId, units }),
      'utf8',
    )
    .digest('hex');
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clampBatch(value: number | undefined): number {
  const batch = value ?? 100;
  if (!Number.isSafeInteger(batch) || batch < 1) {
    throw new MetabolismError('invalid_batch', 'batchSize debe ser un entero >= 1', 400);
  }
  return Math.min(batch, MAX_METABOLISM_BATCH);
}

export class LifeStore {
  readonly #pool: Pool;

  readonly #rates: Partial<LifeRates>;
  constructor(options: { pool: Pool; lifeRates?: Partial<LifeRates> }) {
    this.#rates = options.lifeRates ?? {};
    this.#pool = options.pool;
  }

  async get(
    worldId: string,
    characterId: string,
    nowMs: number,
    clock: ClockRow,
  ): Promise<LifeView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const { advanced, version } = await this.#advanceAndWrite(
        client,
        worldId,
        characterId,
        row,
        nowMs,
        clock,
      );
      await client.query('COMMIT');
      return this.#viewFrom(row, advanced, version);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Inicia una siesta de 30 s. Si ya hay una vigente, la devuelve sin duplicar. */
  async startSiesta(
    worldId: string,
    characterId: string,
    nowMs: number,
    clock: ClockRow,
  ): Promise<LifeView> {
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const { advanced, version } = await this.#advanceAndWrite(
        client,
        worldId,
        characterId,
        row,
        nowMs,
        clock,
      );
      if (advanced.siesta !== null) {
        await client.query('COMMIT');
        return this.#viewFrom(row, advanced, version);
      }
      const startMs = Math.max(nowMs, advanced.lastAppliedMs);
      const siesta = createSiesta(startMs);
      const next: AdvancedLife = {
        state: advanced.state,
        siesta,
        siestaWorldStartMs: worldTimeAt(clock, startMs),
        timeOffsetMs: advanced.timeOffsetMs,
        lastAppliedMs: startMs,
        changed: true,
      };
      // `#advanceAndWrite` pudo haber incrementado la versión; se usa la
      // versión devuelta para que esta segunda escritura no sea un no-op.
      await this.#write(client, worldId, characterId, next, String(version));
      await client.query('COMMIT');
      return this.#viewFrom(row, next, version + 1);
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Consume un alimento del inventario real dentro de una transacción atómica.
   * Idempotente por (mundo, personaje, idempotencyKey): repetir la petición con
   * el mismo contenido devuelve el recibo original sin descontar de nuevo.
   */
  async eat(
    worldId: string,
    characterId: string,
    input: EatInput,
    idempotencyKey: string,
    nowMs: number,
  ): Promise<EatResult> {
    const units = input.units ?? 1;
    if (!Number.isSafeInteger(units) || units < 1 || units > MAX_EAT_UNITS) {
      throw new MetabolismError(
        'invalid_units',
        `units debe estar entre 1 y ${MAX_EAT_UNITS}`,
        400,
      );
    }
    const hash = eatHash(input.productId, units);
    const client = await this.#pool.connect();
    try {
      await client.query('BEGIN');
      // Preserve the same inventory error for unknown and foreign owners.
      const owner = await client.query(
        'SELECT 1 FROM character WHERE world_id=$1 AND character_id=$2 FOR KEY SHARE',
        [worldId, characterId],
      );
      if (!owner.rowCount)
        throw new MetabolismError('inventory_insufficient', 'no posees suficientes unidades', 409);
      const inserted = await client.query(
        `INSERT INTO game_food_consumption
           (world_id, character_id, idempotency_key, request_hash, product_id, units, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         ON CONFLICT (world_id, character_id, idempotency_key) DO NOTHING
         RETURNING world_id`,
        [worldId, characterId, idempotencyKey, hash, input.productId, units],
      );
      if (inserted.rowCount === 0) {
        const existing = await client.query<{
          request_hash: string;
          status: string;
          result: EatResult | null;
        }>(
          `SELECT request_hash, status, result FROM game_food_consumption
            WHERE world_id = $1 AND character_id = $2 AND idempotency_key = $3`,
          [worldId, characterId, idempotencyKey],
        );
        const row = existing.rows[0];
        if (row === undefined) {
          throw new MetabolismError(
            'idempotency_state',
            'estado de idempotencia inconsistente',
            500,
          );
        }
        if (row.request_hash.trim() !== hash) {
          throw new MetabolismError(
            'idempotency_conflict',
            'la misma clave se usó con otro contenido',
            409,
          );
        }
        if (row.status === 'committed' && row.result !== null) {
          const clock = await this.#clockInTx(client, worldId, nowMs);
          const lifeRow = await this.#loadForUpdate(client, worldId, characterId, nowMs);
          const { advanced, version } = await this.#advanceAndWrite(
            client,
            worldId,
            characterId,
            lifeRow,
            nowMs,
            clock,
          );
          const life = this.#viewFrom(lifeRow, advanced, version);
          const worldTimeMs = characterWorldTimeAt(clock, nowMs, {
            siesta: advanced.siesta,
            timeOffsetMs: advanced.timeOffsetMs,
            siestaWorldStartMs: advanced.siestaWorldStartMs,
          });
          const inventory = await listInventoryWithFood(client, worldId, characterId);
          await client.query('COMMIT');
          return {
            life,
            worldTimeMs,
            inventory,
            consumed: { ...row.result.consumed, replayed: true },
          };
        }
        throw new MetabolismError('consumption_in_progress', 'consumo en curso', 409);
      }

      const food = await client.query<FoodRow>(
        `SELECT fe.satiety_per_unit, fe.energy_per_unit, fe.description,
                p.display_name, p.active
           FROM game_food_effect fe
           JOIN economy_state_product p
             ON p.world_id = fe.world_id AND p.product_id = fe.product_id
          WHERE fe.world_id = $1 AND fe.product_id = $2`,
        [worldId, input.productId],
      );
      const definition = food.rows[0];
      if (definition === undefined) {
        throw new MetabolismError(
          'product_not_edible',
          'el producto no tiene propiedades alimenticias definidas',
          409,
        );
      }
      if (!definition.active) {
        throw new MetabolismError('product_inactive', 'el producto no está activo', 409);
      }

      const clock = await this.#clockInTx(client, worldId, nowMs);
      const row = await this.#loadForUpdate(client, worldId, characterId, nowMs);
      const { advanced, version } = await this.#advanceAndWrite(
        client,
        worldId,
        characterId,
        row,
        nowMs,
        clock,
      );

      const consumed = await client.query<{ units: string }>(
        `UPDATE economy_inventory
            SET units = units - $5, version = version + 1, updated_at = now()
          WHERE world_id = $1 AND owner_kind = 'character' AND owner_id = $2
            AND product_id = $3 AND units >= $4
          RETURNING units`,
        [worldId, characterId, input.productId, units, units],
      );
      if (consumed.rowCount === 0) {
        throw new MetabolismError('inventory_insufficient', 'no posees suficientes unidades', 409);
      }

      const before = advanced.state;
      const effect = foodEffectForUnits(
        {
          satietyPerUnit: Number(definition.satiety_per_unit),
          energyPerUnit: Number(definition.energy_per_unit),
        },
        units,
      );
      const after = applyFoodEffect(before, effect);
      const next: AdvancedLife = {
        state: after,
        siesta: advanced.siesta,
        siestaWorldStartMs: advanced.siestaWorldStartMs,
        timeOffsetMs: advanced.timeOffsetMs,
        lastAppliedMs: advanced.lastAppliedMs,
        changed: true,
      };
      // `#advanceAndWrite` pudo haber incrementado la versión; se usa la
      // versión devuelta para que el efecto del alimento no sea un no-op.
      await this.#write(client, worldId, characterId, next, String(version));

      const life = this.#viewFrom(row, next, version + 1);
      const worldTimeMs = characterWorldTimeAt(clock, nowMs, {
        siesta: next.siesta,
        timeOffsetMs: next.timeOffsetMs,
        siestaWorldStartMs: next.siestaWorldStartMs,
      });
      const inventory = await listInventoryWithFood(client, worldId, characterId);
      const result: EatResult = {
        life,
        worldTimeMs,
        inventory,
        consumed: {
          productId: input.productId,
          units,
          satietyDelta: round(after.hunger - before.hunger),
          energyDelta: round(after.energy - before.energy),
          replayed: false,
        },
      };

      await insertAudit(client, {
        worldId,
        actorId: characterId,
        actorKind: 'player',
        action: 'game.life.eat',
        subject: input.productId,
        details: {
          productId: input.productId,
          units,
          satietyBefore: round(before.hunger),
          satietyAfter: round(after.hunger),
          energyBefore: round(before.energy),
          energyAfter: round(after.energy),
          idempotencyKey,
        },
        correlationId: idempotencyKey,
      });

      await client.query(
        `UPDATE game_food_consumption
            SET status = 'committed', satiety_before = $4, satiety_after = $5,
                energy_before = $6, energy_after = $7, result = $8::jsonb,
                committed_at = now()
          WHERE world_id = $1 AND character_id = $2 AND idempotency_key = $3`,
        [
          worldId,
          characterId,
          idempotencyKey,
          before.hunger.toFixed(3),
          after.hunger.toFixed(3),
          before.energy.toFixed(3),
          after.energy.toFixed(3),
          JSON.stringify(result),
        ],
      );
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Siembra el catálogo alimenticio base del mundo. Solo inserta efectos para
   * productos que ya existan en el catálogo estatal; es idempotente.
   */
  async ensureFoodCatalog(worldId: string): Promise<number> {
    const result = await this.#pool.query(
      `INSERT INTO game_food_effect(world_id,product_id,satiety_per_unit,energy_per_unit,description,test_only)
       SELECT p.world_id,d.product_id,d.satiety,d.energy,d.description,false
       FROM economy_state_product p JOIN game_food_default d USING(product_id)
       WHERE p.world_id = $1 ON CONFLICT DO NOTHING`,
      [worldId],
    );
    return result.rowCount ?? 0;
  }

  /**
   * Crea filas de vida para todos los personajes del mundo que aún no tengan.
   * Permite que el trabajador procese también a quien nunca abrió la app.
   */
  async ensureLifeRows(worldId: string, nowMs: number): Promise<number> {
    const result = await this.#pool.query(
      `INSERT INTO game_character_life (world_id, character_id, last_applied_ms)
       SELECT world_id, character_id, $2 FROM character WHERE world_id = $1
       ON CONFLICT (world_id, character_id) DO NOTHING`,
      [worldId, nowMs],
    );
    return result.rowCount ?? 0;
  }

  /**
   * Avanza el metabolismo de un lote de personajes atrasados. No depende de que
   * el jugador esté conectado. Usa `last_applied_ms` como punto de control y
   * `FOR UPDATE SKIP LOCKED` para que dos trabajadores no procesen la misma fila.
   */
  async processMetabolism(
    worldId: string,
    nowMs: number,
    options: MetabolismOptions = {},
  ): Promise<MetabolismReport> {
    const batchSize = clampBatch(options.batchSize);
    const minAgeMs = Math.max(0, Math.trunc(options.minAgeMs ?? 0));
    const rates = options.rates ?? this.#rates;
    const client = await this.#pool.connect();
    let scanned = 0;
    let processed = 0;
    let skipped = 0;
    let errors = 0;
    let lagMs = 0;
    try {
      const clock = await this.#clockInTx(client, worldId, nowMs);
      const candidates = await client.query<{ character_id: string }>(
        `SELECT character_id FROM game_character_life
          WHERE world_id = $1 AND last_applied_ms < $2
          ORDER BY last_applied_ms ASC
          LIMIT $3`,
        [worldId, nowMs - minAgeMs, batchSize],
      );
      scanned = candidates.rowCount ?? 0;
      for (const candidate of candidates.rows) {
        try {
          await client.query('BEGIN');
          const result = await client.query<LifeDbRow>(`${SELECT_LIFE} FOR UPDATE SKIP LOCKED`, [
            worldId,
            candidate.character_id,
          ]);
          const row = result.rows[0];
          if (row === undefined) {
            await client.query('ROLLBACK');
            skipped += 1;
            continue;
          }
          if (Number(row.last_applied_ms) >= nowMs - minAgeMs) {
            await client.query('ROLLBACK');
            skipped += 1;
            continue;
          }
          const lag = Math.max(0, nowMs - Number(row.last_applied_ms));
          const { advanced } = await this.#advanceAndWrite(
            client,
            worldId,
            candidate.character_id,
            row,
            nowMs,
            clock,
            rates,
          );
          await client.query('COMMIT');
          if (advanced.changed) {
            processed += 1;
            lagMs = Math.max(lagMs, lag);
          } else {
            skipped += 1;
          }
        } catch {
          await client.query('ROLLBACK').catch(() => undefined);
          errors += 1;
        }
      }
    } finally {
      client.release();
    }
    return { scanned, processed, skipped, errors, lagMs };
  }

  async #advanceAndWrite(
    client: PoolClient,
    worldId: string,
    characterId: string,
    row: LifeDbRow,
    nowMs: number,
    clock: ClockRow,
    rates: Partial<LifeRates> = this.#rates,
  ): Promise<{ advanced: AdvancedLife; version: number }> {
    const advanced = advanceLife(
      stateOf(row),
      siestaOf(row),
      Number(row.last_applied_ms),
      nowMs,
      Number(row.time_offset_ms),
      row.siesta_world_start_ms === null ? null : Number(row.siesta_world_start_ms),
      rates,
    );
    if (row.siesta_started_ms !== null && advanced.siesta === null) {
      advanced.timeOffsetMs += excludedWorldMs(row, clock, nowMs);
    }
    if (advanced.changed) {
      await this.#write(client, worldId, characterId, advanced, row.version);
      return { advanced, version: Number(row.version) + 1 };
    }
    return { advanced, version: Number(row.version) };
  }

  #viewFrom(row: LifeDbRow, advanced: AdvancedLife, version: number): LifeView {
    return toView({
      ...row,
      energy: advanced.state.energy.toFixed(3),
      hunger: advanced.state.hunger.toFixed(3),
      mood: deriveMood(advanced.state),
      siesta_started_ms: advanced.siesta === null ? null : String(advanced.siesta.startedAtMs),
      siesta_ends_ms: advanced.siesta === null ? null : String(advanced.siesta.endsAtMs),
      siesta_world_start_ms:
        advanced.siestaWorldStartMs === null ? null : String(advanced.siestaWorldStartMs),
      time_offset_ms: String(advanced.timeOffsetMs),
      last_applied_ms: String(advanced.lastAppliedMs),
      version: String(version),
    });
  }

  async #loadForUpdate(
    client: PoolClient,
    worldId: string,
    characterId: string,
    nowMs: number,
  ): Promise<LifeDbRow> {
    await client.query(
      `INSERT INTO game_character_life (world_id, character_id, last_applied_ms)
       VALUES ($1, $2, $3)
       ON CONFLICT (world_id, character_id) DO NOTHING`,
      [worldId, characterId, nowMs],
    );
    const result = await client.query<LifeDbRow>(`${SELECT_LIFE} FOR UPDATE`, [
      worldId,
      characterId,
    ]);
    const row = result.rows[0];
    if (row === undefined) throw new Error('estado de vida no disponible');
    return row;
  }

  async #clockInTx(client: PoolClient, worldId: string, nowMs: number): Promise<ClockRow> {
    await client.query(
      `INSERT INTO game_world_clock (world_id, epoch_ms, last_real_ms, tick_ms)
       VALUES ($1, $2, $2, 60000)
       ON CONFLICT (world_id) DO NOTHING`,
      [worldId, nowMs],
    );
    const result = await client.query<{
      epoch_ms: string;
      last_real_ms: string;
      tick_ms: string;
      paused_at_ms: string | null;
      pause_reason: string | null;
      version: string;
    }>(
      `SELECT epoch_ms, last_real_ms, tick_ms, paused_at_ms, pause_reason, version
         FROM game_world_clock WHERE world_id = $1`,
      [worldId],
    );
    const row = result.rows[0];
    if (row === undefined) throw new Error('reloj del mundo no disponible');
    return {
      worldId,
      epochMs: Number(row.epoch_ms),
      lastRealMs: Number(row.last_real_ms),
      tickMs: Number(row.tick_ms),
      pausedAtMs: row.paused_at_ms === null ? null : Number(row.paused_at_ms),
      pauseReason: row.pause_reason,
      version: Number(row.version),
    };
  }

  async #write(
    client: PoolClient,
    worldId: string,
    characterId: string,
    advanced: AdvancedLife,
    version: string,
  ): Promise<void> {
    const result = await client.query(
      `UPDATE game_character_life
          SET energy = $3, hunger = $4, mood = $5,
              siesta_started_ms = $6, siesta_ends_ms = $7,
              siesta_world_start_ms = $8, time_offset_ms = $9,
              last_applied_ms = $10, version = version + 1, updated_at = now()
        WHERE world_id = $1 AND character_id = $2 AND version = $11`,
      [
        worldId,
        characterId,
        advanced.state.energy.toFixed(3),
        advanced.state.hunger.toFixed(3),
        deriveMood(advanced.state),
        advanced.siesta === null ? null : advanced.siesta.startedAtMs,
        advanced.siesta === null ? null : advanced.siesta.endsAtMs,
        advanced.siestaWorldStartMs,
        advanced.timeOffsetMs,
        advanced.lastAppliedMs,
        version,
      ],
    );
    if (result.rowCount !== 1) {
      throw new Error('conflicto de versión al escribir la vida del personaje');
    }
  }
}

function excludedWorldMs(row: LifeDbRow, clock: ClockRow, nowMs: number): number {
  if (row.siesta_world_start_ms === null) return 0;
  const start = Number(row.siesta_world_start_ms);
  return Math.min(SIESTA_DURATION_MS, Math.max(0, worldTimeAt(clock, nowMs) - start));
}

export { MAX_STAT, SIESTA_DURATION_MS, clampStat };
