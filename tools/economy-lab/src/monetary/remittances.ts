/**
 * Remesas virtuales: un sobre por hogar y ciclo, ventana absoluta de 30 minutos,
 * sin acumulación y con presupuesto externo finito.
 *
 * Convención temporal explícita: un ciclo `c` empieza en `c * cycleMinutes` y su
 * ventana de recogida es el intervalo semiabierto
 * `[inicio, inicio + windowMinutes)`. Fuera de esa ventana no se evalúa la
 * probabilidad de recogida. La clave de idempotencia es (hogar, ciclo), no una
 * única marca del último ciclo: un día puede contener varios ciclos y cada uno
 * se registra por separado.
 */

export interface RemittanceState {
  cycleIndex: number;
  issuedAtMinute: number;
  expiresAtMinute: number;
  budgetRemaining: number;
  claimedThisCycle: number;
  rejectedDuplicates: number;
  missedWindows: number;
  expiredUnclaimed: number;
  totalPaid: number;
  budgetExhausted: boolean;
}

export function createRemittances(budgetCup: number): RemittanceState {
  if (!Number.isSafeInteger(budgetCup) || budgetCup < 0)
    throw new RangeError('presupuesto de remesas inválido');
  return {
    cycleIndex: 0,
    issuedAtMinute: 0,
    expiresAtMinute: 0,
    budgetRemaining: budgetCup,
    claimedThisCycle: 0,
    rejectedDuplicates: 0,
    missedWindows: 0,
    expiredUnclaimed: 0,
    totalPaid: 0,
    budgetExhausted: false,
  };
}

export function cycleIndexAt(minute: number, cycleMinutes: number): number {
  if (!Number.isInteger(cycleMinutes) || cycleMinutes <= 0) throw new RangeError('ciclo inválido');
  if (!Number.isInteger(minute) || minute < 0) throw new RangeError('minuto inválido');
  return Math.floor(minute / cycleMinutes);
}

export interface ClaimWindow {
  readonly cycle: number;
  readonly startMinute: number;
  readonly endMinute: number;
  /** Minuto determinista dentro de la ventana en el que se evalúa la recogida. */
  readonly claimMinute: number;
}

/**
 * Ventanas de recogida que empiezan dentro de `[startMinute, endMinute)`.
 * Never inventa ventanas a caballo entre días: si el inicio cae fuera del rango,
 * el ciclo se evalúa en el día al que pertenece su inicio.
 */
export function claimWindows(
  startMinute: number,
  endMinute: number,
  cycleMinutes: number,
  windowMinutes: number,
): ClaimWindow[] {
  if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || endMinute <= startMinute) {
    throw new RangeError('rango de minutos inválido');
  }
  if (!Number.isInteger(cycleMinutes) || cycleMinutes <= 0) throw new RangeError('ciclo inválido');
  if (!Number.isInteger(windowMinutes) || windowMinutes <= 0 || windowMinutes > cycleMinutes) {
    throw new RangeError('ventana inválida');
  }
  const windows: ClaimWindow[] = [];
  const firstCycle = Math.ceil(startMinute / cycleMinutes);
  for (let cycle = firstCycle; cycle * cycleMinutes < endMinute; cycle += 1) {
    const start = cycle * cycleMinutes;
    if (start < startMinute) continue;
    windows.push({
      cycle,
      startMinute: start,
      endMinute: start + windowMinutes,
      claimMinute: start + windowMinutes - 1,
    });
  }
  return windows;
}

export interface ClaimDecision {
  readonly granted: boolean;
  readonly amount: number;
  readonly reason?: 'duplicate_cycle' | 'outside_window' | 'budget_exhausted' | 'inactive';
}

export interface ClaimInput {
  readonly state: RemittanceState;
  readonly minute: number;
  readonly windowMinutes: number;
  readonly amount: number;
  readonly householdLastCycle: number;
  readonly currentCycle: number;
  readonly budgetAvailable: number;
  readonly active: boolean;
}

/**
 * Resuelve una recogida en un instante concreto. `budgetAvailable` es el saldo
 * real de la cuenta externa; nunca se acredita más de lo presupuestado.
 */
export function claimRemittance(input: ClaimInput): ClaimDecision {
  if (!input.active) return { granted: false, amount: 0, reason: 'inactive' };
  if (input.householdLastCycle === input.currentCycle) {
    return { granted: false, amount: 0, reason: 'duplicate_cycle' };
  }
  const withinWindow =
    input.minute >= input.state.issuedAtMinute && input.minute < input.state.expiresAtMinute;
  if (!withinWindow) return { granted: false, amount: 0, reason: 'outside_window' };
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    return { granted: false, amount: 0, reason: 'budget_exhausted' };
  }
  if (input.budgetAvailable < input.amount)
    return { granted: false, amount: 0, reason: 'budget_exhausted' };
  void input.windowMinutes;
  return { granted: true, amount: input.amount };
}

/** Cierra una ventana: lo no recogido se pierde, no se acumula. */
export function closeWindow(state: RemittanceState, eligibleUnclaimed: number): void {
  state.expiredUnclaimed += Math.max(0, Math.floor(eligibleUnclaimed));
  state.claimedThisCycle = 0;
}

export function openCycle(
  state: RemittanceState,
  cycleIndex: number,
  issuedAtMinute: number,
  windowMinutes: number,
): void {
  if (!Number.isInteger(cycleIndex) || cycleIndex < 0) throw new RangeError('ciclo inválido');
  if (!Number.isInteger(windowMinutes) || windowMinutes <= 0)
    throw new RangeError('ventana inválida');
  state.cycleIndex = cycleIndex;
  state.issuedAtMinute = issuedAtMinute;
  state.expiresAtMinute = issuedAtMinute + windowMinutes;
  state.claimedThisCycle = 0;
}

/** Remesa efectiva con multiplicador de escenario, acotada al presupuesto. */
export function effectiveRemittance(
  amount: number,
  multiplierBp: number,
  budgetRemaining: number,
): number {
  if (!Number.isSafeInteger(amount) || amount < 0)
    throw new RangeError('importe de remesa inválido');
  if (!Number.isInteger(multiplierBp) || multiplierBp < 0)
    throw new RangeError('multiplicador inválido');
  const scaled = Math.floor((amount * multiplierBp) / 10_000);
  return Math.min(scaled, Math.max(0, budgetRemaining));
}

/**
 * Clave de idempotencia: hogar + ciclo. Se expone para que el motor mantenga el
 * registro exacto de reclamaciones y no dependa de una sola marca por hogar.
 */
export function remittanceKey(householdId: number, cycle: number): string {
  return `${householdId}:${cycle}`;
}
