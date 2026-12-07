export interface RequestContext {
  actorId: string;
  correlationId: string;
  permissions: ReadonlySet<string>;
}

export interface Command<C = unknown> {
  id: string;
  version: number;
  payload: C;
  idempotencyKey: string;
  context: RequestContext;
}

export interface Query<Q = unknown> {
  id: string;
  version: number;
  payload: Q;
  context: RequestContext;
}

export type CommandHandler<C, R> = (command: Command<C>) => R | Promise<R>;
export type QueryHandler<Q, R> = (query: Query<Q>) => R | Promise<R>;

export class BusError extends Error {
  override readonly name = 'BusError';
}

const valid = (value: string) => value.trim().length > 0;

export class CommandBus {
  private readonly handlers = new Map<
    string,
    { permission: string | undefined; handler: unknown }
  >();
  private readonly results = new Map<string, { fingerprint: string; result: unknown }>();

  register<C, R>(id: string, handler: CommandHandler<C, R>, permission?: string): void {
    if (this.handlers.has(id)) throw new BusError(`comando duplicado: ${id}`);
    this.handlers.set(id, { handler, permission });
  }

  async execute<C, R>(command: Command<C>): Promise<R> {
    if (!valid(command.id) || !valid(command.idempotencyKey) || !valid(command.context.actorId)) {
      throw new BusError('comando inválido');
    }
    const entry = this.handlers.get(command.id);
    if (!entry) throw new BusError(`comando no registrado: ${command.id}`);
    if (entry.permission && !command.context.permissions.has(entry.permission)) {
      throw new BusError(`permiso denegado: ${entry.permission}`);
    }
    const fingerprint = JSON.stringify(command.payload);
    const previous = this.results.get(command.idempotencyKey);
    if (previous) {
      if (previous.fingerprint !== fingerprint) {
        throw new BusError('idempotency key reutilizada con payload distinto');
      }
      return previous.result as R;
    }
    const handler = entry.handler as CommandHandler<C, R>;
    const result = await handler(command);
    this.results.set(command.idempotencyKey, { fingerprint, result });
    return result;
  }
}

export class QueryBus {
  private readonly handlers = new Map<
    string,
    { permission: string | undefined; handler: unknown }
  >();

  register<Q, R>(id: string, handler: QueryHandler<Q, R>, permission?: string): void {
    if (this.handlers.has(id)) throw new BusError(`consulta duplicada: ${id}`);
    this.handlers.set(id, { handler, permission });
  }

  async execute<Q, R>(query: Query<Q>): Promise<R> {
    const entry = this.handlers.get(query.id);
    if (!entry) throw new BusError(`consulta no registrada: ${query.id}`);
    if (entry.permission && !query.context.permissions.has(entry.permission)) {
      throw new BusError(`permiso denegado: ${entry.permission}`);
    }
    const handler = entry.handler as QueryHandler<Q, R>;
    return handler(query);
  }
}
