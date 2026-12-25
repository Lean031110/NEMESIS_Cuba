// Los proveedores solo eligen una variante editorial; no reciben identificadores.
const lines = {
  working: ['Ahora estoy trabajando.', 'Tengo trabajo pendiente.'],
  resting: ['Estoy descansando un rato.', 'Ahora me toca descansar.'],
  eating: ['Estoy comiendo.', 'Estoy haciendo una pausa para comer.'],
  greeting: ['¡Hola!', '¡Qué bueno verte!'],
} as const;
type Topic = keyof typeof lines;
type Context = Readonly<{ topic: Topic; returning: boolean }>;
export interface DialogueProvider {
  readonly model: string;
  choose(context: Context, signal: AbortSignal): Promise<unknown>;
}

export const localDialogue: DialogueProvider = {
  model: 'local-v1',
  async choose({ returning }) {
    return returning ? 1 : 0;
  },
};
export const simulatedDialogue: DialogueProvider = {
  model: 'simulation-v1',
  async choose() {
    return 1;
  },
};

// Only zero-cost adapters reviewed for anonymous context can be selected at startup.
export const dialogueProviders = Object.freeze({
  local: localDialogue,
  simulated: simulatedDialogue,
});

type Outcome = 'selected' | 'fallback' | 'cached' | 'shared';
export class DialogueService {
  readonly #memory = new Map<string, number>();
  readonly #cache = new Map<string, { index: number; until: number }>();
  readonly #pending = new Map<string, Promise<number>>();
  readonly #queue: Array<() => void> = [];
  #active = 0;
  #inFlight = 0;
  #failures = 0;
  #retryAt = 0;
  #resetAt = 0;
  #remaining = 0;

  constructor(
    private readonly provider: DialogueProvider = localDialogue,
    private readonly now: () => number = Date.now,
    private readonly record: (model: string, result: Outcome) => void = () => {},
  ) {}

  async respond(world: string, player: string, npc: string, activity: string) {
    const topic: Topic =
      activity === 'working' || activity === 'resting' || activity === 'eating'
        ? activity
        : 'greeting';
    const key = JSON.stringify([world, player, npc]);
    const now = this.now();
    const returning = (this.#memory.get(key) ?? 0) > now;
    this.#memory.delete(key);
    if (this.#memory.size >= 1024) this.#memory.delete(this.#memory.keys().next().value!);
    this.#memory.set(key, now + 300000);
    const context = Object.freeze({ topic, returning });
    const id = JSON.stringify(context);
    const cached = this.#cache.get(id);
    let index: number;
    let result: Outcome;
    if (cached && cached.until > now) {
      index = cached.index;
      result = 'cached';
    } else {
      const shared = this.#pending.get(id);
      const task = shared ?? this.#schedule(context).finally(() => this.#pending.delete(id));
      if (!shared) this.#pending.set(id, task);
      index = await task;
      if (index >= 0) this.#cache.set(id, { index, until: this.now() + 30000 });
      result = index < 0 ? 'fallback' : shared ? 'shared' : 'selected';
    }
    this.record(this.provider.model, result);
    return { text: lines[topic][index === 1 ? 1 : 0] };
  }

  #schedule(context: Context): Promise<number> {
    if (this.#queue.length >= 4) return Promise.resolve(-1);
    return new Promise((resolve) => {
      const start = () => {
        this.#active++;
        void this.#select(context)
          .then(resolve, () => resolve(-1))
          .finally(() => {
            this.#active--;
            this.#queue.shift()?.();
          });
      };
      if (this.#active < 2) start();
      else this.#queue.push(start);
    });
  }

  async #select(context: Context) {
    for (let i = 0; i < 2; i++) {
      const now = this.now();
      if (this.#inFlight >= 2 || now < this.#retryAt) return -1;
      if (now >= this.#resetAt) {
        this.#remaining = 60;
        this.#resetAt = now + 60000;
      }
      if (this.#remaining <= 0) return -1;
      this.#remaining--;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 250);
      try {
        // A timeout releases the caller, but a provider ignoring abort still holds a slot.
        this.#inFlight++;
        const call = Promise.resolve()
          .then(() => this.provider.choose(context, controller.signal))
          .finally(() => {
            this.#inFlight--;
          });
        const choice = await Promise.race([
          call,
          new Promise<never>((_, reject) =>
            controller.signal.addEventListener('abort', () => reject(new Error('timeout')), {
              once: true,
            }),
          ),
        ]);
        if (choice !== 0 && choice !== 1) throw new Error('invalid choice');
        this.#failures = 0;
        return choice;
      } catch {
        if (++this.#failures >= 3) {
          this.#retryAt = this.now() + 30000;
          this.#failures = 0;
          return -1;
        }
      } finally {
        clearTimeout(timeout);
      }
    }
    return -1;
  }
}
