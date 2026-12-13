/**
 * Eventos versionados, log encadenado, outbox e inbox (doc 45 §5; doc 57 Fase 1).
 *
 * - Un evento es inmutable y lleva versión de esquema.
 * - El log encadena hashes: alterar un evento pasado rompe la verificación.
 * - La clave de idempotencia hace que un reintento no duplique el evento.
 * - El outbox desacopla «ocurrió un hecho» de «se publicó fuera», y el inbox
 *   garantiza efecto único aunque el transporte entregue dos veces.
 * - La identidad (id de evento y de mensaje) incluye el mundo: la misma clave
 *   en dos mundos son dos operaciones distintas.
 * - Reutilizar una clave con otro contenido es un error, no un dedupe.
 */
import { hashJson, sha256Hex, type JsonValue } from './hash.js';

export interface EventDraft {
  readonly type: string;
  readonly version: number;
  readonly producer: string;
  readonly subject?: string;
  readonly tick: number;
  readonly payload: JsonValue;
  readonly idempotencyKey: string;
}

export interface EventRecord {
  readonly sequence: number;
  readonly id: string;
  readonly type: string;
  readonly version: number;
  readonly producer: string;
  readonly subject?: string;
  readonly tick: number;
  readonly payload: JsonValue;
  readonly idempotencyKey: string;
  readonly previousHash: string;
  readonly hash: string;
}

export const GENESIS_HASH = '0'.repeat(64);

export class EventError extends Error {
  override readonly name: string = 'EventError';
}

function eventHash(record: Omit<EventRecord, 'hash'>): string {
  const body: Record<string, JsonValue> = {
    sequence: record.sequence,
    id: record.id,
    type: record.type,
    version: record.version,
    producer: record.producer,
    tick: record.tick,
    payload: record.payload,
    idempotencyKey: record.idempotencyKey,
    previousHash: record.previousHash,
  };
  if (record.subject !== undefined) {
    body['subject'] = record.subject;
  }
  return hashJson(body);
}

/**
 * Construye un registro encadenado con una secuencia y hash previo ya
 * verificados. Lo usan el log del motor y los productores de dominio que
 * necesitan añadir eventos dentro de su propia transacción PostgreSQL.
 */
export function buildEventRecord(
  draft: EventDraft,
  sequence: number,
  previousHash: string,
  scope = 'global',
): EventRecord {
  assertDraft(draft);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new EventError(`secuencia inválida: ${sequence}`);
  }
  if (!/^[0-9a-f]{64}$/.test(previousHash)) {
    throw new EventError('hash previo inválido');
  }
  const base: Omit<EventRecord, 'hash'> = {
    sequence,
    id: eventIdFor(draft.idempotencyKey, scope),
    type: draft.type,
    version: draft.version,
    producer: draft.producer,
    tick: draft.tick,
    payload: draft.payload,
    idempotencyKey: draft.idempotencyKey,
    previousHash,
    ...(draft.subject === undefined ? {} : { subject: draft.subject }),
  };
  return Object.freeze({ ...base, hash: eventHash(base) });
}

function assertDraft(draft: EventDraft): void {
  if (draft.type.trim().length === 0) {
    throw new EventError('el tipo de evento no puede estar vacío');
  }
  if (!Number.isSafeInteger(draft.version) || draft.version < 1) {
    throw new EventError(`versión de evento inválida: ${draft.version}`);
  }
  if (draft.producer.trim().length === 0) {
    throw new EventError('el productor del evento no puede estar vacío');
  }
  if (!Number.isSafeInteger(draft.tick) || draft.tick < 0) {
    throw new EventError(`tick de evento inválido: ${draft.tick}`);
  }
  if (draft.idempotencyKey.trim().length === 0) {
    throw new EventError('la clave de idempotencia no puede estar vacía');
  }
}

/**
 * Identificador estable de la operación. Incluye el ámbito (mundo) porque la
 * misma clave de idempotencia en dos mundos distintos son dos operaciones
 * distintas y no pueden compartir identificador ni fila.
 */
export function eventIdFor(idempotencyKey: string, scope = 'global'): string {
  return `evt_${sha256Hex(`${scope}\u0000${idempotencyKey}`).slice(0, 20)}`;
}

function assertSameOperation(
  existing: {
    type: string;
    version: number;
    producer: string;
    subject?: string;
    tick: number;
    payload: JsonValue;
  },
  draft: EventDraft,
): void {
  const same =
    existing.type === draft.type &&
    existing.version === draft.version &&
    existing.producer === draft.producer &&
    existing.subject === draft.subject &&
    existing.tick === draft.tick &&
    hashJson(existing.payload) === hashJson(draft.payload);
  if (!same) {
    throw new EventError(
      `la clave de idempotencia ${draft.idempotencyKey} ya identifica otra operación ` +
        `(tipo, productor o contenido distintos)`,
    );
  }
}

export interface AppendResult {
  readonly record: EventRecord;
  readonly duplicate: boolean;
}

/** Log append-only con deduplicación por clave de idempotencia. */
export class EventLog {
  #records: EventRecord[] = [];
  #byKey = new Map<string, EventRecord>();
  readonly #scope: string;

  /** `scope` es el mundo: aísla identificadores y claves entre mundos. */
  constructor(scope = 'global') {
    if (scope.trim().length === 0) {
      throw new EventError('el ámbito del log de eventos no puede estar vacío');
    }
    this.#scope = scope;
  }

  get length(): number {
    return this.#records.length;
  }

  get headHash(): string {
    return this.#records.at(-1)?.hash ?? GENESIS_HASH;
  }

  get lastSequence(): number {
    return this.#records.at(-1)?.sequence ?? 0;
  }

  append(draft: EventDraft): AppendResult {
    assertDraft(draft);

    const existing = this.#byKey.get(draft.idempotencyKey);
    if (existing !== undefined) {
      assertSameOperation(existing, draft);
      return { record: existing, duplicate: true };
    }

    const record = buildEventRecord(draft, this.lastSequence + 1, this.headHash, this.#scope);
    this.#records.push(record);
    this.#byKey.set(record.idempotencyKey, record);
    return { record, duplicate: false };
  }

  /** Carga un registro ya persistido respetando el orden y la cadena. */
  load(records: readonly EventRecord[]): void {
    this.#records = [];
    this.#byKey = new Map();

    for (const record of records) {
      if (record.sequence !== this.lastSequence + 1) {
        throw new EventError(`secuencia no contigua: ${record.sequence}`);
      }
      if (record.previousHash !== this.headHash) {
        throw new EventError(`cadena rota en la secuencia ${record.sequence}`);
      }
      if (eventHash(record) !== record.hash) {
        throw new EventError(`hash inválido en la secuencia ${record.sequence}`);
      }
      if (this.#byKey.has(record.idempotencyKey)) {
        throw new EventError(`clave de idempotencia duplicada: ${record.idempotencyKey}`);
      }
      this.#records.push(Object.freeze(record));
      this.#byKey.set(record.idempotencyKey, record);
    }
  }

  get records(): readonly EventRecord[] {
    return this.#records;
  }

  since(sequence: number): readonly EventRecord[] {
    return this.#records.filter((record) => record.sequence > sequence);
  }

  /** Verifica cadena y hashes; devuelve el primer error o null. */
  verify(): string | null {
    let previous = GENESIS_HASH;
    let expected = 1;

    for (const record of this.#records) {
      if (record.sequence !== expected) {
        return `secuencia esperada ${expected}, encontrada ${record.sequence}`;
      }
      if (record.previousHash !== previous) {
        return `previousHash incorrecto en ${record.sequence}`;
      }
      if (eventHash(record) !== record.hash) {
        return `hash incorrecto en ${record.sequence}`;
      }
      previous = record.hash;
      expected += 1;
    }
    return null;
  }
}

export interface OutboxMessage {
  readonly id: string;
  readonly topic: string;
  readonly payload: JsonValue;
  readonly createdAtMs: number;
  readonly dedupeKey: string;
  readonly attempts: number;
  readonly publishedAtMs?: number;
}

/** Bandeja de salida: hechos de dominio pendientes de publicar. */
export class Outbox {
  #messages: OutboxMessage[] = [];
  #byKey = new Map<string, OutboxMessage>();
  readonly #scope: string;

  /** `scope` es el mundo: dos mundos pueden repetir la misma clave. */
  constructor(scope = 'global') {
    if (scope.trim().length === 0) {
      throw new EventError('el ámbito del outbox no puede estar vacío');
    }
    this.#scope = scope;
  }

  get messages(): readonly OutboxMessage[] {
    return this.#messages;
  }

  enqueue(input: {
    topic: string;
    payload: JsonValue;
    createdAtMs: number;
    dedupeKey: string;
  }): OutboxMessage {
    const existing = this.#byKey.get(input.dedupeKey);
    if (existing !== undefined) {
      if (
        existing.topic !== input.topic ||
        hashJson(existing.payload) !== hashJson(input.payload)
      ) {
        throw new EventError(
          `la clave ${input.dedupeKey} ya identifica otro mensaje de outbox (topic o contenido distintos)`,
        );
      }
      return existing;
    }
    if (input.topic.trim().length === 0) {
      throw new EventError('el topic del outbox no puede estar vacío');
    }

    const message: OutboxMessage = {
      id: `out_${sha256Hex(`${this.#scope}\u0000${input.dedupeKey}`).slice(0, 20)}`,
      topic: input.topic,
      payload: input.payload,
      createdAtMs: input.createdAtMs,
      dedupeKey: input.dedupeKey,
      attempts: 0,
    };
    this.#messages.push(message);
    this.#byKey.set(input.dedupeKey, message);
    return message;
  }

  pending(): readonly OutboxMessage[] {
    return this.#messages.filter((message) => message.publishedAtMs === undefined);
  }

  /** Recorta a `length` mensajes (rollback de un trabajo fallido). */
  truncate(length: number): void {
    if (!Number.isSafeInteger(length) || length < 0 || length > this.#messages.length) {
      throw new EventError(`longitud de recorte inválida: ${length}`);
    }
    this.#messages = this.#messages.slice(0, length);
    this.#byKey = new Map(this.#messages.map((message) => [message.dedupeKey, message]));
  }

  markPublished(id: string, publishedAtMs: number): OutboxMessage {
    const index = this.#messages.findIndex((message) => message.id === id);
    const current = this.#messages[index];
    if (current === undefined) {
      throw new EventError(`mensaje de outbox desconocido: ${id}`);
    }

    const updated: OutboxMessage = { ...current, publishedAtMs };
    this.#messages[index] = updated;
    return updated;
  }

  fail(id: string): OutboxMessage {
    const index = this.#messages.findIndex((message) => message.id === id);
    const current = this.#messages[index];
    if (current === undefined) {
      throw new EventError(`mensaje de outbox desconocido: ${id}`);
    }
    const updated: OutboxMessage = { ...current, attempts: current.attempts + 1 };
    this.#messages[index] = updated;
    return updated;
  }
}

/** Consumidor idempotente: un mensaje entregado dos veces solo se aplica una. */
export class Inbox {
  #seen = new Set<string>();

  has(messageId: string): boolean {
    return this.#seen.has(messageId);
  }

  /** true si es la primera entrega (debe aplicarse); false si es duplicada. */
  accept(messageId: string): boolean {
    if (this.#seen.has(messageId)) {
      return false;
    }
    this.#seen.add(messageId);
    return true;
  }
}
