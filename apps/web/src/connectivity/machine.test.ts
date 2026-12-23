import { describe, expect, it } from 'vitest';
import {
  createInitialConnectivityState,
  hasMeaningfulChange,
  transitionConnectivity,
} from './machine';
import type { ConnectivityState } from './types';

const online = (state: ConnectivityState, at = 100): ConnectivityState =>
  transitionConnectivity(state, {
    type: 'probe_result',
    outcome: 'online',
    at,
    nextRetryAt: null,
    browserOffline: false,
    exhausted: false,
  });

describe('connectivity — máquina de estados', () => {
  it('empieza en checking sin avisos ni reintentos', () => {
    const state = createInitialConnectivityState(10);
    expect(state).toMatchObject({
      status: 'checking',
      failure: null,
      since: 10,
      attempt: 0,
      nextRetryAt: null,
      recovery: null,
      lastServerResponseAt: null,
      lastReadyAt: null,
    });
  });

  it('pasa de checking a online sin aviso de recuperación', () => {
    const state = online(createInitialConnectivityState(0), 50);
    expect(state.status).toBe('online');
    expect(state.recovery).toBeNull();
    expect(state.lastReadyAt).toBe(50);
    expect(state.lastServerResponseAt).toBe(50);
  });

  it('detecta la pérdida de red y vuelve online con aviso único de recuperación', () => {
    const offline = transitionConnectivity(online(createInitialConnectivityState(0)), {
      type: 'browser_offline',
      at: 200,
    });
    expect(offline.status).toBe('offline');
    expect(offline.failure).toBe('offline');

    const reconnecting = transitionConnectivity(offline, { type: 'browser_online', at: 300 });
    expect(reconnecting.status).toBe('reconnecting');
    expect(reconnecting.nextRetryAt).toBe(300);

    const recovered = online(reconnecting, 400);
    expect(recovered.status).toBe('online');
    expect(recovered.recovery).toEqual({ at: 400, previous: 'reconnecting' });

    // Una comprobación periódica posterior no duplica el aviso.
    const nextPeriodic = online(recovered, 500);
    expect(nextPeriodic.recovery).toEqual({ at: 400, previous: 'reconnecting' });

    const dismissed = transitionConnectivity(nextPeriodic, { type: 'recovery_dismissed' });
    expect(dismissed.recovery).toBeNull();
  });

  it('distingue API no preparada de dispositivo sin red', () => {
    const onlineState = online(createInitialConnectivityState(0), 10);
    const notReady = transitionConnectivity(onlineState, {
      type: 'probe_result',
      outcome: 'not_ready',
      at: 100,
      nextRetryAt: 1_100,
      browserOffline: false,
      exhausted: false,
    });
    expect(notReady.status).toBe('server_unavailable');
    expect(notReady.failure).toBe('not_ready');
    // El 503 es una respuesta real del servidor: actualiza el último contacto.
    expect(notReady.lastServerResponseAt).toBe(100);
    expect(notReady.recovery).toBeNull();

    const recovered = online(notReady, 1_200);
    expect(recovered.recovery).toEqual({ at: 1_200, previous: 'server_unavailable' });
  });

  it('un fallo de sonda con navegador sin red termina en offline', () => {
    const state = transitionConnectivity(online(createInitialConnectivityState(0)), {
      type: 'probe_result',
      outcome: 'unreachable',
      at: 80,
      nextRetryAt: 1_080,
      browserOffline: true,
      exhausted: false,
    });
    expect(state.status).toBe('offline');
    expect(state.failure).toBe('offline');
    expect(state.nextRetryAt).toBeNull();
  });

  it('mantiene reconnecting mientras quedan reintentos y pasa a server_unavailable al agotarlos', () => {
    let state: ConnectivityState = online(createInitialConnectivityState(0), 10);
    state = transitionConnectivity(state, { type: 'browser_offline', at: 20 });
    state = transitionConnectivity(state, { type: 'browser_online', at: 30 });
    const first = transitionConnectivity(state, {
      type: 'probe_result',
      outcome: 'unreachable',
      at: 40,
      nextRetryAt: 1_040,
      browserOffline: false,
      exhausted: false,
    });
    expect(first.status).toBe('reconnecting');
    expect(first.attempt).toBe(1);
    expect(first.nextRetryAt).toBe(1_040);

    const exhausted = transitionConnectivity(first, {
      type: 'probe_result',
      outcome: 'unreachable',
      at: 2_000,
      nextRetryAt: 18_000,
      browserOffline: false,
      exhausted: true,
    });
    expect(exhausted.status).toBe('server_unavailable');
    expect(exhausted.failure).toBe('unreachable');
    expect(exhausted.attempt).toBe(2);
  });

  it('registra fallos de transporte en online sin confundir respuestas 4xx', () => {
    let state = online(createInitialConnectivityState(0), 10);
    state = transitionConnectivity(state, { type: 'server_contact', at: 20 });
    expect(state.status).toBe('online');
    expect(state.lastServerResponseAt).toBe(20);

    const failed = transitionConnectivity(state, {
      type: 'server_failure',
      failure: 'unreachable',
      at: 30,
      nextRetryAt: 1_030,
    });
    expect(failed.status).toBe('server_unavailable');
    expect(failed.failure).toBe('unreachable');

    // El mismo fallo repetido no crea un objeto nuevo ni avisos extra.
    const same = transitionConnectivity(failed, {
      type: 'server_failure',
      failure: 'unreachable',
      at: 40,
      nextRetryAt: 2_030,
    });
    expect(same).toBe(failed);
  });

  it('evita cambios innecesarios y cambios de referencia sin aviso visible', () => {
    const state = online(createInitialConnectivityState(0), 10);
    const unchanged = transitionConnectivity(state, { type: 'browser_online', at: 20 });
    expect(unchanged).toBe(state);
    expect(transitionConnectivity(state, { type: 'recovery_dismissed' })).toBe(state);

    const silent = transitionConnectivity(state, { type: 'server_contact', at: 99 });
    expect(silent).not.toBe(state);
    expect(hasMeaningfulChange(state, silent)).toBe(false);
    expect(silent.lastServerResponseAt).toBe(99);

    const periodic = online(silent, 500);
    expect(hasMeaningfulChange(silent, periodic)).toBe(false);
  });

  it('permite reintentar manualmente desde offline o server_unavailable', () => {
    const offline = transitionConnectivity(online(createInitialConnectivityState(0)), {
      type: 'browser_offline',
      at: 10,
    });
    const retrying = transitionConnectivity(offline, { type: 'retry_requested', at: 20 });
    expect(retrying.status).toBe('reconnecting');
    expect(retrying.recovery).toBeNull();
    expect(retrying.nextRetryAt).toBe(20);
  });
});
