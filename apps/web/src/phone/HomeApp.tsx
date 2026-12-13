import { Button } from '../ui';
import { useCallback, useEffect, useState, useRef, type JSX } from 'react';
import type { AuthSession } from '../auth/authApi';
import type { PhoneApi } from '../api/phoneApi';
import type { ClockView, EconomyWalletView, LifeSnapshot, SocialSummary } from '../api/types';
import { formatMinor, formatNumber, havanaTime, shortId } from './format';

const LOW_THRESHOLD = 25;

function lowClass(value: number | null | undefined): string {
  return value !== null && value !== undefined && value <= LOW_THRESHOLD ? ' is-low' : '';
}

export interface HomeAppProps {
  readonly api: PhoneApi;
  readonly sessionSignal?: AbortSignal;
  readonly session: AuthSession;
  readonly summary: SocialSummary | null;
  readonly onNavigate: (
    app: 'social' | 'chat' | 'economy' | 'world' | 'inventory' | 'missions' | 'institutions',
  ) => void;
  readonly onCopyId: (id: string) => void;
}

export function HomeApp({
  api,
  sessionSignal,
  session,
  summary,
  onNavigate,
  onCopyId,
}: HomeAppProps): JSX.Element {
  const [clock, setClock] = useState<ClockView | null>(null);
  const [life, setLife] = useState<LifeSnapshot | null>(null);
  const [wallet, setWallet] = useState<EconomyWalletView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generation = useRef(0);
  const loading = useRef(false);
  const load = useCallback(async (): Promise<void> => {
    if (sessionSignal?.aborted || loading.current) return;
    loading.current = true;
    const request = ++generation.current;
    try {
      const [nextClock, nextLife, nextWallet] = await Promise.allSettled([
        api.clock(),
        api.life(),
        api.wallet(),
      ]);
      if (sessionSignal?.aborted || request !== generation.current) return;
      setClock(nextClock.status === 'fulfilled' ? nextClock.value : null);
      setLife(nextLife.status === 'fulfilled' ? nextLife.value : null);
      setWallet(nextWallet.status === 'fulfilled' ? nextWallet.value : null);
      setError(
        [nextClock, nextLife, nextWallet].some((r) => r.status === 'rejected')
          ? 'No se pudo leer todo el estado del personaje.'
          : null,
      );
    } finally {
      if (request === generation.current) loading.current = false;
    }
  }, [api, sessionSignal]);

  useEffect(() => {
    void load();
    // El metabolismo avanza en el servidor aunque no haya recarga: refresca
    // las necesidades para que el jugador vea el desgaste real sin recargar.
    const timer = setInterval(() => void load(), 15_000);
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      generation.current++;
      loading.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [api, load]);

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
        <article className={`vital vital--energy${lowClass(life?.energy)}`}>
          <span>Energía</span>
          <strong data-testid="home-energy">
            {life === null ? '—' : `${Math.round(life.energy)}%`}
          </strong>
          {life !== null && (
            <progress className="meter" max={100} value={life.energy} aria-label="Energía" />
          )}
          {life !== null && life.energy <= LOW_THRESHOLD && (
            <small className="vital__warning">Energía baja: toma una siesta.</small>
          )}
        </article>
        <article className={`vital vital--hunger${lowClass(life?.hunger)}`}>
          <span>Saciedad</span>
          <strong data-testid="home-satiety">
            {life === null ? '—' : `${Math.round(life.hunger)}%`}
          </strong>
          {life !== null && (
            <progress className="meter" max={100} value={life.hunger} aria-label="Saciedad" />
          )}
          {life !== null && life.hunger <= LOW_THRESHOLD && (
            <small className="vital__warning">Tienes hambre: come algo del inventario.</small>
          )}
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
          <span className="quick-card__icon">◎</span>
          <strong>Gente</strong>
          <small>{summary === null ? 'amistades' : `${summary.friendCount} amigos`}</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--chat"
          data-testid="quick-chat"
          onClick={() => onNavigate('chat')}
        >
          <span className="quick-card__icon">✉</span>
          <strong>Mensajes</strong>
          <small>{summary === null ? 'privados' : `${summary.pendingIncoming} solicitudes`}</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--world"
          data-testid="quick-world"
          onClick={() => onNavigate('world')}
        >
          <span className="quick-card__icon">⌖</span>
          <strong>El mundo</strong>
          <small>{clock === null ? 'zona de prueba' : `tick ${formatNumber(clock.tick)}`}</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--missions"
          data-testid="quick-missions"
          onClick={() => onNavigate('missions')}
        >
          <span className="quick-card__icon">✦</span>
          <strong>Misiones</strong>
          <small>progreso y recompensas</small>
        </button>
        <button
          type="button"
          className="quick-card quick-card--inventory"
          data-testid="quick-inventory"
          onClick={() => onNavigate('inventory')}
        >
          <span className="quick-card__icon">▧</span>
          <strong>Inventario</strong>
          <small>lo que llevas</small>
        </button>
        <Button
          type="button"
          className="quick-card quick-card--institutions"
          data-testid="quick-institutions"
          onClick={() => onNavigate('institutions')}
        >
          <span className="quick-card__icon">⌂</span>
          <strong>Instituciones</strong>
          <small>hospitales, empresas, gobierno</small>
        </Button>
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
