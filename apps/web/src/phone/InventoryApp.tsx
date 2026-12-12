import { Button, Meter, Section } from '../ui';
import { useCallback, useEffect, useState, type JSX } from 'react';
import { errorLabel, newIdempotencyKey } from '../api/client';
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
    if (sessionStorage.getItem(slot) === key) sessionStorage.removeItem(slot);
    staleEatStorageSlots.delete(slot);
  } catch {
    // The request succeeded, but an inaccessible old storage value must not be reused.
    staleEatStorageSlots.add(slot);
  }
}

function lowClass(value: number | null): string {
  return value !== null && value <= LOW_THRESHOLD ? ' is-low' : '';
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

export function InventoryApp({ api }: { readonly api: PhoneApi }): JSX.Element {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Reutiliza la clave si un intento anterior no llegó a confirmarse: un
  // reintento tras un corte de red no debe descontar dos unidades.

  const load = useCallback(async (): Promise<void> => {
    try {
      const [inventory, nextLife] = await Promise.all([api.inventory(), api.life()]);
      setItems(inventory.items);
      setLife(nextLife);
    } catch (caught) {
      setError(errorLabel(caught));
    }
  }, [api]);

  useEffect(() => {
    let active = true;
    void Promise.all([api.inventory(), api.life()])
      .then(([inventory, nextLife]) => {
        if (!active) return;
        setItems(inventory.items);
        setLife(nextLife);
      })
      .catch((caught) => {
        if (active) setError(errorLabel(caught));
      });
    return () => {
      active = false;
    };
  }, [api]);

  async function eat(item: InventoryItem): Promise<void> {
    if (!life) return;
    setBusyId(item.productId);
    setError(null);
    setNotice(null);
    const slot = JSON.stringify(['eat', life.worldId, life.characterId, item.productId]);
    const key = pendingEatKey(slot);
    try {
      const result = await api.eat(item.productId, 1, key);
      clearPendingEatKey(slot, key);
      setLife(result.life);
      setItems(result.inventory);
      const suffix = result.consumed.replayed ? ' (ya registrado)' : '';
      setNotice(
        `Comiste ${item.displayName}: ${signed(result.consumed.satietyDelta)} saciedad, ` +
          `${signed(result.consumed.energyDelta)} energía${suffix}.`,
      );
    } catch (caught) {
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
            {life === null ? '—' : Math.round(life.energy)}%
          </strong>
          <Meter
            label="Energía"
            value={life?.energy ?? 0}
            tone={lowClass(life?.energy ?? null) ? 'danger' : 'energy'}
          />
        </article>
        <article className={`vital vital--hunger${lowClass(life?.hunger ?? null)}`}>
          <strong data-testid="inventory-satiety">
            {life === null ? '—' : Math.round(life.hunger)}%
          </strong>
          <Meter
            label="Saciedad"
            value={life?.hunger ?? 0}
            tone={lowClass(life?.hunger ?? null) ? 'danger' : 'success'}
          />
        </article>
      </Section>

      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && (
        <p className="inline-notice" data-testid="inventory-notice" role="status">
          {notice}
        </p>
      )}

      {items.length === 0 && error === null && (
        <div className="empty-state">
          <strong>La mochila está vacía.</strong>
          <p>Compra en la bodega o recibe un objeto de otra persona.</p>
        </div>
      )}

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
