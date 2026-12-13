import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react';
import {
  getPrivateProfile,
  updatePrivateProfile,
  type AuthSession,
  type PrivateProfile,
} from '../auth/authApi';
import { errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type { ProfileView } from '../api/types';

export interface ProfileAppProps {
  readonly api: PhoneApi;
  readonly sessionSignal?: AbortSignal | undefined;
  readonly session: AuthSession;
  readonly onCopyId: (id: string) => void;
}

export function ProfileApp({
  api,
  sessionSignal,
  session,
  onCopyId,
}: ProfileAppProps): JSX.Element {
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [privateProfile, setPrivateProfile] = useState<PrivateProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [privateBusy, setPrivateBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [privateError, setPrivateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [privateNotice, setPrivateNotice] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const draftVersion = useRef<number | null>(null);
  const publicWrite = useRef(0);
  const privateWrite = useRef(0);
  useEffect(() => {
    const publicAt = publicWrite.current,
      privateAt = privateWrite.current;
    if (sessionSignal?.aborted) return;
    let active = true;
    void api
      .profile()
      .then((next) => {
        if (active && publicAt === publicWrite.current && !sessionSignal?.aborted) {
          if (draftVersion.current === null) setProfile(next);
          setError(null);
        }
      })
      .catch((caught) => {
        if (active && publicAt === publicWrite.current && !sessionSignal?.aborted)
          setError(errorLabel(caught));
      });
    void getPrivateProfile().then((result) => {
      if (!active || privateAt !== privateWrite.current || sessionSignal?.aborted) return;
      if (result.ok) {
        setPrivateProfile(result.data);
        setPrivateError(null);
      } else setPrivateError(result.error);
    });
    return () => {
      active = false;
    };
  }, [api, sessionSignal]);

  async function discardDraft(): Promise<void> {
    if (busy || sessionSignal?.aborted) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    publicWrite.current++;
    try {
      const next = await api.profile();
      if (sessionSignal?.aborted) return;
      publicWrite.current++;
      draftVersion.current = null;
      setProfile(next);
      setReloadKey((key) => key + 1);
      setNotice('Perfil recargado desde el servidor.');
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (profile === null || busy || sessionSignal?.aborted) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await api.updateProfile({
        bio: String(data.get('bio') ?? '') || null,
        city: String(data.get('city') ?? '') || null,
        province: String(data.get('province') ?? '') || null,
        occupation: String(data.get('occupation') ?? '') || null,
        showBio: data.get('showBio') === 'on',
        showCity: data.get('showCity') === 'on',
        showProvince: data.get('showProvince') === 'on',
        showOccupation: data.get('showOccupation') === 'on',
        expectedVersion: draftVersion.current ?? profile.version,
      });
      publicWrite.current++;
      draftVersion.current = null;
      setProfile(next);
      setNotice('Perfil guardado. La versión avanzó en el servidor.');
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(false);
    }
  }

  async function savePrivate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPrivateBusy(true);
    setPrivateError(null);
    setPrivateNotice(null);
    try {
      const result = await updatePrivateProfile({
        fullName: String(data.get('fullName') ?? '').trim() || null,
        phone: String(data.get('phone') ?? '').trim() || null,
      });
      if (!result.ok) {
        setPrivateError(result.error);
        return;
      }
      privateWrite.current++;
      setPrivateProfile(result.data);
      setPrivateNotice('Datos privados guardados.');
    } catch (caught) {
      setPrivateError(errorLabel(caught));
    } finally {
      setPrivateBusy(false);
    }
  }

  return (
    <div className="app-scroll profile-app" data-testid="profile-app">
      <section className="profile-hero">
        <div className="avatar avatar--large">
          {session.character.name.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <p className="eyebrow">Cuenta {session.account.username}</p>
          <h2>{profile?.name ?? session.character.name}</h2>
          <p className="muted small">
            {privateProfile?.emailVerified === false ? 'Correo pendiente' : 'Correo verificado'}
          </p>
        </div>
      </section>

      <button
        type="button"
        className="id-chip id-chip--full"
        onClick={() => onCopyId(session.character.characterId)}
      >
        <span>ID del personaje</span>
        <strong>{session.character.characterId}</strong>
        <span className="id-chip__action">copiar</span>
      </button>

      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}

      {profile !== null && (
        <form
          key={`${profile.version}:${reloadKey}`}
          className="profile-form"
          onChange={() => {
            draftVersion.current ??= profile.version;
          }}
          onSubmit={(event) => void save(event)}
        >
          <label>
            Bio
            <textarea
              disabled={busy}
              name="bio"
              defaultValue={profile.bio ?? ''}
              maxLength={280}
              rows={3}
            />
          </label>
          <div className="field-row">
            <label>
              Ciudad
              <input disabled={busy} name="city" defaultValue={profile.city ?? ''} maxLength={80} />
            </label>
            <label>
              Provincia
              <input
                disabled={busy}
                name="province"
                defaultValue={profile.province ?? ''}
                maxLength={80}
              />
            </label>
          </div>
          <label>
            Ocupación
            <input
              disabled={busy}
              name="occupation"
              defaultValue={profile.occupation ?? ''}
              maxLength={80}
            />
          </label>

          <fieldset disabled={busy}>
            <legend>Qué pueden ver otras personas</legend>
            <label className="check">
              <input type="checkbox" name="showBio" defaultChecked={profile.visibility.bio} /> Bio
            </label>
            <label className="check">
              <input type="checkbox" name="showCity" defaultChecked={profile.visibility.city} />{' '}
              Ciudad
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="showProvince"
                defaultChecked={profile.visibility.province}
              />{' '}
              Provincia
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="showOccupation"
                defaultChecked={profile.visibility.occupation}
              />{' '}
              Ocupación
            </label>
          </fieldset>

          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar perfil'}
          </button>
          <button type="button" disabled={busy} onClick={() => void discardDraft()}>
            Descartar cambios y recargar perfil
          </button>
          <p className="muted tiny">
            Versión actual: {profile.version}. Los cambios usan control optimista.
          </p>
        </form>
      )}

      <section className="private-profile" data-testid="private-profile">
        <h3>Datos privados</h3>
        <p className="muted small">
          Solo tú los ves. El correo se usa para la cuenta; el nombre completo y el teléfono son
          opcionales y no aparecen en tu perfil público.
        </p>
        {privateProfile === null ? (
          <p className="muted small">Cargando datos privados…</p>
        ) : (
          <form
            className="profile-form"
            key={`${privateProfile.fullName ?? ''}-${privateProfile.phone ?? ''}`}
            onSubmit={(event) => void savePrivate(event)}
          >
            <p className="muted small">
              Correo: <strong>{privateProfile.email}</strong>
            </p>
            <label>
              Nombre completo
              <input
                name="fullName"
                data-testid="private-full-name"
                defaultValue={privateProfile.fullName ?? ''}
                maxLength={120}
                autoComplete="name"
                placeholder="Opcional"
              />
            </label>
            <label>
              Teléfono
              <input
                name="phone"
                data-testid="private-phone"
                defaultValue={privateProfile.phone ?? ''}
                maxLength={32}
                autoComplete="tel"
                inputMode="tel"
                placeholder="Opcional"
              />
            </label>
            <button type="submit" className="primary" disabled={privateBusy}>
              {privateBusy ? 'Guardando…' : 'Guardar datos privados'}
            </button>
            {privateError !== null && <p className="inline-error">{privateError}</p>}
            {privateNotice !== null && <p className="inline-notice">{privateNotice}</p>}
          </form>
        )}
      </section>
    </div>
  );
}
