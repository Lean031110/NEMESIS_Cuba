/**
 * Accesos a edificios e interiores.
 *
 * El servidor decide si un acceso es válido: existencia del edificio, distancia
 * al acceso, horario, autorización, interior disponible y punto de salida. El
 * cliente solo representa el resultado.
 */
import { distance } from '../geometry.js';
import type { InteriorPlan, Point, SettlementPackage } from '../types.js';

export interface AccessRequest {
  readonly buildingId: string;
  readonly actorPoint: Point;
  /** El servidor resuelve la autorización; aquí llega ya decidida. */
  readonly authorized: boolean;
  /** Minutos desde medianoche, reloj del servidor. */
  readonly minuteOfDay?: number;
  /** Radio máximo desde el acceso, en unidades de mundo. */
  readonly radius?: number;
}

export type AccessFailureReason =
  | 'unknown-building'
  | 'not-interactive'
  | 'too-far'
  | 'closed'
  | 'unauthorized'
  | 'missing-interior'
  | 'interior-mismatch';

export type AccessOutcome =
  | {
      readonly ok: true;
      readonly buildingId: string;
      readonly interiorId: string;
      readonly spawn: Point;
      readonly exit: Point;
    }
  | { readonly ok: false; readonly reason: AccessFailureReason };

function isOpen(hours: string | null, minuteOfDay: number): boolean {
  if (hours === null) return true;
  if (hours === '24h') return true;
  const match = /^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/.exec(hours);
  if (match === null) return true;
  const start = Number(match[1]) * 60 + Number(match[2]);
  const end = Number(match[3]) * 60 + Number(match[4]);
  if (end >= start) return minuteOfDay >= start && minuteOfDay < end;
  return minuteOfDay >= start || minuteOfDay < end;
}

export function interiorForBuilding(
  pkg: SettlementPackage,
  buildingId: string,
): InteriorPlan | null {
  return pkg.interiors.find((interior) => interior.buildingId === buildingId) ?? null;
}

export function validateBuildingAccess(
  pkg: SettlementPackage,
  request: AccessRequest,
): AccessOutcome {
  const building = pkg.buildings.find((item) => item.id === request.buildingId);
  if (building === undefined) return { ok: false, reason: 'unknown-building' };
  if (!building.interactive) return { ok: false, reason: 'not-interactive' };
  if (building.status !== 'open') return { ok: false, reason: 'closed' };
  const radius = request.radius ?? 30;
  if (distance(request.actorPoint, building.entrance) > radius) {
    return { ok: false, reason: 'too-far' };
  }
  if (!isOpen(building.hours, request.minuteOfDay ?? 12 * 60)) {
    return { ok: false, reason: 'closed' };
  }
  if (building.category === 'residential' && !request.authorized) {
    return { ok: false, reason: 'unauthorized' };
  }
  const interior = interiorForBuilding(pkg, building.id);
  if (building.interiorId === null || interior === null) {
    return { ok: false, reason: 'missing-interior' };
  }
  if (interior.id !== building.interiorId) {
    return { ok: false, reason: 'interior-mismatch' };
  }
  return {
    ok: true,
    buildingId: building.id,
    interiorId: interior.id,
    spawn: interior.spawn,
    exit: interior.exit,
  };
}

export type ExitOutcome =
  | { readonly ok: true; readonly point: Point; readonly buildingId: string }
  | {
      readonly ok: false;
      readonly reason: 'unknown-interior' | 'missing-building' | 'missing-exit';
    };

/** Salida de un interior: devuelve el acceso exterior del edificio. */
export function validateInteriorExit(pkg: SettlementPackage, interiorId: string): ExitOutcome {
  const interior = pkg.interiors.find((item) => item.id === interiorId);
  if (interior === undefined) return { ok: false, reason: 'unknown-interior' };
  const building = pkg.buildings.find((item) => item.id === interior.buildingId);
  if (building === undefined) return { ok: false, reason: 'missing-building' };
  const exteriorDoor = interior.doors.find((door) => door.connectsTo === 'exterior');
  if (exteriorDoor === undefined) return { ok: false, reason: 'missing-exit' };
  return { ok: true, point: building.entrance, buildingId: building.id };
}
