import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { MissionProgressView } from '../api/types';
import { Badge, Button, StatusBanner } from '../ui';
import { formatMinor } from './format';

export function MissionsApp({
  api,
  onChanged,
}: {
  readonly api: PhoneApi;
  readonly onChanged: () => void;
}): JSX.Element {
  const [missions, setMissions] = useState<MissionProgressView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const pending = useRef<{ api: PhoneApi; response: ReturnType<PhoneApi['missions']> } | null>(
    null,
  );
  const generation = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    const request = ++generation.current;
    setLoading(true);
    try {
      // StrictMode reinstala el efecto: compartir solo la lectura en curso de esta sesión.
      if (pending.current?.api !== api) pending.current = { api, response: api.missions() };
      const response = await pending.current.response;
      if (request !== generation.current) return;
      setMissions(response.items);
      setError(null);
    } catch (caught) {
      if (request === generation.current) setError(errorLabel(caught));
    } finally {
      if (request === generation.current) {
        pending.current = null;
        setLoading(false);
      }
    }
  }, [api]);

  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);

  async function claim(mission: MissionProgressView): Promise<void> {
    setBusy(mission.missionId);
    setError(null);
    setNotice(null);
    try {
      const result = await api.claimMission(mission.missionId);
      setNotice(`Recompensa pagada: ${formatMinor(result.rewardCupMinor)}.`);
      await load();
      onChanged();
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className="app-scroll"
      data-testid="missions-app"
      role="region"
      aria-labelledby="missions-title"
      aria-busy={loading || busy !== null || undefined}
      tabIndex={0}
    >
      <section className="page-heading">
        <p className="eyebrow">Objetivos del barrio</p>
        <h2 id="missions-title">Misiones</h2>
        <p className="muted small">
          El progreso lo cuenta el servidor. La recompensa se paga una sola vez y queda en el libro
          contable.
        </p>
      </section>
      {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}
      {notice !== null && <StatusBanner tone="success">{notice}</StatusBanner>}
      <section className="list-stack" aria-label="Lista de misiones">
        {loading && missions.length === 0 && (
          <StatusBanner tone="info">Cargando misiones…</StatusBanner>
        )}
        {!loading && error === null && missions.length === 0 && (
          <p className="muted">No hay misiones activas todavía.</p>
        )}
        {missions.map((mission) => {
          const percent = Math.min(
            100,
            Math.round((mission.current / Math.max(1, mission.target)) * 100),
          );
          const titleId = `mission-title-${mission.missionId}`;
          return (
            <article key={mission.missionId} className="mission-card" aria-labelledby={titleId}>
              <div className="mission-card__head">
                <div>
                  <strong id={titleId}>{mission.title}</strong>
                  <p className="muted small">{mission.description}</p>
                </div>
                <Badge tone="gold">{formatMinor(mission.rewardCupMinor)}</Badge>
              </div>
              <progress
                className="meter meter--wide"
                max={100}
                value={percent}
                aria-label={`Progreso de ${mission.title}`}
                aria-valuetext={`${mission.current} de ${mission.target}`}
              />
              <div className="mission-card__foot">
                <small>
                  {mission.current} / {mission.target}
                </small>
                {mission.claimStatus === 'paid' ? (
                  <Badge tone="success">pagada</Badge>
                ) : mission.completed ? (
                  <Button
                    variant="primary"
                    disabled={busy !== null}
                    aria-busy={busy === mission.missionId || undefined}
                    onClick={() => void claim(mission)}
                  >
                    {busy === mission.missionId ? 'Pagando…' : 'Reclamar'}
                  </Button>
                ) : (
                  <small>en progreso</small>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
