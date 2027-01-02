import { describe, expect, it } from 'vitest';
import {
  NPC_BOND_POLICY_V1,
  applyBondBatch,
  applySocialEvent,
  bondLevel,
  bondSignal,
  createBond,
  type SocialEvent,
} from '../src/index.js';

const NOW = Date.UTC(2026, 11, 25, 12, 0, 0);
const DAY = 86_400_000;

function event(overrides: Partial<SocialEvent> = {}): SocialEvent {
  return {
    eventId: 'ev-1',
    kind: 'favor',
    occurredAtMs: NOW,
    verified: true,
    ...overrides,
  };
}

describe('vínculos sociales', () => {
  it('solo los hechos verificados modifican el vínculo', () => {
    const bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    const unverified = applySocialEvent(bond, event({ verified: false }));
    expect(unverified).toEqual(bond);
  });

  it('una ayuda sube familiaridad y confianza', () => {
    const bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    const next = applySocialEvent(bond, event());
    expect(next.familiarity).toBeGreaterThan(0);
    expect(next.trust).toBeGreaterThan(0);
    expect(next.meetings).toBe(0);
  });

  it('los eventos repetidos son idempotentes', () => {
    const bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    const once = applySocialEvent(bond, event());
    const twice = applySocialEvent(once, event());
    expect(twice).toEqual(once);
  });

  it('limita la ganancia positiva diaria para evitar farming', () => {
    let bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    for (let index = 0; index < 40; index += 1) {
      bond = applySocialEvent(bond, event({ eventId: `ev-${index}`, occurredAtMs: NOW + index }));
    }
    expect(bond.dailyPositiveGain).toBeLessThanOrEqual(NPC_BOND_POLICY_V1.maxDailyPositiveGain);
    expect(bond.familiarity).toBeLessThan(20);
  });

  it('al cambiar el día se renueva el presupuesto y decae el conflicto', () => {
    let bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    bond = applySocialEvent(bond, event({ kind: 'conflict', occurredAtMs: NOW }));
    expect(bond.conflict).toBeGreaterThan(0);
    const nextDay = applySocialEvent(
      bond,
      event({ eventId: 'ev-next', kind: 'conversation', occurredAtMs: NOW + DAY }),
    );
    expect(nextDay.dailyPositiveGain).toBeLessThanOrEqual(NPC_BOND_POLICY_V1.maxDailyPositiveGain);
    expect(nextDay.conflict).toBeLessThan(bond.conflict);
  });

  it('el conflicto alto limita la familiaridad', () => {
    let bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    bond = applySocialEvent(bond, event({ kind: 'conflict', eventId: 'c1', occurredAtMs: NOW }));
    bond = applySocialEvent(
      bond,
      event({ kind: 'conflict', eventId: 'c2', occurredAtMs: NOW + 1 }),
    );
    const before = bond.familiarity;
    bond = applySocialEvent(
      bond,
      event({ kind: 'favor', eventId: 'f1', occurredAtMs: NOW + 2, verified: true }),
    );
    expect(bond.familiarity).toBeGreaterThanOrEqual(before);
    expect(bond.familiarity).toBeLessThanOrEqual(100 - bond.conflict);
  });

  it('un lote se aplica en orden estable y repetirlo no duplica', () => {
    const bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    const events: SocialEvent[] = [
      event({ eventId: 'b', kind: 'conversation', occurredAtMs: NOW + 2 }),
      event({ eventId: 'a', kind: 'meeting', occurredAtMs: NOW + 1 }),
      event({ eventId: 'c', kind: 'promise_kept', occurredAtMs: NOW + 3 }),
    ];
    const once = applyBondBatch(bond, events);
    const twice = applyBondBatch(once, events);
    expect(twice).toEqual(once);
    expect(once.meetings).toBe(1);
    expect(once.trust).toBeGreaterThan(0);
  });

  it('deriva niveles explicables sin conceder permisos', () => {
    let bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    expect(bondLevel(bond)).toBe('desconocido');
    bond = applySocialEvent(bond, event({ kind: 'meeting' }));
    expect(bondLevel(bond)).toBe('de_vista');
    expect(bondLevel({ ...bond, familiarity: 25, meetings: 3 })).toBe('conocido');
    expect(bondLevel({ ...bond, familiarity: 50, meetings: 5 })).toBe('cercano');
    expect(bondLevel({ ...bond, familiarity: 80, meetings: 9 })).toBe('confianza');
    const signal = bondSignal(bond);
    expect(signal.familiarity).toBe(bond.familiarity);
    expect(signal.meetings).toBe(1);
  });

  it('rechaza eventos anteriores al último aplicado', () => {
    const bond = createBond('npc-marta-bodega', 'player-ana', NOW);
    const next = applySocialEvent(bond, event({ occurredAtMs: NOW - 1 }));
    expect(next).toEqual(bond);
  });
});
