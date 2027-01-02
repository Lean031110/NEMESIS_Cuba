/**
 * DTO compartidos de la vista del jugador (doc FRONTEND_CONTRACT §5).
 *
 * Son la forma pública que la API devuelve y que consume la web. No contienen
 * lógica ni validaciones de dominio: solo el contrato de campos. Los importes
 * van en unidades menores enteras.
 */
export type WalletBalances = {
  readonly CUP: number;
  readonly NEM: number;
  readonly 'CUP-R': number;
};

/** Forma de `GET /worlds/:id/economy/me`. */
export interface EconomyWalletView {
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
  readonly version: number;
}
