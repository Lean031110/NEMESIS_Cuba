export type SafetySeverity = 'info' | 'warning' | 'critical';

export interface SafetyClockSnapshot {
  readonly epochMs: number;
  readonly lastRealMs: number;
  readonly tickMs: number;
}

export interface SafetyQueueSnapshot {
  readonly pending: number;
  readonly processing: number;
  readonly failed: number;
  readonly dead: number;
  readonly oldestPendingMs: number | null;
  readonly cycleMs: number;
}

export interface SafetyAgentSnapshot {
  readonly active: number;
  readonly maxLastSimulatedTick: number;
  readonly minLastSimulatedTick: number;
}

export interface SafetyNarrativeSnapshot {
  readonly lastBeatAtMs: number | null;
}

export interface SafetyWorkerSnapshot {
  readonly lastHeartbeatAtMs: number | null;
  readonly lastTick: number | null;
}

export interface WorldSafetySnapshot {
  readonly nowTicks: number;
  readonly nowMs: number;
  readonly clock: SafetyClockSnapshot | null;
  readonly queue: SafetyQueueSnapshot;
  readonly agents: SafetyAgentSnapshot;
  readonly narrative: SafetyNarrativeSnapshot;
  readonly worker: SafetyWorkerSnapshot;
}

export interface WorldSafetyPolicy {
  readonly version: string;
  readonly workerStaleMs: number;
  readonly queueBacklogMs: number;
  readonly maxFailedJobs: number;
  readonly npcStaleTicks: number;
  readonly narrativeStaleMs: number;
  readonly narrativeGraceMs: number;
  readonly clockFutureSkewMs: number;
}

export interface SafetyEvidence {
  readonly [key: string]: string | number | boolean | null;
}

export interface SafetyAlert {
  readonly code: string;
  readonly severity: SafetySeverity;
  readonly message: string;
  readonly requiresHumanReview: boolean;
  readonly evidence: SafetyEvidence;
}

export interface WorldSafetyReport {
  readonly policyVersion: string;
  readonly evaluatedAtMs: number;
  readonly status: 'ok' | 'attention' | 'critical';
  readonly alerts: readonly SafetyAlert[];
}
