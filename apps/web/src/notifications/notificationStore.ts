export const NOTIFICATION_CATEGORIES = ['SUCCESS', 'INFO', 'WARNING', 'ERROR'] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface Notification {
  id: string;
  category: NotificationCategory;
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
  dedupeKey?: string;
}

export interface NotificationStoreOptions {
  defaultDurationMs?: number;
  now?: () => number;
  createId?: () => string;
}

export type NotificationListener = () => void;

export const DEFAULT_DURATION_MS = 5_000;
export const MAX_DURATION_MS = 24 * 60 * 60 * 1_000;

interface TimerHandle {
  timer: ReturnType<typeof setTimeout>;
  generation: number;
}

export class NotificationStore {
  private readonly listeners = new Set<NotificationListener>();
  private readonly timers = new Map<string, TimerHandle>();
  private readonly defaultDurationMs: number;
  private readonly now: () => number;
  private readonly createId: () => string;
  private notifications: Notification[] = [];
  private nextTimerGeneration = 0;

  public constructor(options: NotificationStoreOptions = {}) {
    this.defaultDurationMs = normalizeDuration(options.defaultDurationMs, DEFAULT_DURATION_MS);
    this.now = options.now ?? Date.now;
    this.createId = options.createId ?? (() => crypto.randomUUID());
  }

  public getSnapshot = (): readonly Notification[] => this.notifications;

  public subscribe = (listener: NotificationListener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  public notify(input: NotificationInput): string {
    const durationMs = normalizeDuration(input.durationMs, this.defaultDurationMs);
    const existing = input.dedupeKey
      ? this.notifications.find((notification) => notification.dedupeKey === input.dedupeKey)
      : undefined;
    const notification: Notification = {
      id: existing?.id ?? this.createUniqueId(),
      category: input.category,
      title: input.title,
      message: input.message,
      createdAt: this.now(),
      durationMs,
      ...(input.dedupeKey ? { dedupeKey: input.dedupeKey } : {}),
    };

    this.notifications = existing
      ? this.notifications.map((current) => (current.id === existing.id ? notification : current))
      : [...this.notifications, notification];
    this.scheduleExpiry(notification);
    this.emit();
    return notification.id;
  }

  public dismiss = (id: string): void => {
    this.cancelTimer(id);
    const next = this.notifications.filter((notification) => notification.id !== id);
    if (next.length !== this.notifications.length) {
      this.notifications = next;
      this.emit();
    }
  };

  public clear = (): void => {
    this.cancelAllTimers();
    if (this.notifications.length > 0) {
      this.notifications = [];
      this.emit();
    }
  };

  public dispose = (): void => {
    this.cancelAllTimers();
    this.notifications = [];
    this.listeners.clear();
  };

  private createUniqueId(): string {
    const usedIds = new Set(this.notifications.map((notification) => notification.id));
    const baseId = String(this.createId()).trim() || 'notification';
    let candidate = baseId;
    let suffix = 1;
    while (usedIds.has(candidate)) candidate = `${baseId}-${suffix++}`;
    return candidate;
  }

  private scheduleExpiry(notification: Notification): void {
    this.cancelTimer(notification.id);
    const generation = ++this.nextTimerGeneration;
    const timer = setTimeout(() => {
      const current = this.timers.get(notification.id);
      if (!current || current.generation !== generation) return;
      this.timers.delete(notification.id);
      this.dismiss(notification.id);
    }, notification.durationMs);
    this.timers.set(notification.id, { timer, generation });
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

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export function normalizeDuration(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(Math.ceil(value), MAX_DURATION_MS);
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
