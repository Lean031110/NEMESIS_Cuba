import { useEffect, useRef, useState, type JSX } from 'react';
import type { ApiFailure } from '../api/client';
import { apiErrorMessage } from '../api/messages';
import { Badge, Button, Card, EmptyState, Icon, Spinner, StatusBanner } from '../ui';
import type { InventoryApi, InventoryItem, InventoryView } from './characterApi';
import { categoryLabel, inventoryIcon, inventoryItemLabel, quantityLabel } from './inventoryView';

export interface InventoryPanelProps {
  readonly api: InventoryApi;
  readonly worldId: string;
  readonly onUnauthorized?: () => void;
}

function InventoryCard({ item }: { readonly item: InventoryItem }): JSX.Element {
  return (
    <li
      className="inventory-card"
      data-testid="inventory-item"
      data-product-id={item.productId}
      aria-label={inventoryItemLabel(item)}
    >
      <span className="inventory-card__icon" aria-hidden="true">
        <Icon name={inventoryIcon(item.category)} />
      </span>
      <div className="inventory-card__body">
        <p className="inventory-card__name">{item.displayName}</p>
        <Badge tone="info">{categoryLabel(item.category)}</Badge>
      </div>
      <p className="inventory-card__quantity">{quantityLabel(item)}</p>
      <span className="inventory-card__version">v{item.version}</span>
    </li>
  );
}

export function InventoryPanel({ api, worldId, onUnauthorized }: InventoryPanelProps): JSX.Element {
  const [inventory, setInventory] = useState<InventoryView | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const unauthorizedRef = useRef(onUnauthorized);
  unauthorizedRef.current = onUnauthorized;

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setFailure(null);

    void api
      .loadInventory(worldId, controller.signal)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setLoading(false);
        if (result.ok) {
          setInventory(result.data);
        } else {
          setFailure(result);
          if (result.status === 401) {
            unauthorizedRef.current?.();
          }
        }
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setLoading(false);
        setFailure({ ok: false, status: 0, error: 'transport' });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [api, worldId, reloadKey]);

  const count = inventory?.items.length ?? 0;

  return (
    <Card
      className="inventory-panel"
      title="Inventario"
      subtitle="Unidades que el servidor confirma para tu personaje. No se pueden editar desde aquí."
      actions={
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
          data-testid="inventory-refresh"
        >
          <Icon name="refresh" />
          Actualizar
        </Button>
      }
    >
      {loading && (
        <div className="character-loading" data-testid="inventory-loading">
          <Spinner label="Cargando inventario" />
          <span>Cargando tu inventario…</span>
        </div>
      )}

      {!loading && failure !== null && (
        <StatusBanner
          tone="danger"
          title="No se pudo cargar el inventario"
          testId="inventory-error"
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              Reintentar
            </Button>
          }
        >
          {apiErrorMessage(failure)}
        </StatusBanner>
      )}

      {!loading && failure === null && inventory !== null && inventory.items.length === 0 && (
        <EmptyState
          title="Tu inventario está vacío"
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setReloadKey((value) => value + 1)}
              data-testid="inventory-empty-refresh"
            >
              Volver a consultar
            </Button>
          }
        >
          El servidor no reporta objetos en este momento. Compra, recibe o produce algo y vuelve a
          consultar.
        </EmptyState>
      )}

      {!loading && failure === null && inventory !== null && inventory.items.length > 0 && (
        <div data-testid="inventory-content">
          <p className="inventory-panel__count">
            {count === 1 ? '1 tipo de objeto' : `${count} tipos de objeto`}
          </p>
          <ul className="inventory-grid">
            {inventory.items.map((item) => (
              <InventoryCard key={item.productId} item={item} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
