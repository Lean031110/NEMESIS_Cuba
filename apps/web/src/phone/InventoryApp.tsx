import { Button, Meter, Section } from '../ui';
import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { ApiError, errorLabel, newIdempotencyKey } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { InventoryItem, LifeSnapshot } from '../api/types';

const LOW_THRESHOLD = 25;

// Survives component unmounts during phone navigation. sessionStorage remains the
// durable layer when available; these maps keep consumption usable when it is not.
const pendingEatKeys = new Map<string, string>();
const staleEatStorageSlots = new Set<string>();

function pendingEatKey(slot: string): string {
  const existing = pendingEatKeys.get(slot);
  if (existing !== undefined) return existing;

  if (staleEatStorageSlots.has(slot)) {
    const key = newIdempotencyKey();
    pendingEatKeys.set(slot, key);
    try {
      sessionStorage.setItem(slot, key);
      staleEatStorageSlots.delete(slot);
    } catch {
      // Keep the stale-slot marker so a later remount never reuses an old receipt.
    }
    return key;
  }

  try {
    const stored = sessionStorage.getItem(slot);
    if (stored !== null) {
      pendingEatKeys.set(slot, stored);
      return stored;
    }
  } catch {
    // Browser storage can be disabled or full. The in-memory key still works.
  }

  const key = newIdempotencyKey();
  pendingEatKeys.set(slot, key);
  try {
    sessionStorage.setItem(slot, key);
  } catch {
    // Do not prevent the server request; retain the key in memory for retries.
  }
  return key;
}

function clearPendingEatKey(slot: string, key: string): void {
  if (pendingEatKeys.get(slot) !== key) return;
  pendingEatKeys.delete(slot);
  try {
    const stored = sessionStorage.getItem(slot);
    if (stored === key) sessionStorage.removeItem(slot);
    if (stored === key || stored === null) staleEatStorageSlots.delete(slot);
    else staleEatStorageSlots.add(slot);
  } catch {
    // The request succeeded, but an inaccessible old storage value must not be reused.
    staleEatStorageSlots.add(slot);
  }
}

function pendingProducts(worldId: string, characterId: string): string[] {
  const slots = new Set(pendingEatKeys.keys());
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const slot = sessionStorage.key(i);
      if (slot !== null && !staleEatStorageSlots.has(slot)) slots.add(slot);
    }
  } catch {
    /* In-memory keys still survive navigation. */
  }
  const products = [];
  for (const slot of slots) {
    try {
      const tuple: unknown = JSON.parse(slot);
      if (
        Array.isArray(tuple) &&
        tuple.length === 4 &&
        tuple[0] === 'eat' &&
        tuple[1] === worldId &&
        tuple[2] === characterId &&
        typeof tuple[3] === 'string' &&
        JSON.stringify(tuple) === slot
      )
        products.push(tuple[3]);
    } catch {
      /* Unrelated storage entry. */
    }
  }
  return products;
}

function lowClass(value: number | null): string {
  return value !== null && value <= LOW_THRESHOLD ? ' is-low' : '';
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

export function InventoryApp({
  api,
  sessionSignal,
}: {
  readonly api: PhoneApi;
  readonly sessionSignal?: AbortSignal | undefined;
}): JSX.Element {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [vitalsError, setVitalsError] = useState<string | null>(null);
  const readError = inventoryError ?? vitalsError;
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Reutiliza la clave si un intento anterior no llegó a confirmarse: un
  // reintento tras un corte de red no debe descontar dos unidades.

  const generation = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    if (sessionSignal?.aborted) return;
    const request = ++generation.current;
    const current = () => request === generation.current && !sessionSignal?.aborted;
    await Promise.all([
      api.inventory().then(
        (r) => {
          if (current()) {
            setItems(r.items);
            setInventoryError(null);
          }
        },
        (e) => {
          if (current()) setInventoryError(errorLabel(e));
        },
      ),
      api.life().then(
        (r) => {
          if (current()) {
            setLife(r);
            setVitalsError(null);
          }
        },
        (e) => {
          if (current()) {
            setLife(null);
            setVitalsError(errorLabel(e));
          }
        },
      ),
    ]);
  }, [api, sessionSignal]);
  useEffect(() => {
    if (sessionSignal?.aborted) return;
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);

  async function eat(item: Pick<InventoryItem, 'productId' | 'displayName'>): Promise<void> {
    const mutation = ++generation.current;
    setBusyId(item.productId);
    setError(null);
    setNotice(null);
    const slot = JSON.stringify(['eat', api.worldId, api.characterId, item.productId]);
    const key = pendingEatKey(slot);
    try {
      const result = await api.eat(item.productId, 1, key);
      clearPendingEatKey(slot, key);
      if (mutation !== generation.current) return;
      if (result.snapshotSource === 'committed_receipt') {
        setLife(null);
        setItems([]);
        await load();
      } else {
        setLife({ ...result.life, worldTimeMs: result.worldTimeMs });
        setItems(result.inventory);
        setInventoryError(null);
        setVitalsError(null);
      }
      const suffix = result.consumed.replayed ? ' (ya registrado)' : '';
      setNotice(
        `Comiste ${item.displayName}: ${signed(result.consumed.satietyDelta)} saciedad, ` +
          `${signed(result.consumed.energyDelta)} energía${suffix}.`,
      );
    } catch (caught) {
      if (
        caught instanceof ApiError &&
        [
          'inventory_insufficient',
          'product_not_found',
          'product_inactive',
          'product_not_edible',
          'idempotency_conflict',
        ].includes(caught.code)
      )
        clearPendingEatKey(slot, key);
      if (sessionSignal?.aborted || mutation !== generation.current) return;
      setError(errorLabel(caught));
      await load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="app-scroll" data-testid="inventory-app">
      <Section className="page-heading">
        <p className="eyebrow">Lo que llevas</p>
        <h2>Inventario</h2>
        <p className="muted small">
          Cada transferencia, compra o consumo lo valida el servidor. La capacidad y las existencias
          no se editan desde aquí.
        </p>
      </Section>

      <Section className="vitals vitals--inventory" data-testid="inventory-vitals">
        <article className={`vital vital--energy${lowClass(life?.energy ?? null)}`}>
          <strong data-testid="inventory-energy">
            {life === null ? '—' : `${Math.round(life.energy)}%`}
          </strong>
          {life !== null && (
            <Meter
              label="Energía"
              value={life.energy}
              tone={lowClass(life?.energy ?? null) ? 'danger' : 'energy'}
            />
          )}
        </article>
        <article className={`vital vital--hunger${lowClass(life?.hunger ?? null)}`}>
          <strong data-testid="inventory-satiety">
            {life === null ? '—' : `${Math.round(life.hunger)}%`}
          </strong>
          {life !== null && (
            <Meter
              label="Saciedad"
              value={life.hunger}
              tone={lowClass(life?.hunger ?? null) ? 'danger' : 'success'}
            />
          )}
        </article>
      </Section>

      {readError !== null && (
        <div>
          <p className="inline-error">{readError}</p>
          <Button type="button" disabled={busyId !== null} onClick={() => void load()}>
            Actualizar inventario
          </Button>
        </div>
      )}
      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && (
        <p className="inline-notice" data-testid="inventory-notice" role="status">
          {notice}
        </p>
      )}

      {items.length === 0 && error === null && readError === null && (
        <div className="empty-state">
          <strong>La mochila está vacía.</strong>
          <p>Compra en la bodega o recibe un objeto de otra persona.</p>
        </div>
      )}

      {pendingProducts(api.worldId, api.characterId)
        .filter((productId) => !items.some((item) => item.productId === productId && item.edible))
        .map((productId) => (
          <Button
            key={productId}
            type="button"
            disabled={busyId !== null}
            onClick={() => void eat({ productId, displayName: productId })}
          >
            Confirmar consumo de {productId}
          </Button>
        ))}

      <Section className="inventory-grid">
        {items.map((item) => (
          <article
            key={item.productId}
            className={`inventory-item${item.edible ? ' inventory-item--food' : ''}`}
            data-testid={`inventory-item-${item.productId}`}
          >
            <span className="inventory-item__icon">{item.edible ? '🍽' : '▧'}</span>
            <strong>{item.displayName}</strong>
            <span>
              {item.units} {item.unit}
            </span>
            {item.edible ? (
              <>
                <small className="inventory-item__effect">
                  {signed(item.satietyPerUnit ?? 0)} saciedad · {signed(item.energyPerUnit ?? 0)}{' '}
                  energía
                </small>
                <Button
                  type="button"
                  className="primary small inventory-item__eat"
                  data-testid={`eat-${item.productId}`}
                  disabled={busyId !== null}
                  onClick={() => void eat(item)}
                >
                  {busyId === item.productId ? 'Comiendo…' : 'Comer'}
                </Button>
              </>
            ) : (
              <small className="inventory-item__effect muted">No es un alimento.</small>
            )}
          </article>
        ))}
      </Section>
    </div>
  );
}
