import type { ApiClient, ApiResult } from '../api/client';
import { apiClient } from '../api/defaultClient';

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

export class HttpPlayerStatusApi implements PlayerStatusApi {
  readonly #client: ApiClient;

  constructor(client: ApiClient = apiClient) {
    this.#client = client;
  }

  async load(worldId: string, signal: AbortSignal): Promise<PlayerStatusLoad> {
    const base = `/worlds/${encodeURIComponent(worldId)}`;
    const [life, wallet, clock] = await Promise.all([
      this.#client.request<LifeSnapshot>(`${base}/players/me/life`, { signal }),
      this.#client.request<WalletView>(`${base}/economy/me`, { signal }),
      this.#client.request<WorldClockView>(`${base}/world-clock`, { signal }),
    ]);
    return { life, wallet, clock };
  }
}
