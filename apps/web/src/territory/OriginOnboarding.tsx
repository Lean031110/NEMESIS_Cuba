import { useEffect, useState, type JSX } from 'react';
import { errorLabel } from '../api/client';
import { OriginTerritorySelector, type OriginSelection } from './OriginTerritorySelector';
import { getCharacterOrigin, saveCharacterOrigin } from './originApi';
import './territory.css';

export interface OriginOnboardingProps {
  /** Se llama solo cuando el servidor confirma un origen guardado. */
  readonly onCompleted: () => void | Promise<void>;
}

type Status = 'loading' | 'ready' | 'saving' | 'conflict' | 'error';

/**
 * Paso de onboarding de personaje (doc 47 §5.2).
 *
 * Se muestra después de verificar la cuenta y antes de entrar al mundo. El
 * jugador elige una de las 15 provincias o el municipio especial. No se puede
 * saltar: sin origen no se monta el mundo. La selección se conserva si falla el
 * guardado y el botón de reintento usa la API real.
 *
 * Un personaje antiguo con `originTerritoryId = null` recibe este mismo paso y
 * conserva cuenta, identidad, inventario y posición: aquí solo se escribe la
 * columna de origen.
 */
export function OriginOnboarding({ onCompleted }: OriginOnboardingProps): JSX.Element {
  const [status, setStatus] = useState<Status>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);

  function load(): void {
    setStatus('loading');
    setLoadError(null);
    void getCharacterOrigin()
      .then((view) => {
        if (view.originTerritoryId !== null) {
          // Ya tiene origen (por ejemplo, otra pestaña lo guardó): no se
          // vuelve a pedir y se refresca la sesión.
          void onCompleted();
          return;
        }
        setStatus('ready');
      })
      .catch((error: unknown) => {
        setLoadError(errorLabel(error));
        setStatus('error');
      });
  }

  useEffect(() => {
    load();
    // Solo al montar: el usuario reintenta con el botón.
  }, []);

  async function submit(
    selection: OriginSelection,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    setStatus('saving');
    setConflictNotice(null);
    try {
      const saved = await saveCharacterOrigin(selection.territoryId);
      if (saved.originTerritoryId !== selection.territoryId) {
        setStatus('ready');
        return {
          ok: false,
          message: 'El servidor no confirmó el origen elegido. Inténtalo de nuevo.',
        };
      }
      setStatus('ready');
      await onCompleted();
      return { ok: true };
    } catch (error) {
      const message = errorLabel(error);
      setStatus('ready');
      if (message.includes('ya está establecido')) {
        setConflictNotice(message);
      }
      return { ok: false, message };
    }
  }

  return (
    <section className="origin-onboarding" data-testid="origin-onboarding" aria-live="polite">
      <div className="origin-onboarding__card">
        <p className="eyebrow">Creación de personaje</p>
        <h2>¿De qué territorio procede tu personaje?</h2>
        <p className="muted small">
          Elige una provincia o el municipio especial. Es un dato de procedencia, no tu ubicación
          actual: podrás moverte por el mundo sin cambiar tu origen.
        </p>
        <p className="muted small">
          Solo se guarda el territorio. No pedimos dirección, teléfono ni ningún otro dato personal
          en este paso.
        </p>

        {status === 'loading' && <p className="muted small">Comprobando tu personaje…</p>}

        {status === 'error' && (
          <div className="origin-onboarding__error">
            <p className="inline-error" role="alert" data-testid="origin-onboarding-error">
              No se pudo leer tu personaje: {loadError}
            </p>
            <button type="button" className="ghost small" onClick={load}>
              Reintentar
            </button>
          </div>
        )}

        {(status === 'ready' || status === 'saving' || status === 'conflict') && (
          <>
            <OriginTerritorySelector onSubmit={submit} disabled={status === 'saving'} />
            {status === 'conflict' && conflictNotice !== null && (
              <div className="origin-onboarding__conflict">
                <p className="inline-error" role="alert">
                  {conflictNotice}
                </p>
                <button
                  type="button"
                  className="primary small"
                  data-testid="origin-use-saved"
                  onClick={() => void onCompleted()}
                >
                  Continuar con mi origen guardado
                </button>
              </div>
            )}
          </>
        )}

        <p className="muted small">
          No puedes entrar al mundo hasta confirmar tu territorio de origen.
        </p>
      </div>
    </section>
  );
}
