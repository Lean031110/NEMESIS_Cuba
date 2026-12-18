import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { MissionProgressView } from '../api/types';
import { formatMinor } from './format';

export function MissionsApp({
  api,
  sessionSignal,
  onChanged,
}: {
  readonly api: PhoneApi;
  readonly sessionSignal?: AbortSignal | undefined;
  readonly onChanged: () => void;
}): JSX.Element {
  const [missions, setMissions] = useState<MissionProgressView[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const generation = useRef(0);
  const load = useCallback(async (): Promise<void> => {
    if (sessionSignal?.aborted) return;
    const id = ++generation.current;
    const current = () => !sessionSignal?.aborted && id === generation.current;
    try {
      const response = await api.missions();
      if (current()) {
        setError(null);
        setMissions(response.items);
      }
    } catch (caught) {
      if (current()) setError(errorLabel(caught));
    }
  }, [api, sessionSignal]);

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
      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}
      <section className="list-stack">
        {missions.length === 0 && <p className="muted">No hay misiones activas todavía.</p>}
        {missions.map((mission) => {
          const percent = Math.min(
            100,
            Math.round((mission.current / Math.max(1, mission.target)) * 100),
          );
          return (
            <article key={mission.missionId} className="mission-card">
              <div className="mission-card__head">
                <div>
                  <strong>{mission.title}</strong>
                  <p className="muted small">{mission.description}</p>
                </div>
                <span className="tag">{formatMinor(mission.rewardCupMinor)}</span>
              </div>
              <progress
                className="meter meter--wide"
                max={100}
                value={percent}
                aria-label={`Progreso de ${mission.title}`}
              />
              <div className="mission-card__foot">
                <small>
                  {mission.current} / {mission.target}
                </small>
                {mission.claimStatus === 'paid' ? (
                  <span className="tag tag--ok">pagada</span>
                ) : mission.completed ? (
                  <button
                    type="button"
                    className="primary small"
                    disabled={busy !== null}
                    onClick={() => void claim(mission)}
                  >
                    {busy === mission.missionId ? 'Pagando…' : 'Reclamar'}
                  </button>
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
