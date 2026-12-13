import type { ApiClient, ApiResult } from '../api/client';
import { apiClient } from '../api/defaultClient';
import { asRecord, readBoolean, readNumber, readString } from '../api/validation';

export interface Siesta {
  readonly startedAtMs: number;
  readonly endsAtMs: number;
}

/** Forma de `GET /worlds/:id/players/me/life` (doc FRONTEND_CONTRACT §5). */
export interface LifeSnapshot {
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
  readonly worldTimeMs: number;
}

export interface WalletBalances {
  readonly CUP: number;
  readonly NEM: number;
  readonly 'CUP-R': number;
}

/** Forma de `GET /worlds/:id/economy/me`. Importes en unidades menores. */
export interface WalletView {
  readonly worldId: string;
  readonly characterId: string;
  readonly balances: WalletBalances;
}

/** Forma de `GET /worlds/:id/world-clock`. */
export interface WorldClockView {
  readonly worldId: string;
  readonly worldTimeMs: number;
  readonly tick: number;
  readonly tickMs: number;
  readonly paused: boolean;
  readonly pausedAtMs: number | null;
  readonly pauseReason: string | null;
  readonly version: number;
}

export interface PlayerStatusLoad {
  readonly life: ApiResult<LifeSnapshot>;
  readonly wallet: ApiResult<WalletView>;
  readonly clock: ApiResult<WorldClockView>;
}

export interface PlayerStatusApi {
  load(worldId: string, signal: AbortSignal): Promise<PlayerStatusLoad>;
}

function parseSiesta(value: unknown): Siesta | null {
  if (value === null) {
    return null;
  }
  const source = asRecord(value, 'life.siesta');
  return {
    startedAtMs: readNumber(source, 'startedAtMs', 'life.siesta'),
    endsAtMs: readNumber(source, 'endsAtMs', 'life.siesta'),
  };
}

export function parseLife(body: unknown): LifeSnapshot {
  const source = asRecord(body, 'life');
  return {
    worldId: readString(source, 'worldId', 'life'),
    characterId: readString(source, 'characterId', 'life'),
    energy: readNumber(source, 'energy', 'life'),
    hunger: readNumber(source, 'hunger', 'life'),
    mood: readString(source, 'mood', 'life'),
    siesta: parseSiesta(source['siesta']),
    timeOffsetMs: readNumber(source, 'timeOffsetMs', 'life'),
    siestaWorldStartMs:
      source['siestaWorldStartMs'] === null
        ? null
        : readNumber(source, 'siestaWorldStartMs', 'life'),
    version: readNumber(source, 'version', 'life'),
    updatedAtMs: readNumber(source, 'updatedAtMs', 'life'),
    worldTimeMs: readNumber(source, 'worldTimeMs', 'life'),
  };
}

export function parseWallet(body: unknown): WalletView {
  const source = asRecord(body, 'wallet');
  const balances = asRecord(source['balances'], 'wallet.balances');
  return {
    worldId: readString(source, 'worldId', 'wallet'),
    characterId: readString(source, 'characterId', 'wallet'),
    balances: {
      CUP: readNumber(balances, 'CUP', 'wallet.balances'),
      NEM: readNumber(balances, 'NEM', 'wallet.balances'),
      'CUP-R': readNumber(balances, 'CUP-R', 'wallet.balances'),
    },
  };
}

export function parseWorldClock(body: unknown): WorldClockView {
  const source = asRecord(body, 'clock');
  return {
    worldId: readString(source, 'worldId', 'clock'),
    worldTimeMs: readNumber(source, 'worldTimeMs', 'clock'),
    tick: readNumber(source, 'tick', 'clock'),
    tickMs: readNumber(source, 'tickMs', 'clock'),
    paused: readBoolean(source, 'paused', 'clock'),
    pausedAtMs: source['pausedAtMs'] === null ? null : readNumber(source, 'pausedAtMs', 'clock'),
    pauseReason: source['pauseReason'] === null ? null : readString(source, 'pauseReason', 'clock'),
    version: readNumber(source, 'version', 'clock'),
  };
}

export class HttpPlayerStatusApi implements PlayerStatusApi {
  readonly #client: ApiClient;

  constructor(client: ApiClient = apiClient) {
    this.#client = client;
  }

  async load(worldId: string, signal: AbortSignal): Promise<PlayerStatusLoad> {
    const base = `/worlds/${encodeURIComponent(worldId)}`;
    const [life, wallet, clock] = await Promise.all([
      this.#client.request<LifeSnapshot>(`${base}/players/me/life`, { signal, parse: parseLife }),
      this.#client.request<WalletView>(`${base}/economy/me`, { signal, parse: parseWallet }),
      this.#client.request<WorldClockView>(`${base}/world-clock`, {
        signal,
        parse: parseWorldClock,
      }),
    ]);
    return { life, wallet, clock };
  }
}
