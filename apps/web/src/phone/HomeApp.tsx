import { useEffect, useState, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import type { PhoneApi } from '../api/phoneApi';
import type { ClockView, EconomyWalletView, LifeSnapshot, SocialSummary } from '../api/types';
import { PackIcon } from '../game/assets/PackIcon';
import { formatMinor, formatNumber, havanaTime, shortId } from './format';

export interface HomeAppProps {
  readonly api: PhoneApi;
  readonly session: AuthSession;
  readonly summary: SocialSummary | null;
  readonly onNavigate: (
    app: 'social' | 'chat' | 'economy' | 'world' | 'inventory' | 'missions',
  ) => void;
  readonly onCopyId: (id: string) => void;
}

export function HomeApp({
  api,
  session,
  summary,
  onNavigate,
  onCopyId,
}: HomeAppProps): JSX.Element {
  const [clock, setClock] = useState<ClockView | null>(null);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [wallet, setWallet] = useState<EconomyWalletView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([api.clock(), api.life(), api.wallet()])
      .then(([nextClock, nextLife, nextWallet]) => {
        if (!active) return;
        setClock(nextClock);
        setLife(nextLife);
        setWallet(nextWallet);
      })
      .catch(() => {
        if (active) setError('No se pudo leer el estado del personaje.');
      });
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <div className="app-scroll home-app" data-testid="home-app">
      <section className="home-hero">
        <div className="home-hero__sun" aria-hidden="true" />
        <p className="eyebrow">La Habana · {havanaTime()}</p>
        <h2>Buenas, {session.character.name}</h2>
        <p className="muted">
          Tu personaje ya está en el mundo. Comparte tu ID para que otra persona te agregue y puedan
          hablar.
        </p>
        <button
          type="button"
          className="id-chip"
          onClick={() => onCopyId(session.character.characterId)}
        >
          <span>ID del personaje</span>
          <strong>{shortId(session.character.characterId)}</strong>
          <span className="id-chip__action">copiar</span>
        </button>
      </section>

      {error !== null && <p className="inline-error">{error}</p>}

      <section className="vitals" aria-label="Estado del personaje">
        <article className="vital vital--energy">
          <span>Energía</span>
          <strong>{life === null ? '—' : Math.round(life.energy)}%</strong>
          <progress className="meter" max={100} value={life?.energy ?? 0} aria-label="Energía" />
        </article>
        <article className="vital vital--hunger">
          <span>Saciedad</span>
          <strong>{life === null ? '—' : Math.round(life.hunger)}%</strong>
          <progress className="meter" max={100} value={life?.hunger ?? 0} aria-label="Saciedad" />
        </article>
        <article className="vital vital--cup">
          <span>Cartera CUP</span>
          <strong>{wallet === null ? '—' : formatMinor(wallet.balances.CUP)}</strong>
          <button type="button" className="text-action" onClick={() => onNavigate('economy')}>
            ir a la bodega
          </button>
        </article>
      </section>

      <section className="quick-grid">
        <button
          type="button"
          className="quick-card quick-card--social"
          data-testid="quick-social"
          onClick={() => onNavigate('social')}
        >
          <span className="quick-card__icon">
            <PackIcon assetId="ui-app-098" fallback="◎" size={24} />
          </span>
          <strong>Gente</strong>
          <small>{summary === null ? 'amistades' : `${summary.friendCount} amigos`}</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--chat"
          data-testid="quick-chat"
          onClick={() => onNavigate('chat')}
        >
          <span className="quick-card__icon">
            <PackIcon assetId="ui-app-026" fallback="✉" size={24} />
          </span>
          <strong>Mensajes</strong>
          <small>{summary === null ? 'privados' : `${summary.pendingIncoming} solicitudes`}</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--world"
          data-testid="quick-world"
          onClick={() => onNavigate('world')}
        >
          <span className="quick-card__icon">
            <PackIcon assetId="ui-app-058" fallback="⌖" size={24} />
          </span>
          <strong>El mundo</strong>
          <small>{clock === null ? 'zona de prueba' : `tick ${formatNumber(clock.tick)}`}</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--missions"
          data-testid="quick-missions"
          onClick={() => onNavigate('missions')}
        >
          <span className="quick-card__icon">
            <PackIcon assetId="ui-app-066" fallback="✦" size={24} />
          </span>
          <strong>Misiones</strong>
          <small>progreso y recompensas</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--inventory"
          data-testid="quick-inventory"
          onClick={() => onNavigate('inventory')}
        >
          <span className="quick-card__icon">
            <PackIcon assetId="ui-misc-050" fallback="▧" size={24} />
          </span>
          <strong>Inventario</strong>
          <small>lo que llevas</small>
        </button>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h3>Tu mundo ahora</h3>
          <span className="live-dot">en vivo</span>
        </div>
        <p className="muted small">
          El reloj del servidor sigue aunque cierres la pestaña. La siesta detiene tu tiempo de
          personaje, no el del mundo.
        </p>
        <dl className="stat-row">
          <div>
            <dt>Tiempo de mundo</dt>
            <dd>{clock === null ? '—' : new Date(clock.worldTimeMs).toLocaleString('es-CU')}</dd>
          </div>
          <div>
            <dt>Ánimo</dt>
            <dd>{life?.mood ?? '—'}</dd>
          </div>
          <div>
            <dt>Siesta</dt>
            <dd>
              {life?.siesta !== null &&
              life?.siesta !== undefined &&
              Date.now() < life.siesta.endsAtMs
                ? 'en curso'
                : 'no'}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
