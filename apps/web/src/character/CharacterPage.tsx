import { ConnectivityContext } from '../connectivity/ConnectivityContext';
import { useContext, useEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react';
import type { CharacterAppearance } from '@nemesis/domain';
import { Badge, Icon } from '../ui';
import type { InventoryApi, ProfileApi } from './characterApi';
import { InventoryPanel } from './InventoryPanel';
import { ProfilePanel } from './ProfilePanel';
import { onboardingApi } from './onboardingApi';
import './character.css';

type Tab = 'profile' | 'inventory';

const TABS: ReadonlyArray<{ readonly id: Tab; readonly label: string }> = [
  { id: 'profile', label: 'Perfil' },
  { id: 'inventory', label: 'Inventario' },
];

export interface CharacterPageProps {
  readonly profileApi: ProfileApi;
  readonly inventoryApi: InventoryApi;
  readonly worldId: string;
  readonly onUnauthorized?: () => void;
}

export function CharacterPage({
  profileApi,
  inventoryApi,
  worldId,
  onUnauthorized,
}: CharacterPageProps): JSX.Element {
  const [tab, setTab] = useState<Tab>('profile');
  const online = useContext(ConnectivityContext)?.isOnline ?? true;
  const [inventoryVisited, setInventoryVisited] = useState(false);
  const [appearance, setAppearance] = useState<CharacterAppearance | null>(null);

  useEffect(() => {
    let active = true;
    void onboardingApi
      .load(worldId)
      .then((result) => {
        if (active && result.ok) setAppearance(result.data.appearance);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [worldId]);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({
    profile: null,
    inventory: null,
  });

  function select(next: Tab, focus = false): void {
    setTab(next);
    if (next === 'inventory') {
      setInventoryVisited(true);
    }
    if (focus) {
      tabRefs.current[next]?.focus();
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const index = TABS.findIndex((entry) => entry.id === tab);
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = TABS[(index + delta + TABS.length) % TABS.length];
      if (next !== undefined) {
        select(next.id, true);
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      select('profile', true);
    } else if (event.key === 'End') {
      event.preventDefault();
      select('inventory', true);
    }
  }

  return (
    <section className="character-page" data-testid="character-page">
      <header className="character-page__header">
        <div>
          <p className="character-page__eyebrow">Mi personaje</p>
          <h1 className="character-page__title">Identidad y pertenencias</h1>
          <p className="character-page__intro">
            Tu perfil público y las unidades que el servidor reconoce en tu inventario. Los datos
            sensibles de la cuenta nunca se muestran aquí.
          </p>
        </div>
        <Badge tone="success">Datos del servidor</Badge>
      </header>

      <div className="character-tabs" role="tablist" aria-label="Secciones de Mi personaje">
        {TABS.map((entry) => {
          const active = entry.id === tab;
          return (
            <button
              key={entry.id}
              ref={(element) => {
                tabRefs.current[entry.id] = element;
              }}
              type="button"
              role="tab"
              id={`character-tab-${entry.id}`}
              aria-selected={active}
              aria-controls={`character-panel-${entry.id}`}
              tabIndex={active ? 0 : -1}
              className={active ? 'character-tab character-tab--active' : 'character-tab'}
              onClick={() => select(entry.id)}
              onKeyDown={onTabKeyDown}
              data-testid={`character-tab-${entry.id}`}
            >
              <Icon name={entry.id === 'profile' ? 'user' : 'box'} />
              {entry.label}
            </button>
          );
        })}
      </div>

      <div
        className="character-tabpanel"
        role="tabpanel"
        id="character-panel-profile"
        aria-labelledby="character-tab-profile"
        tabIndex={0}
        hidden={tab !== 'profile'}
      >
        <ProfilePanel
          api={profileApi}
          worldId={worldId}
          onUnauthorized={onUnauthorized}
          appearance={appearance}
        />
      </div>

      <div
        className="character-tabpanel"
        role="tabpanel"
        id="character-panel-inventory"
        aria-labelledby="character-tab-inventory"
        tabIndex={0}
        hidden={tab !== 'inventory'}
      >
        {!online && <p role="status">Inventario sin confirmar.</p>}
        {online && inventoryVisited && (
          <InventoryPanel api={inventoryApi} worldId={worldId} onUnauthorized={onUnauthorized} />
        )}
      </div>
    </section>
  );
}
