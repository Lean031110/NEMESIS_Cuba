import { Button, Section } from '../ui';
import { useCallback, useEffect, useState, type JSX } from 'react';
import { errorLabel, newIdempotencyKey } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { InventoryItem, LifeSnapshot } from '../api/types';

const LOW_THRESHOLD = 25;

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
    try {
      const key = sessionStorage.getItem(slot) ?? newIdempotencyKey();
      sessionStorage.setItem(slot, key);
      const result = await api.eat(item.productId, 1, key);
      if (sessionStorage.getItem(slot) === key) sessionStorage.removeItem(slot);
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
          <span>Energía</span>
          <strong data-testid="inventory-energy">
            {life === null ? '—' : Math.round(life.energy)}%
          </strong>
          <progress className="meter" aria-label="Energía" max={100} value={life?.energy ?? 0} />
        </article>
        <article className={`vital vital--hunger${lowClass(life?.hunger ?? null)}`}>
          <span>Saciedad</span>
          <strong data-testid="inventory-satiety">
            {life === null ? '—' : Math.round(life.hunger)}%
          </strong>
          <progress className="meter" aria-label="Saciedad" max={100} value={life?.hunger ?? 0} />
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
