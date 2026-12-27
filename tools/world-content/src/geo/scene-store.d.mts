export function createSceneStore<T>(options: {
  loadScene: (id: string) => Promise<T>;
  expectedHash: (id: string) => string | undefined;
  maxEntries: number;
  maxBytes: number;
  maxRetries: number;
}): {
  get(id: string): Promise<T>;
  invalidate(id: string): void;
  invalidateAll(): void;
  stats(): { bytes: number; entries: number; evictions: number; hits: number };
};
