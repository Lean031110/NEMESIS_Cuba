import { useCallback, useEffect, useMemo, useState, type JSX } from 'react';
import {
  APPEARANCE_CATEGORIES,
  DEFAULT_APPEARANCE,
  appearanceOption,
  type AppearanceCategoryId,
  type CharacterAppearance,
} from '@nemesis/domain';
import {
  firstLevelTerritories,
  fichaOf,
  getTerritory,
  listMunicipalities,
} from '@nemesis/territory';
import { useApi } from '../../api/useApi';
import { ActionLink } from '../../app/components/ActionLink';
import { useRouter } from '../../app/router';
import { ROUTES } from '../../app/routes';
import { onboardingApi, onboardingErrorMessage, type OnboardingView } from '../onboardingApi';
import { useSession } from '../../session/SessionProvider';
import { Badge, Button, Card, Field, Spinner, StatusBanner } from '../../ui';
import { AvatarPreview } from './AvatarPreview';
import { formatTimestamp } from '../../public/components/content';
import './onboarding.css';

const STEPS = [
  { id: 'intro', label: 'Presentación' },
  { id: 'identity', label: 'Identidad' },
  { id: 'appearance', label: 'Apariencia' },
  { id: 'origin', label: 'Origen' },
  { id: 'summary', label: 'Resumen' },
  { id: 'confirm', label: 'Confirmación' },
] as const;

const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} '.-]{1,30}$/u;

function nameIsValid(value: string): boolean {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length >= 3 && trimmed.length <= 32 && NAME_PATTERN.test(trimmed);
}

function appearanceLabels(appearance: CharacterAppearance): ReadonlyArray<{
  readonly category: string;
  readonly label: string;
}> {
  return APPEARANCE_CATEGORIES.map((category) => ({
    category: category.label,
    label:
      appearanceOption(category.id, appearance[category.id as AppearanceCategoryId])?.label ??
      appearance[category.id as AppearanceCategoryId],
  }));
}

function SummaryScreen({
  view,
  onContinue,
}: {
  readonly view: OnboardingView;
  readonly onContinue: () => void;
}): JSX.Element {
  return (
    <Card className="onboarding-success">
      <Badge tone="success">Personaje configurado</Badge>
      <h1>Tu historia empieza en {view.origin?.label ?? 'Cuba'}</h1>
      <p>
        El servidor confirmó el nombre, la apariencia y el origen. Esta configuración queda
        bloqueada: un cambio posterior requerirá un contrato nuevo.
      </p>
      <dl className="onboarding-summary">
        <div>
          <dt>Nombre visible</dt>
          <dd>{view.displayName}</dd>
        </div>
        <div>
          <dt>Origen</dt>
          <dd>{view.origin?.label ?? 'Sin origen'}</dd>
        </div>
        <div>
          <dt>Confirmado</dt>
          <dd>{view.completedAt === null ? 'Ahora' : formatTimestamp(view.completedAt)}</dd>
        </div>
      </dl>
      <div className="onboarding-nav">
        <Button variant="primary" onClick={onContinue}>
          Entrar al mundo
        </Button>
        <ActionLink to={ROUTES.character}>Ver mi personaje</ActionLink>
      </div>
    </Card>
  );
}

export function CharacterOnboardingPage(): JSX.Element {
  const { session } = useSession();
  const { navigate } = useRouter();
  const worldId = session?.character.worldId ?? '';
  const load = useCallback((signal: AbortSignal) => onboardingApi.load(worldId, signal), [worldId]);
  const onboarding = useApi(load, [worldId]);

  const [step, setStep] = useState(0);
  const [initialized, setInitialized] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [appearance, setAppearance] = useState<CharacterAppearance>(DEFAULT_APPEARANCE);
  const [provinceId, setProvinceId] = useState('');
  const [municipalityId, setMunicipalityId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<OnboardingView | null>(null);

  useEffect(() => {
    if (onboarding.state.status !== 'ready' || initialized) return;
    const view = onboarding.state.data;
    setDisplayName(view.displayName);
    setAppearance(view.appearance ?? DEFAULT_APPEARANCE);
    setProvinceId(view.origin?.provinceId ?? '');
    setMunicipalityId(view.origin?.municipalityId ?? null);
    setInitialized(true);
  }, [onboarding.state, initialized]);

  const firstLevel = useMemo(() => firstLevelTerritories(), []);
  const province = provinceId === '' ? null : getTerritory(provinceId);
  const municipalities = province?.type === 'province' ? listMunicipalities(province.id) : [];
  const originValid =
    province !== null &&
    (province.type === 'special-municipality' ||
      (municipalityId !== null && municipalityId !== ''));
  const nameValid = nameIsValid(displayName);

  function setProvince(nextId: string): void {
    setProvinceId(nextId);
    setMunicipalityId(null);
  }

  function chooseAppearance(category: AppearanceCategoryId, key: string): void {
    setAppearance((current) => ({ ...current, [category]: key }));
  }

  function go(next: number): void {
    setError(null);
    setStep(Math.max(0, Math.min(STEPS.length - 1, next)));
  }

  async function save(): Promise<void> {
    if (busy || !originValid || !nameValid) return;
    setBusy(true);
    setError(null);
    const result = await onboardingApi.save(worldId, {
      displayName: displayName.trim(),
      origin: { provinceId, municipalityId },
      appearance,
    });
    setBusy(false);
    if (result.ok) {
      setSaved(result.data.onboarding);
      return;
    }
    setError(onboardingErrorMessage(result.error, result.status));
    if (result.error === 'onboarding_locked') {
      onboarding.reload();
    }
  }

  if (onboarding.state.status === 'loading') {
    return (
      <div className="onboarding-shell" role="status" aria-live="polite">
        <Spinner label="Cargando tu personaje" />
        <p>Cargando la configuración de tu personaje…</p>
      </div>
    );
  }

  if (onboarding.state.status === 'error') {
    return (
      <div className="onboarding-shell">
        <StatusBanner tone="danger">No se pudo cargar la configuración del personaje.</StatusBanner>
        <Button variant="secondary" onClick={onboarding.reload}>
          Reintentar
        </Button>
      </div>
    );
  }

  if (saved !== null) {
    return (
      <div className="onboarding-shell">
        <SummaryScreen view={saved} onContinue={() => navigate(ROUTES.play)} />
      </div>
    );
  }

  if (onboarding.state.data.completed) {
    return (
      <div className="onboarding-shell">
        <SummaryScreen view={onboarding.state.data} onContinue={() => navigate(ROUTES.play)} />
        <p className="muted">
          La configuración inicial ya está confirmada. Si necesitas cambiar un dato, abre un reporte
          para que el equipo lo evalúe.
        </p>
      </div>
    );
  }

  const current = STEPS[step]!;
  const provinceFicha = province === null ? null : fichaOf(province.id);

  return (
    <div className="onboarding-shell">
      <header className="onboarding-head">
        <p className="onboarding-head__eyebrow">Configuración inicial</p>
        <h1 className="onboarding-head__title">Tu personaje en NÉMESIS CUBA</h1>
        <p className="onboarding-head__text">
          El registro ya creó tu personaje. Aquí eliges cómo se presenta y de dónde viene. Solo se
          guarda cuando el servidor confirma.
        </p>
      </header>

      <ol className="stepper" aria-label="Pasos de la configuración">
        {STEPS.map((entry, index) => (
          <li
            key={entry.id}
            className={
              index === step
                ? 'stepper__item stepper__item--active'
                : index < step
                  ? 'stepper__item stepper__item--done'
                  : 'stepper__item'
            }
            aria-current={index === step ? 'step' : undefined}
          >
            <span className="stepper__number">{index + 1}</span>
            <span className="stepper__label">{entry.label}</span>
          </li>
        ))}
      </ol>

      {error !== null && <StatusBanner tone="danger">{error}</StatusBanner>}

      <div className="onboarding-grid">
        <Card className="onboarding-panel">
          <h2>
            Paso {step + 1} · {current.label}
          </h2>

          {step === 0 && (
            <div className="onboarding-intro">
              <p>
                Estás a punto de empezar tu historia. Tu personaje vivirá en un barrio, tendrá
                necesidades, trabajo y relaciones. El mundo recordará lo que hagas.
              </p>
              <ul className="plain-list">
                <li>Una cuenta tiene un personaje activo en esta fase.</li>
                <li>El origen se guarda con el catálogo administrativo de Cuba.</li>
                <li>La apariencia se elige de un catálogo recuperable, sin claves inventadas.</li>
                <li>Después de confirmar, la configuración queda bloqueada.</li>
              </ul>
              <p className="muted">
                Cuenta: {session?.account.username} · Mundo: {worldId}
              </p>
            </div>
          )}

          {step === 1 && (
            <div className="onboarding-form">
              <Field
                id="character-name"
                label="Nombre visible"
                hint="Entre 3 y 32 caracteres. Puede incluir espacios, apóstrofes y puntos."
                error={displayName !== '' && !nameValid ? 'El nombre no es válido.' : undefined}
              >
                {(control) => (
                  <input
                    {...control}
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    autoComplete="nickname"
                    maxLength={32}
                  />
                )}
              </Field>
              <p className="muted">
                El nombre de usuario de la cuenta no se publica automáticamente: este es el nombre
                visible del personaje.
              </p>
            </div>
          )}

          {step === 2 && (
            <div className="appearance-editor">
              {APPEARANCE_CATEGORIES.map((category) => (
                <fieldset key={category.id} className="appearance-group">
                  <legend>{category.label}</legend>
                  <div className="appearance-options">
                    {category.options.map((option) => {
                      const active = appearance[category.id] === option.key;
                      return (
                        <button
                          key={option.key}
                          type="button"
                          className={
                            active
                              ? 'appearance-option appearance-option--active'
                              : 'appearance-option'
                          }
                          aria-pressed={active}
                          onClick={() => chooseAppearance(category.id, option.key)}
                        >
                          <span
                            className="appearance-option__swatch"
                            style={{
                              background:
                                category.id === 'skin' ||
                                category.id === 'hairColor' ||
                                category.id === 'outfit'
                                  ? option.preview
                                  : 'var(--nc-surface-sunken)',
                            }}
                            aria-hidden="true"
                          >
                            {category.id === 'hairStyle' || category.id === 'accessory'
                              ? option.preview.slice(0, 2)
                              : ''}
                          </span>
                          <span>{option.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}

          {step === 3 && (
            <div className="onboarding-form">
              <Field id="origin-province" label="Provincia o municipio especial">
                {(control) => (
                  <select
                    {...control}
                    value={provinceId}
                    onChange={(event) => setProvince(event.target.value)}
                  >
                    <option value="">Selecciona un territorio</option>
                    {firstLevel.map((territory) => (
                      <option key={territory.id} value={territory.id}>
                        {territory.name}
                        {territory.type === 'special-municipality' ? ' (municipio especial)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </Field>

              {province !== null && province.type === 'province' && (
                <Field id="origin-municipality" label="Municipio">
                  {(control) => (
                    <select
                      {...control}
                      value={municipalityId ?? ''}
                      onChange={(event) =>
                        setMunicipalityId(event.target.value === '' ? null : event.target.value)
                      }
                    >
                      <option value="">Selecciona un municipio</option>
                      {municipalities.map((municipality) => (
                        <option key={municipality.id} value={municipality.id}>
                          {municipality.name}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}

              {provinceFicha !== null && (
                <Card className="origin-ficha">
                  <h3>{provinceFicha.territory.name}</h3>
                  <p>{provinceFicha.description}</p>
                  <p className="muted">
                    {provinceFicha.typeLabel}
                    {provinceFicha.municipalityCount !== null &&
                      ` · ${provinceFicha.municipalityCount} municipios`}
                  </p>
                  <p className="muted">
                    {provinceFicha.scenes.length === 0
                      ? 'Sin escena jugable asociada: solo registro administrativo.'
                      : provinceFicha.scenes
                          .map(
                            (scene) =>
                              `${scene.label}${scene.verified ? ' (verificada)' : ' (en desarrollo)'}`,
                          )
                          .join(' · ')}
                  </p>
                </Card>
              )}

              <p className="muted">
                El origen se guarda en el servidor junto con la versión del catálogo. Una selección
                local no se presenta como persistida.
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="onboarding-review">
              <dl className="onboarding-summary">
                <div>
                  <dt>Nombre visible</dt>
                  <dd>{displayName}</dd>
                </div>
                <div>
                  <dt>Origen</dt>
                  <dd>
                    {province === null
                      ? 'Sin seleccionar'
                      : province.type === 'special-municipality'
                        ? province.name
                        : `${municipalities.find((entry) => entry.id === municipalityId)?.name ?? 'Sin municipio'}, ${province.name}`}
                  </dd>
                </div>
                {appearanceLabels(appearance).map((entry) => (
                  <div key={entry.category}>
                    <dt>{entry.category}</dt>
                    <dd>{entry.label}</dd>
                  </div>
                ))}
                <div>
                  <dt>Datos iniciales</dt>
                  <dd>Personaje existente · mundo {worldId} · una cuenta, un personaje</dd>
                </div>
              </dl>
              <p>
                Esta es tu presentación en el mundo. Al confirmar, el servidor guarda el nombre, la
                apariencia y el origen. Después no se podrá cambiar desde esta pantalla.
              </p>
            </div>
          )}

          {step === 5 && (
            <div className="onboarding-confirm">
              <h3>¿Confirmas tu personaje?</h3>
              <p>
                Se enviará una sola petición autenticada. Solo mostraremos éxito cuando el servidor
                responda con la configuración guardada.
              </p>
              <ul className="plain-list">
                <li>Nombre: {displayName}</li>
                <li>Origen: {province?.name ?? 'sin seleccionar'}</li>
                <li>
                  Apariencia:{' '}
                  {appearanceLabels(appearance)
                    .map((entry) => entry.label)
                    .join(', ')}
                </li>
              </ul>
              <Button
                variant="primary"
                loading={busy}
                onClick={() => void save()}
                disabled={!originValid || !nameValid}
              >
                Confirmar y guardar
              </Button>
            </div>
          )}

          <div className="onboarding-nav">
            <Button variant="quiet" onClick={() => go(step - 1)} disabled={step === 0 || busy}>
              Atrás
            </Button>
            {step < STEPS.length - 1 && (
              <Button
                variant="primary"
                onClick={() => go(step + 1)}
                disabled={busy || (step === 1 && !nameValid) || (step === 3 && !originValid)}
              >
                Continuar
              </Button>
            )}
          </div>
        </Card>

        <aside className="onboarding-preview" aria-label="Vista previa del personaje">
          <AvatarPreview appearance={appearance} />
          <h2>{displayName === '' ? 'Tu personaje' : displayName}</h2>
          <p className="muted">
            {province === null
              ? 'Origen sin seleccionar'
              : province.type === 'special-municipality'
                ? province.name
                : `${municipalities.find((entry) => entry.id === municipalityId)?.name ?? 'Sin municipio'}, ${province.name}`}
          </p>
          <ul className="appearance-summary">
            {appearanceLabels(appearance).map((entry) => (
              <li key={entry.category}>
                <span>{entry.category}</span>
                <strong>{entry.label}</strong>
              </li>
            ))}
          </ul>
          <p className="muted">
            Vista previa generada por la interfaz. No es un sprite del juego ni una captura.
          </p>
        </aside>
      </div>
    </div>
  );
}
