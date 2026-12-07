/**
 * Cola de eventos determinista.
 *
 * Orden total por (minuto, prioridad, secuencia de inserción). La secuencia se
 * asigna al insertar, de modo que dos ejecuciones con el mismo guion producen
 * exactamente el mismo orden aunque el montículo interno cambie de forma.
 */

export type EventHandler<T> = (event: SimEvent<T>) => void;

export interface SimEvent<T> {
  readonly id: string;
  readonly atMinute: number;
  readonly priority: number;
  readonly seq: number;
  readonly type: string;
  readonly payload: T;
}

interface HeapNode<T> {
  event: SimEvent<T>;
}

export class EventQueue<T> {
  #heap: HeapNode<T>[] = [];
  #seq = 0;

  get size(): number {
    return this.#heap.length;
  }

  schedule(atMinute: number, type: string, payload: T, priority = 100): SimEvent<T> {
    if (!Number.isInteger(atMinute) || atMinute < 0)
      throw new RangeError('minuto de evento inválido');
    if (!Number.isInteger(priority)) throw new RangeError('prioridad inválida');
    this.#seq += 1;
    const event: SimEvent<T> = {
      id: `ev-${this.#seq}`,
      atMinute,
      priority,
      seq: this.#seq,
      type,
      payload,
    };
    this.#heap.push({ event });
    this.#siftUp(this.#heap.length - 1);
    return event;
  }

  peek(): SimEvent<T> | undefined {
    return this.#heap[0]?.event;
  }

  /** Extrae el siguiente evento si su minuto es <= minuto límite. */
  popDue(limitMinute: number): SimEvent<T> | undefined {
    const top = this.peek();
    if (!top || top.atMinute > limitMinute) return undefined;
    const last = this.#heap.pop();
    if (this.#heap.length > 0 && last) {
      this.#heap[0] = last;
      this.#siftDown(0);
    }
    return top;
  }

  /** Drena todos los eventos con minuto <= límite en orden determinista. */
  drain(limitMinute: number): SimEvent<T>[] {
    const result: SimEvent<T>[] = [];
    let next = this.popDue(limitMinute);
    while (next) {
      result.push(next);
      next = this.popDue(limitMinute);
    }
    return result;
  }

  #less(a: SimEvent<T>, b: SimEvent<T>): boolean {
    if (a.atMinute !== b.atMinute) return a.atMinute < b.atMinute;
    if (a.priority !== b.priority) return a.priority < b.priority;
    return a.seq < b.seq;
  }

  #siftUp(index: number): void {
    let child = index;
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2);
      const childNode = this.#heap[child];
      const parentNode = this.#heap[parent];
      if (!childNode || !parentNode || !this.#less(childNode.event, parentNode.event)) break;
      this.#heap[child] = parentNode;
      this.#heap[parent] = childNode;
      child = parent;
    }
  }

  #siftDown(index: number): void {
    let parent = index;
    const length = this.#heap.length;
    for (;;) {
      const left = parent * 2 + 1;
      const right = left + 1;
      let smallest = parent;
      const smallestNode = this.#heap[smallest];
      const leftNode = this.#heap[left];
      if (leftNode && smallestNode && this.#less(leftNode.event, smallestNode.event))
        smallest = left;
      const rightNode = this.#heap[right];
      const currentSmallest = this.#heap[smallest];
      if (rightNode && currentSmallest && this.#less(rightNode.event, currentSmallest.event))
        smallest = right;
      if (smallest === parent) return;
      const a = this.#heap[parent];
      const b = this.#heap[smallest];
      if (!a || !b) return;
      this.#heap[parent] = b;
      this.#heap[smallest] = a;
      parent = smallest;
      if (parent >= length) return;
    }
  }
}
