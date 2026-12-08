import type { PoolClient } from 'pg';

export interface PolicyGateInput {
  readonly worldId: string;
  readonly scope: string;
  readonly context: Readonly<Record<string, unknown>>;
  readonly actorId: string;
  readonly operation: string;
  readonly correlationId?: string;
  readonly tick?: number;
}

/** Puerto que evalúa políticas dentro de la transacción económica. */
export interface PolicyGate {
  check(client: PoolClient, input: PolicyGateInput): Promise<void>;
}
