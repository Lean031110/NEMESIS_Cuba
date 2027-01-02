import type {
  SafetyAlert,
  SafetyEvidence,
  SafetySeverity,
  WorldSafetyPolicy,
  WorldSafetyReport,
  WorldSafetySnapshot,
} from './types.js';

export const WORLD_SAFETY_POLICY_V1: WorldSafetyPolicy = Object.freeze({
  version: 'world-safety-v1',
  workerStaleMs: 5 * 60_000,
  queueBacklogMs: 3 * 60_000,
  maxFailedJobs: 5,
  npcStaleTicks: 30,
  narrativeStaleMs: 24 * 60 * 60_000,
  narrativeGraceMs: 12 * 60 * 60_000,
  clockFutureSkewMs: 60_000,
});

function assertPolicy(policy: WorldSafetyPolicy): void {
  const positive = [
    policy.workerStaleMs,
    policy.queueBacklogMs,
    policy.npcStaleTicks,
    policy.narrativeStaleMs,
    policy.narrativeGraceMs,
    policy.clockFutureSkewMs,
  ];
  if (positive.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('la política de seguridad necesita umbrales positivos');
  }
  if (!Number.isSafeInteger(policy.maxFailedJobs) || policy.maxFailedJobs < 0) {
    throw new Error('maxFailedJobs inválido');
  }
}

function alert(
  code: string,
  severity: SafetySeverity,
  message: string,
  evidence: SafetyEvidence,
): SafetyAlert {
  return {
    code,
    severity,
    message,
    requiresHumanReview: severity !== 'info',
    evidence,
  };
}

/**
 * Evalúa señales operativas del mundo autónomo y produce alertas explicables.
 *
 * No sanciona, no bloquea y no modifica el estado. Una señal aislada solo pide
 * revisión humana; la gravedad se justifica con los datos de `evidence`.
 */
export function evaluateWorldSafety(
  snapshot: WorldSafetySnapshot,
  policy: WorldSafetyPolicy = WORLD_SAFETY_POLICY_V1,
): WorldSafetyReport {
  assertPolicy(policy);
  if (!Number.isSafeInteger(snapshot.nowTicks) || snapshot.nowTicks < 0) {
    throw new Error('nowTicks inválido');
  }
  if (!Number.isFinite(snapshot.nowMs) || snapshot.nowMs < 0) {
    throw new Error('nowMs inválido');
  }
  const alerts: SafetyAlert[] = [];
  let worldNowMs = snapshot.nowMs;

  if (snapshot.clock === null) {
    alerts.push(
      alert('world.clock.missing', 'critical', 'El mundo no tiene reloj persistido.', {
        worldIdPresent: false,
      }),
    );
  } else {
    const clock = snapshot.clock;
    worldNowMs = clock.epochMs + Math.max(0, snapshot.nowMs - clock.lastRealMs);
    const clockSkew = snapshot.nowMs - clock.lastRealMs;
    if (clockSkew < -policy.clockFutureSkewMs) {
      alerts.push(
        alert('world.clock.future', 'warning', 'El reloj persistido está en el futuro.', {
          skewMs: -clockSkew,
          thresholdMs: policy.clockFutureSkewMs,
        }),
      );
    }
    if (snapshot.worker.lastHeartbeatAtMs === null) {
      if (worldNowMs - clock.epochMs > policy.workerStaleMs) {
        alerts.push(
          alert('world.worker.unknown', 'warning', 'El mundo no registra un latido del worker.', {
            worldAgeMs: worldNowMs - clock.epochMs,
            thresholdMs: policy.workerStaleMs,
          }),
        );
      }
    } else {
      const workerAge = snapshot.nowMs - snapshot.worker.lastHeartbeatAtMs;
      if (workerAge > policy.workerStaleMs) {
        alerts.push(
          alert('world.worker.stalled', 'critical', 'El worker no avanza el mundo.', {
            workerAgeMs: workerAge,
            thresholdMs: policy.workerStaleMs,
            lastHeartbeatAtMs: snapshot.worker.lastHeartbeatAtMs,
            lastTick: snapshot.worker.lastTick,
          }),
        );
      }
    }
  }

  if (snapshot.queue.dead > 0) {
    alerts.push(
      alert('npc.queue.dead', 'critical', 'Hay trabajos NPC agotados sin completar.', {
        dead: snapshot.queue.dead,
      }),
    );
  }
  if (snapshot.queue.failed > policy.maxFailedJobs) {
    alerts.push(
      alert('npc.queue.failures', 'warning', 'Los fallos de simulación superan el umbral.', {
        failed: snapshot.queue.failed,
        threshold: policy.maxFailedJobs,
      }),
    );
  }
  if (
    snapshot.queue.pending > 0 &&
    snapshot.queue.oldestPendingMs !== null &&
    worldNowMs - snapshot.queue.oldestPendingMs > policy.queueBacklogMs
  ) {
    const ageMs = worldNowMs - snapshot.queue.oldestPendingMs;
    const severity: SafetySeverity = ageMs > policy.queueBacklogMs * 2 ? 'critical' : 'warning';
    alerts.push(
      alert('npc.queue.backlog', severity, 'La cola NPC acumula trabajo vencido.', {
        pending: snapshot.queue.pending,
        oldestAgeMs: ageMs,
        thresholdMs: policy.queueBacklogMs,
        cycleMs: snapshot.queue.cycleMs,
      }),
    );
  }

  if (
    snapshot.agents.active > 0 &&
    snapshot.nowTicks - snapshot.agents.maxLastSimulatedTick >= policy.npcStaleTicks
  ) {
    alerts.push(
      alert(
        'npc.simulation.stalled',
        'warning',
        'Ningún NPC se simula desde hace demasiado tiempo.',
        {
          active: snapshot.agents.active,
          maxLastSimulatedTick: snapshot.agents.maxLastSimulatedTick,
          tick: snapshot.nowTicks,
          staleTicks: policy.npcStaleTicks,
        },
      ),
    );
  }

  if (snapshot.clock !== null) {
    const narrativeAge =
      snapshot.narrative.lastBeatAtMs === null
        ? snapshot.nowMs - snapshot.clock.epochMs
        : snapshot.nowMs - snapshot.narrative.lastBeatAtMs;
    if (snapshot.narrative.lastBeatAtMs === null && narrativeAge > policy.narrativeGraceMs) {
      alerts.push(
        alert(
          'narrative.missing',
          'warning',
          'El mundo todavía no tiene ningún latido narrativo.',
          {
            ageMs: narrativeAge,
            graceMs: policy.narrativeGraceMs,
          },
        ),
      );
    } else if (snapshot.narrative.lastBeatAtMs !== null && narrativeAge > policy.narrativeStaleMs) {
      alerts.push(
        alert('narrative.stalled', 'warning', 'La narrativa no produce un latido reciente.', {
          ageMs: narrativeAge,
          thresholdMs: policy.narrativeStaleMs,
          lastBeatAtMs: snapshot.narrative.lastBeatAtMs,
        }),
      );
    }
  }

  const status = alerts.some((item) => item.severity === 'critical')
    ? 'critical'
    : alerts.some((item) => item.severity === 'warning')
      ? 'attention'
      : 'ok';
  return {
    policyVersion: policy.version,
    evaluatedAtMs: snapshot.nowMs,
    status,
    alerts,
  };
}
