import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react';
import { formatHavanaDate, formatHavanaTime, type CharacterAppearance } from '@nemesis/domain';
import type { ApiFailure } from '../api/client';
import { apiErrorMessage } from '../api/messages';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Spinner,
  StatusBanner,
  Toggle,
} from '../ui';
import type { ProfileApi, ProfileUpdateInput, ProfileView } from './characterApi';

export interface ProfilePanelProps {
  readonly api: ProfileApi;
  readonly worldId: string;
  readonly appearance?: CharacterAppearance | null;
  readonly onUnauthorized?: () => void;
}

interface ProfileForm {
  readonly bio: string;
  readonly city: string;
  readonly province: string;
  readonly occupation: string;
  readonly avatarKey: string;
  readonly showBio: boolean;
  readonly showCity: boolean;
  readonly showProvince: boolean;
  readonly showOccupation: boolean;
  readonly showAvatar: boolean;
}

const AVATAR_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function formFrom(profile: ProfileView): ProfileForm {
  return {
    bio: profile.bio ?? '',
    city: profile.city ?? '',
    province: profile.province ?? '',
    occupation: profile.occupation ?? '',
    avatarKey: profile.avatarKey ?? '',
    showBio: profile.visibility.bio,
    showCity: profile.visibility.city,
    showProvince: profile.visibility.province,
    showOccupation: profile.visibility.occupation,
    showAvatar: profile.visibility.avatar,
  };
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function updatedLabel(updatedAt: string | null): string {
  if (updatedAt === null) {
    return 'Sin guardar todavía';
  }
  const ms = Date.parse(updatedAt);
  if (!Number.isFinite(ms)) {
    return 'Fecha no disponible';
  }
  return `${formatHavanaDate(ms)} · ${formatHavanaTime(ms)}`;
}

function ProfilePreview({
  profile,
  appearance,
}: {
  readonly profile: ProfileView;
  readonly appearance?: CharacterAppearance | null;
}): JSX.Element {
  const hasBio = profile.visibility.bio && profile.bio !== null;
  const hasCity = profile.visibility.city && profile.city !== null;
  const hasProvince = profile.visibility.province && profile.province !== null;
  const hasOccupation = profile.visibility.occupation && profile.occupation !== null;
  const hasAny =
    hasBio ||
    hasCity ||
    hasProvince ||
    hasOccupation ||
    (profile.visibility.avatar && profile.avatarKey !== null);

  return (
    <div className="profile-preview" data-testid="profile-preview">
      <div className="profile-preview__identity">
        <Avatar
          name={profile.name}
          avatarKey={profile.visibility.avatar ? profile.avatarKey : null}
          appearance={profile.visibility.avatar ? (appearance ?? null) : null}
          size="lg"
        />
        <div>
          <p className="profile-preview__name" data-testid="profile-name">
            {profile.name}
          </p>
          <p className="profile-preview__meta">
            Perfil público · versión {profile.version} · {updatedLabel(profile.updatedAt)}
          </p>
        </div>
      </div>

      {!hasAny && (
        <EmptyState title="Tu perfil público está vacío">
          Activa algún campo y guárdalo para que otros jugadores puedan conocerte. Los campos
          ocultos no se muestran aquí ni en el perfil público.
        </EmptyState>
      )}

      {hasBio && (
        <p className="profile-preview__bio" data-testid="profile-bio">
          {profile.bio}
        </p>
      )}

      {(hasCity || hasProvince || hasOccupation) && (
        <dl className="profile-preview__facts">
          {(hasCity || hasProvince) && (
            <div>
              <dt>Lugar</dt>
              <dd data-testid="profile-place">
                {[hasCity ? profile.city : null, hasProvince ? profile.province : null]
                  .filter((value): value is string => value !== null)
                  .join(', ')}
              </dd>
            </div>
          )}
          {hasOccupation && (
            <div>
              <dt>Ocupación</dt>
              <dd data-testid="profile-occupation">{profile.occupation}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="profile-preview__visibility">
        <Badge tone="info">Privacidad por campo</Badge>
        <span>Nombre siempre visible; el resto depende de tus preferencias.</span>
      </div>
    </div>
  );
}

export function ProfilePanel({
  api,
  worldId,
  appearance,
  onUnauthorized,
}: ProfilePanelProps): JSX.Element {
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailure, setSaveFailure] = useState<ApiFailure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<ProfileForm | null>(null);
  const unauthorizedRef = useRef(onUnauthorized);
  unauthorizedRef.current = onUnauthorized;
  const saveController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setLoading(true);
    setFailure(null);

    void api
      .loadProfile(worldId, controller.signal)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setLoading(false);
        if (result.ok) {
          setProfile(result.data);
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

  useEffect(
    () => () => {
      saveController.current?.abort();
    },
    [],
  );

  function refresh(): void {
    setEditing(false);
    setForm(null);
    setSaveFailure(null);
    setNotice(null);
    setReloadKey((value) => value + 1);
  }

  function startEdit(): void {
    if (profile === null) {
      return;
    }
    setForm(formFrom(profile));
    setEditing(true);
    setSaveFailure(null);
    setNotice(null);
  }

  function cancelEdit(): void {
    setEditing(false);
    setForm(null);
    setSaveFailure(null);
  }

  function update<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]): void {
    setForm((current) => (current === null ? null : { ...current, [key]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (form === null || profile === null || saving) {
      return;
    }
    const avatarKey = nullable(form.avatarKey);
    if (avatarKey !== null && !AVATAR_PATTERN.test(avatarKey)) {
      setSaveFailure({ ok: false, status: 400, error: 'invalid_profile' });
      return;
    }
    const input: ProfileUpdateInput = {
      bio: nullable(form.bio),
      city: nullable(form.city),
      province: nullable(form.province),
      occupation: nullable(form.occupation),
      avatarKey,
      showBio: form.showBio,
      showCity: form.showCity,
      showProvince: form.showProvince,
      showOccupation: form.showOccupation,
      showAvatar: form.showAvatar,
      expectedVersion: profile.version,
    };

    saveController.current?.abort();
    const controller = new AbortController();
    saveController.current = controller;
    setSaving(true);
    setSaveFailure(null);
    setNotice(null);
    const result = await api.updateProfile(worldId, input, controller.signal);
    if (controller.signal.aborted) {
      return;
    }
    setSaving(false);
    if (result.ok) {
      setProfile(result.data);
      setForm(formFrom(result.data));
      setEditing(false);
      setNotice(`Perfil guardado. Versión ${result.data.version}.`);
    } else {
      setSaveFailure(result);
      if (result.status === 401) {
        unauthorizedRef.current?.();
      }
    }
  }

  return (
    <Card
      className="profile-panel"
      title="Perfil"
      subtitle="Lo que otros jugadores pueden ver de tu personaje."
      actions={
        !editing && profile !== null ? (
          <Button size="sm" variant="secondary" onClick={startEdit} data-testid="profile-edit">
            Editar
          </Button>
        ) : undefined
      }
    >
      {loading && (
        <div className="character-loading" data-testid="profile-loading">
          <Spinner label="Cargando perfil" />
          <span>Cargando tu perfil…</span>
        </div>
      )}

      {!loading && failure !== null && (
        <StatusBanner
          tone="danger"
          title="No se pudo cargar el perfil"
          testId="profile-error"
          action={
            <Button size="sm" variant="secondary" onClick={refresh}>
              Reintentar
            </Button>
          }
        >
          {apiErrorMessage(failure)}
        </StatusBanner>
      )}

      {!loading && failure === null && profile !== null && (
        <>
          {notice !== null && (
            <StatusBanner tone="success" testId="profile-notice">
              {notice}
            </StatusBanner>
          )}

          {!editing && <ProfilePreview profile={profile} appearance={appearance} />}

          {editing && form !== null && (
            <form className="profile-form" onSubmit={(event) => void save(event)} noValidate>
              <p className="profile-form__intro">
                Los campos vacíos se borran. Los campos que no cambies conservan su valor en el
                servidor.
              </p>

              {saveFailure !== null && (
                <StatusBanner
                  tone="danger"
                  title="No se pudo guardar el perfil"
                  testId="profile-save-error"
                  action={
                    saveFailure.error === 'profile_version_conflict' ? (
                      <Button size="sm" variant="secondary" onClick={refresh}>
                        Recargar perfil
                      </Button>
                    ) : undefined
                  }
                >
                  {apiErrorMessage(saveFailure)}
                </StatusBanner>
              )}

              <Field
                id="profile-bio"
                label="Biografía"
                hint="Máximo 280 caracteres. Vacío borra la biografía."
              >
                {(control) => (
                  <textarea
                    {...control}
                    name="bio"
                    rows={3}
                    maxLength={280}
                    value={form.bio}
                    onChange={(event) => update('bio', event.target.value)}
                    data-testid="profile-bio-input"
                  />
                )}
              </Field>

              <div className="profile-form__grid">
                <Field id="profile-city" label="Ciudad" hint="Máximo 80 caracteres.">
                  {(control) => (
                    <input
                      {...control}
                      name="city"
                      maxLength={80}
                      value={form.city}
                      onChange={(event) => update('city', event.target.value)}
                      data-testid="profile-city-input"
                    />
                  )}
                </Field>
                <Field id="profile-province" label="Provincia" hint="Máximo 80 caracteres.">
                  {(control) => (
                    <input
                      {...control}
                      name="province"
                      maxLength={80}
                      value={form.province}
                      onChange={(event) => update('province', event.target.value)}
                      data-testid="profile-province-input"
                    />
                  )}
                </Field>
                <Field id="profile-occupation" label="Ocupación" hint="Máximo 80 caracteres.">
                  {(control) => (
                    <input
                      {...control}
                      name="occupation"
                      maxLength={80}
                      value={form.occupation}
                      onChange={(event) => update('occupation', event.target.value)}
                      data-testid="profile-occupation-input"
                    />
                  )}
                </Field>
                <Field
                  id="profile-avatar-key"
                  label="Clave de avatar"
                  hint="Identificador del contrato (a-z, 0-9, -, _). No se sube ninguna imagen."
                >
                  {(control) => (
                    <input
                      {...control}
                      name="avatarKey"
                      maxLength={64}
                      pattern="[a-z0-9][a-z0-9_-]{0,63}"
                      value={form.avatarKey}
                      onChange={(event) => update('avatarKey', event.target.value)}
                      data-testid="profile-avatar-input"
                    />
                  )}
                </Field>
              </div>

              <fieldset className="profile-form__visibility">
                <legend>Qué muestra tu perfil público</legend>
                <Toggle
                  label="Mostrar biografía"
                  checked={form.showBio}
                  onChange={(value) => update('showBio', value)}
                />
                <Toggle
                  label="Mostrar ciudad"
                  checked={form.showCity}
                  onChange={(value) => update('showCity', value)}
                />
                <Toggle
                  label="Mostrar provincia"
                  checked={form.showProvince}
                  onChange={(value) => update('showProvince', value)}
                />
                <Toggle
                  label="Mostrar ocupación"
                  checked={form.showOccupation}
                  onChange={(value) => update('showOccupation', value)}
                />
                <Toggle
                  label="Mostrar avatar"
                  checked={form.showAvatar}
                  onChange={(value) => update('showAvatar', value)}
                />
              </fieldset>

              <div className="profile-form__actions">
                <Button type="submit" variant="primary" loading={saving} data-testid="profile-save">
                  {saving ? 'Guardando…' : 'Guardar cambios'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={cancelEdit}
                  disabled={saving}
                  data-testid="profile-cancel"
                >
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </>
      )}
    </Card>
  );
}
