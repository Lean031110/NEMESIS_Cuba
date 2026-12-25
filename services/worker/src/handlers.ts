/**
 * Handlers reales del worker y transporte de salida.
 *
 * Los handlers se ejecutan **dentro** de la transacción que abre el runtime:
 * si lanzan, no queda estado, evento ni mensaje de outbox a medias. Son
 * deterministas: el azar sale del stream de RNG persistido del mundo.
 */
import type { HandlerMap, JsonValue, OutboxMessage } from '@nemesis/runtime';
import { createEconomyCycleHandlers } from './economy.js';

export interface AuditPayload {
  readonly jobId: string;
  readonly tick: number;
  readonly nonce: number;
}

/**
 * `audit.echo`: deja un evento versionado en el log del mundo y encola un
 * mensaje de outbox. Es el handler mínimo que demuestra el recorrido completo
 * trabajo → evento → outbox → transporte con deduplicación por clave.
 */
export function createHandlers(): HandlerMap {
  return {
    ...createEconomyCycleHandlers(),
    ...createCoreHandlers(),
  };
}

function createCoreHandlers(): HandlerMap {
  return {
    'audit.echo': (job, ctx) => {
      const nonce = ctx.rng('audit').nextUint32();
      const payload: AuditPayload = { jobId: job.id, tick: ctx.clock.tick, nonce };
      ctx.emit({
        type: 'audit.echoed',
        version: 1,
        payload: payload as unknown as JsonValue,
        key: `${job.dedupeKey}:event`,
        subject: job.id,
      });
      ctx.publish({
        topic: 'audit.echo',
        payload: payload as unknown as JsonValue,
        key: `${job.dedupeKey}:outbox`,
      });
    },

    /**
     * `world.tick`: marca que el reloj del mundo avanzó y publica el tick para
     * los consumidores. No reprograma nada: el avance del reloj es del worker y
     * los trabajos los programa el dominio (API o simulación).
     */
    'world.tick': (job, ctx) => {
      const tick =
        typeof job.payload === 'object' && job.payload !== null && 'tick' in job.payload
          ? job.payload.tick
          : undefined;
      if (
        typeof tick !== 'number' ||
        !Number.isSafeInteger(tick) ||
        tick < 0 ||
        tick > ctx.clock.tick ||
        job.id !== `world-tick-${tick}` ||
        job.dedupeKey !== `world.tick:${tick}`
      )
        throw new Error('Identidad de world.tick inconsistente');
      const payload = { tick, jobId: job.id };
      ctx.emit({
        type: 'world.ticked',
        version: 1,
        payload: payload as unknown as JsonValue,
        key: `world-tick:${tick}`,
      });
      ctx.publish({
        topic: 'world.tick',
        payload: payload as unknown as JsonValue,
        key: `world-tick:${tick}`,
      });
    },
  };
}

export class PublishAbortedError extends Error {
  override readonly name: string = 'PublishAbortedError';
  constructor() {
    super('la publicación se canceló porque el lease ya no es vigente');
  }
}

export interface JsonlPublisherOptions {
  /** Destino de escritura (stdout en producción, un array en pruebas). */
  readonly write: (line: string) => void;
  /**
   * Latencia simulada del transporte. Sirve para probar que `AbortSignal`
   * cancela de verdad una operación en curso, no solo antes de empezar.
   */
  readonly latencyMs?: number;
}

/**
 * Transporte JSON Lines. Respeta `AbortSignal` **durante** el envío: si el
 * lease se pierde mientras se publica, la promesa se rechaza en vez de
 * completar un efecto que ya no se puede confirmar.
 */
export function createJsonlPublisher(options: JsonlPublisherOptions) {
  return async function publish(message: OutboxMessage, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      throw new PublishAbortedError();
    }

    const line = JSON.stringify({
      event: 'outbox.published',
      id: message.id,
      topic: message.topic,
      payload: message.payload,
      attempts: message.attempts,
    });

    const latency = options.latencyMs ?? 0;
    if (latency > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, latency);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new PublishAbortedError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
      });
    }

    if (signal.aborted) {
      throw new PublishAbortedError();
    }
    options.write(`${line}\n`);
  };
}
