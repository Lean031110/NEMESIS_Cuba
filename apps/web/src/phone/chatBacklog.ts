export interface BacklogPage<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
}

export interface BacklogRecoveryOptions<T> {
  readonly afterSeq: number;
  readonly fetchPage: (afterSeq: number, limit: number) => Promise<BacklogPage<T>>;
  readonly seqOf: (item: T) => number;
  readonly onPage: (items: readonly T[]) => void;
  readonly limit?: number;
  readonly maxPages?: number;
}

export interface BacklogRecoveryResult {
  readonly cursor: number;
  readonly pages: number;
  readonly exhaustion: 'complete' | 'cycle_limit';
}

/**
 * Continúa por HTTP un backlog que superó el límite de páginas del WebSocket.
 * Nunca avanza un cursor sin progreso real y acota el trabajo por ciclo.
 */
export async function recoverChatBacklog<T>({
  afterSeq,
  fetchPage,
  seqOf,
  onPage,
  limit = 100,
  maxPages = 200,
}: BacklogRecoveryOptions<T>): Promise<BacklogRecoveryResult> {
  let cursor = afterSeq;
  let pages = 0;
  let hasMore = true;
  while (hasMore && pages < maxPages) {
    const page = await fetchPage(cursor, limit);
    const pageMax = page.items.reduce((max, item) => Math.max(max, seqOf(item)), cursor);
    if (page.hasMore && pageMax <= cursor) {
      throw new Error('El servidor no avanzó el cursor del historial.');
    }
    if (page.items.length > 0) onPage(page.items);
    cursor = Math.max(cursor, pageMax);
    hasMore = page.hasMore;
    pages += 1;
  }
  return { cursor, pages, exhaustion: hasMore ? 'cycle_limit' : 'complete' };
}
