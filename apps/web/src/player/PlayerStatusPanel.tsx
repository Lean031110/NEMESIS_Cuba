import { useEffect, useRef, useState, type JSX } from 'react';
import { formatHavanaDate, formatHavanaTime, formatMinorUnits } from '@nemesis/domain';
import { apiErrorMessage } from '../api/messages';
import type { ApiFailure } from '../api/client';
import { Badge, Button, Card, EmptyState, Icon, Meter, StatusBanner } from '../ui';
import type { PlayerStatusApi, PlayerStatusLoad } from './playerStatusApi';
import { isSiestaActive, meterToneFor, moodLabel, siestaRemainingLabel } from './statusView';

export interface PlayerStatusPanelProps {
  readonly api: PlayerStatusApi;
  readonly worldId: string;
  readonly onUnauthorized?: () => void;
}

const SECTION_NAMES = {
  life: 'necesidades',
  wallet: 'cartera',
  clock: 'reloj del mundo',
} as const;

function isUnauthorized(failure: ApiFailure): boolean {
  return failure.status === 401;
}

function SectionFailure({
  failure,
  section,
  onRetry,
}: {
  readonly failure: ApiFailure;
  readonly section: string;
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <StatusBanner
      tone="danger"
      title={`No se pudo cargar ${section}`}
      action={
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Reintentar
        </Button>
      }
    >
      {apiErrorMessage(failure)}
    </StatusBanner>
  );
}

export function PlayerStatusPanel({
  api,
  worldId,
  onUnauthorized,
}: PlayerStatusPanelProps): JSX.Element {
  const [status, setStatus] = useState<PlayerStatusLoad | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const unauthorizedRef = useRef(onUnauthorized);
  unauthorizedRef.current = onUnauthorized;
  const unauthorizedNotified = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    unauthorizedNotified.current = false;
    setLoading(true);

    void api
      .load(worldId, controller.signal)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setStatus(result);
        setUpdatedAt(Date.now());
        setLoading(false);
        const unauthorized = [result.life, result.wallet, result.clock].some(
          (entry) => !entry.ok && isUnauthorized(entry),
        );
        if (unauthorized && !unauthorizedNotified.current) {
          unauthorizedNotified.current = true;
          unauthorizedRef.current?.();
        }
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setLoading(false);
        setStatus(null);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [api, worldId, reloadKey]);

  const life = status?.life.ok === true ? status.life.data : null;
  const siestaActive = life !== null && isSiestaActive(life.siesta, nowMs);

  useEffect(() => {
    if (!siestaActive) {
      return undefined;
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [siestaActive]);

  function refresh(): void {
    setNowMs(Date.now());
    setReloadKey((value) => value + 1);
  }

  const firstFailure: ApiFailure | null =
    status === null
      ? null
      : !status.life.ok
        ? status.life
        : !status.wallet.ok
          ? status.wallet
          : !status.clock.ok
            ? status.clock
            : null;
  const allFailed = status !== null && !status.life.ok && !status.wallet.ok && !status.clock.ok;

  return (
    <Card
      className="player-status"
      labelledBy="player-status-title"
      title="Tu estado"
      subtitle="Confirmado por el servidor"
      actions={
        <Button
          size="sm"
          variant="secondary"
          onClick={refresh}
          loading={loading}
          aria-label="Actualizar estado del jugador"
          data-testid="player-status-refresh"
        >
          <Icon name="refresh" />
          Actualizar
        </Button>
      }
    >
      {loading && status === null && (
        <div className="player-status__loading" data-testid="player-status-loading">
          <span className="nc-skeleton" style={{ width: '60%' }} />
          <span className="nc-skeleton" style={{ width: '85%' }} />
          <span className="nc-skeleton" style={{ width: '45%' }} />
          <p className="nc-field__hint">Consultando vida, cartera y reloj del mundo…</p>
        </div>
      )}

      {status === null && !loading && (
        <EmptyState title="Sin datos del servidor">
          No se pudo recuperar tu estado. Comprueba la conexión y vuelve a intentarlo.
        </EmptyState>
      )}

      {allFailed && firstFailure !== null && (
        <StatusBanner tone="danger" title="No se pudo cargar tu estado">
          {apiErrorMessage(firstFailure)}
        </StatusBanner>
      )}

      {status !== null && !allFailed && (
        <div className="player-status__grid" data-testid="player-status-content">
          <section className="player-status__section" aria-labelledby="player-status-life">
            <h3 className="player-status__heading" id="player-status-life">
              Necesidades
            </h3>
            {status.life.ok ? (
              <>
                <div className="player-status__chips">
                  <Badge tone={life !== null && life.mood === 'bien' ? 'success' : 'info'}>
                    Ánimo: {moodLabel(status.life.data.mood)}
                  </Badge>
                  {siestaActive && status.life.data.siesta !== null && (
                    <Badge tone="info">
                      <Icon name="moon" /> Siesta{' '}
                      {siestaRemainingLabel(status.life.data.siesta, nowMs)}
                    </Badge>
                  )}
                </div>
                <Meter
                  label="Energía"
                  value={status.life.data.energy}
                  tone={meterToneFor(status.life.data.energy)}
                  hint="Se recupera con la siesta."
                  testId="meter-energy"
                />
                <Meter
                  label="Saciedad"
                  value={status.life.data.hunger}
                  tone={meterToneFor(status.life.data.hunger)}
                  hint="100 significa saciado; baja con el tiempo."
                  testId="meter-hunger"
                />
              </>
            ) : (
              <SectionFailure
                failure={status.life}
                section={SECTION_NAMES.life}
                onRetry={refresh}
              />
            )}
          </section>

          <section className="player-status__section" aria-labelledby="player-status-wallet">
            <h3 className="player-status__heading" id="player-status-wallet">
              Cartera
            </h3>
            {status.wallet.ok ? (
              <>
                <div className="player-status__balance" data-testid="balance-cup">
                  <span className="player-status__balance-label">
                    CUP <Badge tone="gold">ficticio</Badge>
                  </span>
                  <strong className="player-status__balance-amount">
                    {formatMinorUnits(status.wallet.data.balances.CUP, 'CUP')}
                  </strong>
                </div>
                <dl className="player-status__secondary-balances">
                  <div>
                    <dt>NEM</dt>
                    <dd>{formatMinorUnits(status.wallet.data.balances.NEM, 'NEM')}</dd>
                  </div>
                  <div>
                    <dt>CUP-R</dt>
                    <dd>{formatMinorUnits(status.wallet.data.balances['CUP-R'], 'CUP-R')}</dd>
                  </div>
                </dl>
                <p className="nc-field__hint">
                  El saldo lo confirma el servidor; la interfaz no calcula importes.
                </p>
              </>
            ) : (
              <SectionFailure
                failure={status.wallet}
                section={SECTION_NAMES.wallet}
                onRetry={refresh}
              />
            )}
          </section>

          <section className="player-status__section" aria-labelledby="player-status-clock">
            <h3 className="player-status__heading" id="player-status-clock">
              Reloj del mundo
            </h3>
            {status.clock.ok ? (
              <>
                <div className="player-status__clock" data-testid="world-clock">
                  <span className="player-status__clock-time">
                    {formatHavanaTime(status.clock.data.worldTimeMs)}
                  </span>
                  <span className="player-status__clock-date">
                    {formatHavanaDate(status.clock.data.worldTimeMs)}
                  </span>
                  <Badge tone={status.clock.data.paused ? 'warning' : 'success'}>
                    {status.clock.data.paused ? 'Pausado' : 'En marcha'}
                  </Badge>
                </div>
                {status.clock.data.paused && status.clock.data.pauseReason !== null && (
                  <p className="nc-field__hint">Motivo: {status.clock.data.pauseReason}</p>
                )}
              </>
            ) : (
              <SectionFailure
                failure={status.clock}
                section={SECTION_NAMES.clock}
                onRetry={refresh}
              />
            )}
          </section>

          {updatedAt !== null && (
            <p className="player-status__updated" aria-live="polite">
              Actualizado a las {formatHavanaTime(updatedAt)}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
