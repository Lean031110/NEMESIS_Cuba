import { useEffect, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { InventoryItem } from '../api/types';

export function InventoryApp({ api }: { readonly api: PhoneApi }): JSX.Element {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .inventory()
      .then((response) => {
        if (active) setItems(response.items);
      })
      .catch((caught) => {
        if (active) setError(errorLabel(caught));
      });
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <div className="app-scroll" data-testid="inventory-app">
      <section className="page-heading">
        <p className="eyebrow">Lo que llevas</p>
        <h2>Inventario</h2>
        <p className="muted small">
          Cada transferencia, compra o consumo lo valida el servidor. La capacidad y las existencias
          no se editan desde aquí.
        </p>
      </section>
      {error !== null && <p className="inline-error">{error}</p>}
      {items.length === 0 && error === null && (
        <div className="empty-state">
          <strong>La mochila está vacía.</strong>
          <p>Compra en la bodega o recibe un objeto de otra persona.</p>
        </div>
      )}
      <section className="inventory-grid">
        {items.map((item) => (
          <article key={item.productId} className="inventory-item">
            <span className="inventory-item__icon">▧</span>
            <strong>{item.displayName}</strong>
            <span>
              {item.units} {item.unit}
            </span>
          </article>
        ))}
      </section>
    </div>
  );
}
