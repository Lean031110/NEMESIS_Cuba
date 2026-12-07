export const NOTIFICATION_CATEGORIES = ['SUCCESS', 'INFO', 'WARNING', 'ERROR'] as const;
export const NOTIFICATION_PRIORITIES = ['CRITICAL', 'HIGH', 'NORMAL', 'LOW'] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export interface Notification {
  id: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  message: string;
  createdAt: number;
  durationMs: number;
  dedupeKey?: string;
}

export interface NotificationInput {
  category: NotificationCategory;
  title: string;
  message: string;
  durationMs?: number;
  priority?: NotificationPriority;
  dedupeKey?: string;
}

export interface NotificationStoreOptions {
  defaultDurationMs?: number;
  maxVisible?: number;
  maxPending?: number;
  now?: () => number;
  createId?: () => string;
}

export interface NotificationCapacity {
  maxVisible: number;
  maxPending: number;
}

export interface NotificationOverflow {
  total: number;
  sinceViewed: number;
}

export interface NotificationViewState {
  visible: readonly Notification[];
  pending: readonly Notification[];
  pendingCount: number;
  overflow: NotificationOverflow;
  capacity: NotificationCapacity;
}

export type NotificationListener = () => void;

export const DEFAULT_DURATION_MS = 5_000;
export const MAX_DURATION_MS = 24 * 60 * 60 * 1_000;
export const DEFAULT_MAX_VISIBLE = 3;
export const DEFAULT_MAX_PENDING = 50;

const PRIORITY_RANK: Record<NotificationPriority, number> = {
  CRITICAL: 4,
  HIGH: 3,
  NORMAL: 2,
  LOW: 1,
};

const DEFAULT_PRIORITY: Record<NotificationCategory, NotificationPriority> = {
  SUCCESS: 'LOW',
  INFO: 'NORMAL',
  WARNING: 'HIGH',
  ERROR: 'HIGH',
};

interface NotificationRecord {
  notification: Notification;
  sequence: number;
  expiresAt: number;
}

interface TimerHandle {
  timer: ReturnType<typeof setTimeout>;
  generation: number;
}

export class NotificationStore {
  private readonly listeners = new Set<NotificationListener>();
  private readonly timers = new Map<string, TimerHandle>();
  private readonly defaultDurationMs: number;
  private readonly capacity: NotificationCapacity;
  private readonly now: () => number;
  private readonly createId: () => string;
  private records: NotificationRecord[] = [];
  private nextSequence = 0;
  private nextTimerGeneration = 0;
  private overflow: NotificationOverflow = { total: 0, sinceViewed: 0 };
  private state: NotificationViewState;

  public constructor(options: NotificationStoreOptions = {}) {
    this.defaultDurationMs = normalizeDuration(options.defaultDurationMs, DEFAULT_DURATION_MS);
    this.capacity = {
      maxVisible: normalizeCapacity(options.maxVisible, DEFAULT_MAX_VISIBLE),
      maxPending: normalizeCapacity(options.maxPending, DEFAULT_MAX_PENDING),
    };
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? (() => crypto.randomUUID());
    this.state = this.buildState();
  }

  public getSnapshot = (): readonly Notification[] => this.state.visible;

  public getPendingSnapshot = (): readonly Notification[] => this.state.pending;

  public getViewState = (): NotificationViewState => this.state;

  public getCapacity = (): NotificationCapacity => this.capacity;

  public subscribe = (listener: NotificationListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  public notify(input: NotificationInput): string {
    this.pruneExpired();
    const existing = input.dedupeKey
      ? this.records.find((record) => record.notification.dedupeKey === input.dedupeKey)
      : undefined;
    const currentTime = this.now();
    const durationMs = normalizeDuration(input.durationMs, this.defaultDurationMs);
    const priority =
      input.priority ?? existing?.notification.priority ?? DEFAULT_PRIORITY[input.category];

    if (existing) {
      const notification: Notification = {
        id: existing.notification.id,
        category: input.category,
        priority,
        title: input.title,
        message: input.message,
        createdAt: existing.notification.createdAt,
        durationMs,
        ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
      };
      existing.notification = notification;
      existing.expiresAt = currentTime + durationMs;
      this.scheduleExpiry(existing);
      this.publish();
      return notification.id;
    }

    const notification: Notification = {
      id: this.createUniqueId(),
      category: input.category,
      priority,
      title: input.title,
      message: input.message,
      createdAt: currentTime,
      durationMs,
      ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
    };
    const record: NotificationRecord = {
      notification,
      sequence: this.nextSequence++,
      expiresAt: currentTime + durationMs,
    };

    if (!this.acceptRecord(record)) {
      this.publish();
      return notification.id;
    }

    this.records.push(record);
    this.scheduleExpiry(record);
    this.publish();
    return notification.id;
  }

  public dismiss = (id: string): void => {
    const index = this.records.findIndex((record) => record.notification.id === id);
    if (index < 0) return;
    this.cancelTimer(id);
    this.records.splice(index, 1);
    this.publish();
  };

  public clear = (): void => {
    if (this.records.length === 0 && this.timers.size === 0 && this.overflow.total === 0) return;
    this.cancelAllTimers();
    this.records = [];
    this.overflow = { total: 0, sinceViewed: 0 };
    this.publish();
  };

  public acknowledgeOverflow = (): void => {
    if (this.overflow.sinceViewed === 0) return;
    this.overflow = { ...this.overflow, sinceViewed: 0 };
    this.publish();
  };

  public dispose = (): void => {
    this.cancelAllTimers();
    this.records = [];
    this.overflow = { total: 0, sinceViewed: 0 };
    this.state = this.buildState();
    this.listeners.clear();
  };

  private acceptRecord(incoming: NotificationRecord): boolean {
    const maxRecords = this.capacity.maxVisible + this.capacity.maxPending;
    if (this.records.length < maxRecords) return true;

    const candidate = this.records.reduce<NotificationRecord | undefined>((worst, record) => {
      if (!worst) return record;
      const priorityDifference =
        PRIORITY_RANK[record.notification.priority] - PRIORITY_RANK[worst.notification.priority];
      if (priorityDifference < 0) return record;
      if (priorityDifference > 0) return worst;
      return record.sequence < worst.sequence ? record : worst;
    }, undefined);

    if (
      !candidate ||
      PRIORITY_RANK[incoming.notification.priority] <=
        PRIORITY_RANK[candidate.notification.priority]
    ) {
      this.recordOverflow();
      return false;
    }

    this.cancelTimer(candidate.notification.id);
    this.records = this.records.filter((record) => record !== candidate);
    this.recordOverflow();
    return true;
  }

  private createUniqueId(): string {
    const usedIds = new Set(this.records.map((record) => record.notification.id));
    const baseId = String(this.createId()).trim() || 'notification';
    let candidate = baseId;
    let suffix = 1;
    while (usedIds.has(candidate)) candidate = `${baseId}-${suffix++}`;
    return candidate;
  }

  private scheduleExpiry(record: NotificationRecord): void {
    this.cancelTimer(record.notification.id);
    const generation = ++this.nextTimerGeneration;
    const delay = Math.max(0, record.expiresAt - this.now());
    const timer = setTimeout(() => {
      const current = this.timers.get(record.notification.id);
      if (!current || current.generation !== generation) return;
      this.timers.delete(record.notification.id);
      const index = this.records.indexOf(record);
      if (index >= 0) {
        this.records.splice(index, 1);
        this.publish();
      }
    }, delay);
    this.timers.set(record.notification.id, { timer, generation });
  }

  private pruneExpired(): void {
    const currentTime = this.now();
    const expired = this.records.filter((record) => record.expiresAt <= currentTime);
    if (expired.length === 0) return;
    for (const record of expired) this.cancelTimer(record.notification.id);
    this.records = this.records.filter((record) => record.expiresAt > currentTime);
  }

  private cancelTimer(id: string): void {
    const handle = this.timers.get(id);
    if (!handle) return;
    clearTimeout(handle.timer);
    this.timers.delete(id);
  }

  private cancelAllTimers(): void {
    for (const { timer } of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private recordOverflow(): void {
    this.overflow = {
      total: this.overflow.total + 1,
      sinceViewed: this.overflow.sinceViewed + 1,
    };
  }

  private buildState(): NotificationViewState {
    const ordered = [...this.records].sort((left, right) => {
      const priorityDifference =
        PRIORITY_RANK[right.notification.priority] - PRIORITY_RANK[left.notification.priority];
      return priorityDifference || left.sequence - right.sequence;
    });
    const visible = ordered.slice(0, this.capacity.maxVisible).map((record) => record.notification);
    const pending = ordered.slice(this.capacity.maxVisible).map((record) => record.notification);
    return {
      visible,
      pending,
      pendingCount: pending.length,
      overflow: this.overflow,
      capacity: this.capacity,
    };
  }

  private publish(): void {
    this.state = this.buildState();
    for (const listener of this.listeners) listener();
  }
}

export function normalizeDuration(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(Math.ceil(value), MAX_DURATION_MS);
}

export function normalizeCapacity(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

export function getDefaultPriority(category: NotificationCategory): NotificationPriority {
  return DEFAULT_PRIORITY[category];
}

export function createDismissHandler(store: NotificationStore): (id: string) => void {
  return (id: string) => store.dismiss(id);
}

export interface NotifyApi {
  success: (title: string, message: string, options?: NotificationOptions) => string;
  info: (title: string, message: string, options?: NotificationOptions) => string;
  warning: (title: string, message: string, options?: NotificationOptions) => string;
  error: (title: string, message: string, options?: NotificationOptions) => string;
}

export interface NotificationOptions {
  durationMs?: number;
  priority?: NotificationPriority;
  dedupeKey?: string;
}

export function createNotifyApi(store: NotificationStore): NotifyApi {
  const send =
    (category: NotificationCategory) =>
    (title: string, message: string, options: NotificationOptions = {}): string =>
      store.notify({ category, title, message, ...options });

  return {
    success: send('SUCCESS'),
    info: send('INFO'),
    warning: send('WARNING'),
    error: send('ERROR'),
  };
}
