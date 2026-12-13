/**
 * Logística económica desacoplada de la geografía.
 *
 * Las rutas son abstractas (distancia lógica en km), no coordenadas reales.
 * El día que exista el mapa nacional, la distancia se sustituirá por la ruta
 * calculada sin cambiar el contrato del envío.
 */
import { createHash } from 'node:crypto';

export type TransportClass = 'general' | 'refrigerated' | 'bulk' | 'fragile' | 'hazardous';

export interface LogisticsPolicy {
  readonly speedKmPerTick: number;
  readonly freightPerUnitMinor: number;
  readonly freightPerKmMinor: number;
  readonly minFreightMinor: number;
  readonly baseLossBp: number;
  readonly maxLossBp: number;
  readonly coldSurchargeBp: number;
}

export interface ShipmentPlan {
  readonly distanceKm: number;
  readonly transitTicks: number;
  readonly arriveTick: number;
  readonly freightMinor: number;
  readonly lossBp: number;
}

export function planShipment(input: {
  readonly distanceKm: number;
  readonly units: number;
  readonly transportClass: TransportClass;
  readonly departTick: number;
  readonly policy: LogisticsPolicy;
}): ShipmentPlan {
  const distanceKm = Math.max(0, Math.trunc(input.distanceKm));
  const units = Math.max(0, Math.trunc(input.units));
  const speed = Math.max(1, input.policy.speedKmPerTick);
  const transitTicks = Math.max(1, Math.ceil(distanceKm / speed));
  const classFactor =
    input.transportClass === 'refrigerated'
      ? input.policy.coldSurchargeBp
      : input.transportClass === 'hazardous'
        ? Math.round(input.policy.coldSurchargeBp / 2)
        : 0;
  const rawFreight =
    units * input.policy.freightPerUnitMinor +
    distanceKm * input.policy.freightPerKmMinor +
    Math.round((units * input.policy.freightPerUnitMinor * classFactor) / 10_000);
  const freightMinor = Math.max(input.policy.minFreightMinor, Math.round(rawFreight));
  const lossBp = Math.min(
    input.policy.maxLossBp,
    input.policy.baseLossBp + Math.round(distanceKm / 10) + classFactor,
  );
  return {
    distanceKm,
    transitTicks,
    arriveTick: input.departTick + transitTicks,
    freightMinor,
    lossBp,
  };
}

/** Pérdida determinista por envío: misma semilla y versión, mismo resultado. */
export function shipmentLost(shipmentId: string, lossBp: number): boolean {
  const digest = createHash('sha256').update(`shipment-v1:${shipmentId}`, 'utf8').digest();
  const roll = digest.readUInt32BE(0) % 10_000;
  return roll < Math.max(0, Math.min(10_000, lossBp));
}

export function lostUnits(units: number, lossBp: number): number {
  return Math.floor((units * Math.max(0, Math.min(10_000, lossBp))) / 10_000);
}
