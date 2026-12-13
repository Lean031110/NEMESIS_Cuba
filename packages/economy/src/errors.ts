/**
 * Errores de dominio de la economía, con códigos estables (doc 45 §3).
 *
 * Ningún error expone detalles internos: el mensaje es para logs del servidor;
 * al cliente viaja el `code` y el contexto mínimo que el contrato declara.
 */

export type EconomyErrorCode =
  | 'account_not_found'
  | 'currency_mismatch'
  | 'journal_not_balanced'
  | 'journal_empty'
  | 'journal_mixed_currency'
  | 'insufficient_funds'
  | 'negative_balance_forbidden'
  | 'invalid_amount'
  | 'invalid_units'
  | 'invalid_price'
  | 'invalid_idempotency_key'
  | 'idempotency_conflict'
  | 'transfer_to_self'
  | 'transfer_limit_exceeded'
  | 'transfer_amount_out_of_range'
  | 'product_not_found'
  | 'product_inactive'
  | 'stock_exceeded'
  | 'buyer_limit_exceeded'
  | 'conversion_not_posted'
  | 'cadeca_disabled'
  | 'cadeca_amount_out_of_range'
  | 'cadeca_daily_cap_exceeded'
  | 'cadeca_no_reverse_path'
  | 'cadeca_rate_expired'
  | 'listing_not_found'
  | 'listing_not_active'
  | 'listing_not_owned'
  | 'listing_price_out_of_band'
  | 'listing_limit_exceeded'
  | 'inventory_insufficient'
  | 'housing_parties_invalid'
  | 'housing_price_out_of_range'
  | 'rule_set_not_found'
  | 'rule_set_mismatch'
  | 'world_not_bootstrapped'
  | 'bootstrap_corrupt'
  | 'adjustment_reason_required'
  | 'policy_denied'
  | 'policy_gate_unavailable';

export class EconomyError extends Error {
  readonly code: EconomyErrorCode;
  readonly status: number;

  constructor(code: EconomyErrorCode, message: string, status = 422) {
    super(message);
    this.name = 'EconomyError';
    this.code = code;
    this.status = status;
  }
}

export function isEconomyError(value: unknown): value is EconomyError {
  return value instanceof EconomyError;
}
