import { Badge, Button, Card, Field, Section } from '../ui';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type JSX } from 'react';
import {
  assignableInstitutionRoles,
  canAssignInstitutionRole,
  canInviteWithInstitutionRole,
  canManageInstitutionMember,
  institutionRole,
  normalizeInstitutionName,
  normalizeInstitutionDescription,
} from '@nemesis/domain';
import { ApiError, errorLabel } from '../api/client';
import type { PhoneApi } from '../api/phoneApi';
import type {
  PlayerInstitutionInvitationView,
  InstitutionKind,
  PlayerInstitutionMemberView,
  PlayerInstitutionView,
} from '../api/types';

export type InstitutionsApi = Pick<
  PhoneApi,
  | 'archiveInstitution'
  | 'changeInstitutionMemberRole'
  | 'characterId'
  | 'createInstitution'
  | 'institution'
  | 'institutionMembers'
  | 'institutions'
  | 'inviteToInstitution'
  | 'leaveInstitution'
  | 'myInstitutions'
  | 'myInvitations'
  | 'removeInstitutionMember'
  | 'respondInvitation'
>;
const KIND_LABELS: Record<InstitutionKind, string> = {
  hospital: 'Hospital',
  enterprise: 'Empresa',
  government: 'Gobierno',
  community: 'Comunidad',
};

const KINDS: readonly InstitutionKind[] = ['community', 'enterprise', 'hospital', 'government'];

type Tab = 'mine' | 'directory' | 'invitations';

function dateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('es-CU', {
    timeZone: 'America/Havana',
    day: '2-digit',
    month: 'short',
  });
}

// Subscribers share the authenticated API instance across phone navigation.
const membershipChanges = new WeakMap<
  InstitutionsApi,
  Set<(id: string, terminalId?: string) => void>
>();
export function InstitutionsApp({
  api,
  sessionSignal,
}: {
  readonly api: InstitutionsApi;
  readonly sessionSignal?: AbortSignal | undefined;
}): JSX.Element {
  const tabId = useId();
  const [tab, setTab] = useState<Tab>('mine');
  const [mine, setMine] = useState<PlayerInstitutionView[]>([]);
  const [directory, setDirectory] = useState<PlayerInstitutionView[]>([]);
  const [invitations, setInvitations] = useState<PlayerInstitutionInvitationView[]>([]);
  const [selected, setSelected] = useState<PlayerInstitutionView | null>(null);
  const selectedId = useRef<string | null>(null);
  const lastRoster = useRef<PlayerInstitutionMemberView[]>([]);
  const [members, setMembers] = useState<PlayerInstitutionMemberView[]>([]);
  const [roster, setRoster] = useState<'loading' | 'visible' | 'forbidden' | 'failed'>('loading');
  const membersVisible = roster === 'visible';
  const [loaded, setLoaded] = useState({ mine: false, directory: false, invitations: false });
  const navigation = useRef(0);
  const selectTab = (next: Tab) => {
    navigation.current++;
    setTab(next);
  };
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});
  const [showCreate, setShowCreate] = useState(false);
  const [kind, setKind] = useState<InstitutionKind>('community');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [filterKind, setFilterKind] = useState<InstitutionKind | ''>('');
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState({ key: '', total: 0 });
  const [filterText, setFilterText] = useState('');
  const pageKey = JSON.stringify([filterKind, filterText, offset]);
  const total = page.key === pageKey ? page.total : 0;
  const [inviteId, setInviteId] = useState('');
  const [inviteRole, setInviteRole] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [lastDirectoryError, setDirectoryError] = useState<string | null>(null);
  const directoryError = page.key === pageKey ? lastDirectoryError : null;
  const [mineError, setMineError] = useState<string | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const generation = useRef(0);
  const listRequest = useRef(0);
  const loadPersonal = useCallback(async (): Promise<void> => {
    if (sessionSignal?.aborted) return;
    const request = ++listRequest.current;
    const current = (): boolean => listRequest.current === request && !sessionSignal?.aborted;
    await Promise.all([
      api.myInstitutions().then(
        (r) => {
          if (current()) {
            setLoaded((v) => ({ ...v, mine: true }));
            setMine(r.items);
            setMineError(null);
          }
        },
        (e) => {
          if (current()) setMineError(errorLabel(e));
        },
      ),
      api.myInvitations().then(
        (r) => {
          if (current()) {
            setLoaded((v) => ({ ...v, invitations: true }));
            setInvitations(r.items);
            setInboxError(null);
          }
        },
        (e) => {
          if (current()) setInboxError(errorLabel(e));
        },
      ),
    ]);
  }, [api, sessionSignal]);
  const directoryRequest = useRef(0);
  const directorySignal = useRef<AbortController | null>(null);
  const priorText = useRef(filterText);
  const [detailError, setDetailError] = useState<string | null>(null);
  const loadDirectory = useCallback(async () => {
    if (sessionSignal?.aborted) return;
    directorySignal.current?.abort();
    const controller = new AbortController();
    directorySignal.current = controller;
    const request = ++directoryRequest.current;
    const current = () => request === directoryRequest.current && !sessionSignal?.aborted;
    await api
      .institutions({
        signal: controller.signal,
        limit: 50,
        offset,
        query: filterText,
        ...(filterKind ? { kind: filterKind } : {}),
      })
      .then(
        (r) => {
          if (current()) {
            setLoaded((v) => ({ ...v, directory: true }));
            setDirectory(r.items);
            setPage({ key: pageKey, total: r.total });
            setDirectoryError(null);
          }
        },
        (e) => {
          if (current()) {
            setDirectory([]);
            setPage({ key: pageKey, total: 0 });
            setDirectoryError(errorLabel(e));
          }
        },
      );
  }, [api, filterKind, filterText, offset, pageKey, sessionSignal]);

  // Mutation completions may outlive the render that started them. Always refresh
  // the directory with the most recent query, kind and page.
  const loadRef = useRef(() => {});
  loadRef.current = () => {
    void loadPersonal();
    void loadDirectory();
  };
  useEffect(() => {
    void loadPersonal();
    return () => {
      listRequest.current++;
    };
  }, [loadPersonal]);
  useEffect(() => {
    const typing = priorText.current !== filterText;
    priorText.current = filterText;
    const timer = typing ? setTimeout(() => void loadDirectory(), 200) : undefined;
    if (!typing) void loadDirectory();
    return () => {
      clearTimeout(timer);
      directorySignal.current?.abort();
      directoryRequest.current++;
    };
  }, [loadDirectory, filterText]);

  const actorRole = useMemo(() => {
    if (selected === null || selected.myRole === null) return null;
    return institutionRole(selected.kind, selected.myRole.key);
  }, [selected]);

  const inviteRoles = useMemo(() => {
    if (selected === null || actorRole === null) return [];
    return assignableInstitutionRoles(selected.kind).filter((role) =>
      canInviteWithInstitutionRole(actorRole, role),
    );
  }, [actorRole, selected]);

  const assignableRoles = useMemo(() => {
    if (selected === null || actorRole === null) return [];
    return assignableInstitutionRoles(selected.kind).filter((role) =>
      canAssignInstitutionRole(actorRole, role),
    );
  }, [actorRole, selected]);

  useEffect(() => {
    if (inviteRoles.length)
      setInviteRole((previous) =>
        inviteRoles.some((r) => r.key === previous) ? previous : inviteRoles[0]!.key,
      );
  }, [inviteRoles]);

  const open = useCallback(
    async (institution: PlayerInstitutionView, background = false): Promise<void> => {
      const request = ++generation.current;
      navigation.current++;
      if (selectedId.current !== institution.institutionId) {
        lastRoster.current = [];
        setRoleDrafts({});
        setInviteId('');
        setInviteRole('');
      }
      selectedId.current = institution.institutionId;
      setSelected({ ...institution, myRole: null });
      setMembers([]);
      setRoster('loading');
      setDetailError(null);
      if (!background) setError(null);
      try {
        const [detail, rosterResult] = await Promise.allSettled([
          api.institution(institution.institutionId),
          api.institutionMembers(institution.institutionId),
        ]);
        if (request !== generation.current) return;
        if (detail.status === 'fulfilled')
          setSelected({ ...detail.value, myRole: null, myMembershipVersion: null });
        else throw detail.reason;
        if (detail.value.status !== 'active') {
          lastRoster.current = [];
          setRoleDrafts({});
          setMembers([]);
          setRoster('forbidden');
          return;
        }
        if (rosterResult.status === 'rejected') throw rosterResult.reason;
        const response = rosterResult.value;
        if (request !== generation.current) return;
        const viewer = response.items.find((m) => m.characterId === api.characterId);
        if (viewer)
          setSelected({
            ...detail.value,
            myRole: institutionRole(detail.value.kind, viewer.roleKey),
            myMembershipVersion: viewer.version,
          });
        setMembers(response.items);
        setRoster('visible');
        const prior = new Map(lastRoster.current.map((m) => [m.characterId, m.version]));
        lastRoster.current = response.items;
        setRoleDrafts((drafts) =>
          Object.fromEntries(
            response.items
              .filter(
                (m) =>
                  prior.get(m.characterId) === m.version && drafts[m.characterId] !== undefined,
              )
              .map((m) => [m.characterId, drafts[m.characterId]!]),
          ),
        );
      } catch (caught) {
        if (request !== generation.current) return;
        lastRoster.current = [];
        setRoleDrafts({});
        if (caught instanceof ApiError && caught.status === 403) {
          setRoster('forbidden');
        } else {
          setRoster('failed');
          setDetailError(errorLabel(caught));
        }
      }
    },
    [api],
  );

  const selectedView = useRef(selected);
  selectedView.current = selected;
  useEffect(() => {
    if (sessionSignal?.aborted) return;
    const refreshDetail = (id: string) => {
      const next = selectedView.current;
      if (next && selectedId.current === id && next.institutionId === id) void open(next, true);
    };
    if (selectedId.current) refreshDetail(selectedId.current);
    const subscribers =
      membershipChanges.get(api) ?? new Set<(id: string, terminalId?: string) => void>();
    membershipChanges.set(api, subscribers);
    const refresh = (id: string, terminalId?: string) => {
      if (terminalId)
        setInvitations((rows) => rows.filter((inv) => inv.invitationId !== terminalId));
      loadRef.current();
      refreshDetail(id);
    };
    subscribers.add(refresh);
    return () => {
      generation.current++;
      subscribers.delete(refresh);
    };
  }, [api, open, sessionSignal]);

  // A completion can belong to a previous mount of this same session.
  function publishChange(id: string, terminalId?: string) {
    for (const notify of membershipChanges.get(api) ?? []) notify(id, terminalId);
  }

  async function create(): Promise<void> {
    setBusy('create');
    setError(null);
    setNotice(null);
    try {
      const context = navigation.current;
      const normalized = normalizeInstitutionName(name);
      const desc = normalizeInstitutionDescription(description);
      const body = { kind, name: normalized, ...(desc === null ? {} : { description: desc }) };
      const created = await api.createInstitution(body);
      setNotice(`Institución creada: ${created.name}.`);
      setName('');
      setDescription('');
      setShowCreate(false);
      publishChange(created.institutionId);
      if (navigation.current === context) {
        setTab('mine');
        await open(created);
      }
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  async function invite(): Promise<void> {
    if (selected === null) return;
    const draftGeneration = generation.current;
    setBusy('invite');
    setError(null);
    setNotice(null);
    try {
      const invitation = await api.inviteToInstitution(
        selected.institutionId,
        inviteId.trim(),
        inviteRole,
      );
      setNotice(`Invitación enviada a ${invitation.inviteeCharacterId.slice(0, 8)}…`);
      if (draftGeneration === generation.current)
        setInviteId((current) => (current === inviteId ? '' : current));
      publishChange(selected.institutionId);
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  async function respond(
    invitation: PlayerInstitutionInvitationView,
    action: 'accept' | 'decline',
  ): Promise<void> {
    setBusy(invitation.invitationId);
    setError(null);
    setNotice(null);
    try {
      const result = await api.respondInvitation(invitation.invitationId, action);
      setNotice(
        action === 'accept'
          ? `Ya eres parte de ${result.invitation.institutionName}.`
          : `Rechazaste la invitación a ${result.invitation.institutionName}.`,
      );
      setInvitations((current) =>
        current.filter((item) => item.invitationId !== invitation.invitationId),
      );
      publishChange(invitation.institutionId, invitation.invitationId);
    } catch (caught) {
      setError(errorLabel(caught));
      if (
        caught instanceof ApiError &&
        ['invitation_expired', 'invitation_not_pending', 'invitation_not_found'].includes(
          caught.code,
        )
      )
        publishChange(invitation.institutionId, invitation.invitationId);
    } finally {
      setBusy(null);
    }
  }

  async function changeRole(member: PlayerInstitutionMemberView): Promise<void> {
    if (selected === null) return;
    const request = generation.current;
    setBusy(`role-${member.characterId}`);
    setError(null);
    setNotice(null);
    try {
      const roleKey = roleDrafts[member.characterId] ?? member.roleKey;
      const updated = await api.changeInstitutionMemberRole(
        selected.institutionId,
        member.characterId,
        roleKey,
        member.version,
      );
      publishChange(selected.institutionId);
      if (selectedId.current !== selected.institutionId) return;
      setRoleDrafts((drafts) => {
        const copy = { ...drafts };
        delete copy[member.characterId];
        return copy;
      });
      setNotice(`Rol de ${updated.name}: ${updated.roleDisplayName}.`);
    } catch (caught) {
      if (request === generation.current) setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  async function remove(member: PlayerInstitutionMemberView): Promise<void> {
    if (selected === null) return;
    const institutionId = selected.institutionId;
    const request = generation.current;
    setBusy(`remove-${member.characterId}`);
    setError(null);
    setNotice(null);
    try {
      await api.removeInstitutionMember(institutionId, member.characterId, member.version);
      if (request === generation.current) {
        setNotice(`${member.name} ya no pertenece a la institución.`);
      }

      // Refresh list counts even if the player navigated away while the removal ran.
      publishChange(institutionId);
    } catch (caught) {
      if (request === generation.current) setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  async function leave(): Promise<void> {
    if (selected?.myMembershipVersion == null) return;
    setBusy('leave');
    setError(null);
    setNotice(null);
    try {
      await api.leaveInstitution(selected.institutionId, undefined, selected.myMembershipVersion);
      setNotice(`Saliste de ${selected.name}.`);
      if (selectedId.current === selected.institutionId) {
        generation.current++;
        selectedId.current = null;
        setSelected(null);
      }
      publishChange(selected.institutionId);
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  async function archive(): Promise<void> {
    if (selected === null) return;
    setBusy('archive');
    setError(null);
    setNotice(null);
    try {
      const archived = await api.archiveInstitution(selected.institutionId);
      setNotice(`${archived.name} quedó archivada.`);
      if (selectedId.current === selected.institutionId) {
        generation.current++;
        selectedId.current = null;
        setSelected(null);
      }
      publishChange(selected.institutionId);
    } catch (caught) {
      setError(errorLabel(caught));
    } finally {
      setBusy(null);
    }
  }

  const visibleDirectory = page.key === pageKey ? directory : [];

  return (
    <div className="app-scroll" data-testid="institutions-app">
      <Section className="page-heading">
        <p className="eyebrow">Organizaciones del barrio</p>
        <h2>Instituciones</h2>
        <p className="muted small">
          Hospitales, empresas, gobierno y comunidades. El rango decide quién invita y quién
          administra; el servidor lo comprueba en cada operación.
        </p>
      </Section>

      {tab === 'directory' && directoryError && <p className="inline-error">{directoryError}</p>}
      {tab === 'mine' && mineError && <p className="inline-error">{mineError}</p>}
      {tab === 'invitations' && inboxError && <p className="inline-error">{inboxError}</p>}
      {(!loaded[tab] || (tab === 'directory' && page.key !== pageKey)) &&
        !(tab === 'mine' ? mineError : tab === 'directory' ? directoryError : inboxError) && (
          <p role="status">Cargando…</p>
        )}
      {selected && detailError && <p className="inline-error">{detailError}</p>}
      {error !== null && <p className="inline-error">{error}</p>}
      {notice !== null && <p className="inline-notice">{notice}</p>}

      <div
        className="segmented"
        role="tablist"
        aria-label="Vistas de instituciones"
        onKeyDown={(event) => {
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
          );
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          if (index < 0) return;
          const next =
            event.key === 'ArrowRight'
              ? (index + 1) % buttons.length
              : event.key === 'ArrowLeft'
                ? (index + buttons.length - 1) % buttons.length
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? buttons.length - 1
                    : -1;
          if (next >= 0) {
            event.preventDefault();
            buttons[next]?.focus();
            buttons[next]?.click();
          }
        }}
      >
        <Button
          type="button"
          role="tab"
          id={tabId + '-mine'}
          aria-controls={tabId + '-mine-panel'}
          tabIndex={tab === 'mine' ? 0 : -1}
          aria-selected={tab === 'mine'}
          className={tab === 'mine' ? 'is-active' : ''}
          data-testid="institutions-tab-mine"
          onClick={() => selectTab('mine')}
        >
          Mías {mine.length > 0 ? `(${mine.length})` : ''}
        </Button>
        <Button
          type="button"
          role="tab"
          id={tabId + '-directory'}
          aria-controls={tabId + '-directory-panel'}
          tabIndex={tab === 'directory' ? 0 : -1}
          aria-selected={tab === 'directory'}
          className={tab === 'directory' ? 'is-active' : ''}
          data-testid="institutions-tab-directory"
          onClick={() => selectTab('directory')}
        >
          Directorio
        </Button>
        <Button
          type="button"
          role="tab"
          id={tabId + '-invitations'}
          aria-controls={tabId + '-invitations-panel'}
          tabIndex={tab === 'invitations' ? 0 : -1}
          aria-selected={tab === 'invitations'}
          className={tab === 'invitations' ? 'is-active' : ''}
          data-testid="institutions-tab-invitations"
          onClick={() => selectTab('invitations')}
        >
          Invitaciones {invitations.length > 0 ? `(${invitations.length})` : ''}
        </Button>
      </div>

      {tab === 'mine' && (
        <Section
          id={tabId + '-mine-panel'}
          role="tabpanel"
          aria-labelledby={tabId + '-mine'}
          className="list-stack"
          data-testid="institutions-list"
        >
          {loaded.mine && !mineError && mine.length === 0 && (
            <p className="muted small">
              Todavía no perteneces a ninguna institución. Puedes fundar una o esperar una
              invitación.
            </p>
          )}
          {mine.map((institution) => (
            <Button
              key={institution.institutionId}
              type="button"
              className="quick-card"
              data-testid="institution-card"
              onClick={() => void open(institution)}
            >
              <span className="quick-card__icon">⌂</span>
              <strong>{institution.name}</strong>
              <small>
                {KIND_LABELS[institution.kind]} · {institution.memberCount} miembros ·{' '}
                {institution.myRole?.displayName ?? 'sin rol'}
              </small>
            </Button>
          ))}
        </Section>
      )}

      {tab === 'directory' && (
        <Section
          id={tabId + '-directory-panel'}
          role="tabpanel"
          aria-labelledby={tabId + '-directory'}
          className="list-stack"
        >
          <div className="field-row">
            <Field id="institutions-filter-kind" label="Tipo">
              {(control) => (
                <select
                  {...control}
                  value={filterKind}
                  data-testid="institutions-filter-kind"
                  onChange={(event) => {
                    setOffset(0);
                    setFilterKind(
                      event.target.value === '' ? '' : (event.target.value as InstitutionKind),
                    );
                  }}
                >
                  <option value="">Todos</option>
                  {KINDS.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {KIND_LABELS[candidate]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field id="institutions-filter-text" label="Buscar">
              {(control) => (
                <input
                  {...control}
                  value={filterText}
                  data-testid="institutions-filter-text"
                  onChange={(event) => {
                    setOffset(0);
                    setFilterText(event.target.value);
                  }}
                  placeholder="Nombre"
                />
              )}
            </Field>
          </div>
          {loaded.directory &&
            page.key === pageKey &&
            !directoryError &&
            visibleDirectory.length === 0 && (
              <p className="muted small">No hay instituciones que coincidan.</p>
            )}
          {visibleDirectory.map((institution) => (
            <Button
              key={institution.institutionId}
              type="button"
              className="quick-card"
              data-testid="institution-card"
              onClick={() => void open(institution)}
            >
              <span className="quick-card__icon">◎</span>
              <strong>{institution.name}</strong>
              <small>
                {KIND_LABELS[institution.kind]} · {institution.memberCount} miembros
                {institution.myRole === null ? '' : ` · ${institution.myRole.displayName}`}
              </small>
            </Button>
          ))}
          {offset > 0 && (
            <Button type="button" onClick={() => setOffset(offset - 50)}>
              Página anterior
            </Button>
          )}
          {offset + 50 < total && offset < 10000 && (
            <Button type="button" onClick={() => setOffset(offset + 50)}>
              Página siguiente
            </Button>
          )}
        </Section>
      )}

      {tab === 'invitations' && (
        <Section
          id={tabId + '-invitations-panel'}
          role="tabpanel"
          aria-labelledby={tabId + '-invitations'}
          className="list-stack"
          data-testid="institutions-invitations"
        >
          {loaded.invitations && !inboxError && invitations.length === 0 && (
            <p className="muted small">No tienes invitaciones pendientes.</p>
          )}
          {invitations.map((invitation) => (
            <article key={invitation.invitationId} data-testid="invitation-card">
              <Card
                title={invitation.institutionName}
                subtitle={
                  <>
                    {KIND_LABELS[invitation.institutionKind]} · rol {invitation.roleDisplayName} ·
                    invita {invitation.invitedByName}
                  </>
                }
                actions={
                  <Badge tone={invitation.expired ? 'danger' : 'neutral'}>
                    {invitation.expired ? 'vencida' : `vence ${dateLabel(invitation.expiresAt)}`}
                  </Badge>
                }
              >
                <div className="mission-card__foot">
                  <Button
                    type="button"
                    className="primary small"
                    disabled={busy !== null || invitation.expired}
                    data-testid="invitation-accept"
                    onClick={() => void respond(invitation, 'accept')}
                  >
                    {busy === invitation.invitationId ? 'Aceptando…' : 'Aceptar'}
                  </Button>
                  <Button
                    type="button"
                    className="ghost small"
                    disabled={busy !== null}
                    data-testid="invitation-decline"
                    onClick={() => void respond(invitation, 'decline')}
                  >
                    Rechazar
                  </Button>
                </div>
              </Card>
            </article>
          ))}
        </Section>
      )}

      <Section className="panel">
        <div className="panel-heading">
          <h3>Fundar una institución</h3>
          <Button
            type="button"
            className="text-action"
            disabled={busy === 'create'}
            data-testid="institutions-create-toggle"
            onClick={() => setShowCreate((current) => !current)}
          >
            {showCreate ? 'cerrar' : 'abrir'}
          </Button>
        </div>
        {showCreate && (
          <form
            className="profile-form"
            data-testid="institution-create-form"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <Field id="institution-kind" label="Tipo">
              {(control) => (
                <select
                  {...control}
                  value={kind}
                  disabled={busy === 'create'}
                  data-testid="institution-kind"
                  onChange={(event) => setKind(event.target.value as InstitutionKind)}
                >
                  {KINDS.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {KIND_LABELS[candidate]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field id="institution-name" label="Nombre">
              {(control) => (
                <input
                  {...control}
                  value={name}
                  disabled={busy === 'create'}
                  data-testid="institution-name"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Bodega Central"
                />
              )}
            </Field>
            <Field id="institution-description" label="Descripción (opcional)">
              {(control) => (
                <textarea
                  {...control}
                  value={description}
                  rows={2}
                  disabled={busy === 'create'}
                  data-testid="institution-description"
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Qué hace y a quién sirve"
                />
              )}
            </Field>
            <Button
              type="submit"
              className="primary"
              disabled={busy !== null}
              data-testid="institution-submit"
            >
              {busy === 'create' ? 'Fundando…' : 'Fundar'}
            </Button>
          </form>
        )}
      </Section>

      {selected !== null && (
        <Section className="panel" data-testid="institution-detail">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{KIND_LABELS[selected.kind]}</p>
              <h3>{selected.name}</h3>
            </div>
            <Button
              type="button"
              className="text-action"
              onClick={() => {
                generation.current++;
                navigation.current++;
                selectedId.current = null;
                setSelected(null);
              }}
            >
              cerrar
            </Button>
          </div>
          <p className="muted small">{selected.description ?? 'Sin descripción.'}</p>
          <dl className="stat-row">
            <div>
              <dt>Miembros</dt>
              <dd data-testid="institution-member-count">
                {membersVisible ? members.length : selected.memberCount}
              </dd>
            </div>
            <div>
              <dt>Mi rol</dt>
              <dd>{selected.myRole?.displayName ?? 'ninguno'}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{selected.status === 'active' ? 'activa' : 'archivada'}</dd>
            </div>
          </dl>

          {roster === 'loading' && <p role="status">Cargando miembros…</p>}
          {roster === 'forbidden' && (
            <p className="muted small">Necesitas una invitación para ver el padrón de miembros.</p>
          )}

          {membersVisible && (
            <div data-testid="institution-members">
              <h4>Miembros</h4>
              <ul className="list-stack">
                {members.map((member) => {
                  const targetRole = institutionRole(selected.kind, member.roleKey);
                  const canManage =
                    actorRole !== null &&
                    targetRole !== null &&
                    canManageInstitutionMember(actorRole, targetRole);
                  return (
                    <li key={member.characterId} className="member-row">
                      <span>
                        {member.name} · {member.roleDisplayName}
                      </span>
                      {canManage && (
                        <div className="member-actions">
                          <Field
                            id={`member-role-${member.characterId}`}
                            label={`Rol de ${member.name}`}
                          >
                            {(control) => (
                              <select
                                {...control}
                                value={roleDrafts[member.characterId] ?? member.roleKey}
                                disabled={busy === `role-${member.characterId}`}
                                data-testid={`member-role-${member.characterId}`}
                                onChange={(event) =>
                                  setRoleDrafts((current) => ({
                                    ...current,
                                    [member.characterId]: event.target.value,
                                  }))
                                }
                              >
                                {assignableRoles.map((role) => (
                                  <option key={role.key} value={role.key}>
                                    {role.displayName}
                                  </option>
                                ))}
                              </select>
                            )}
                          </Field>
                          <Button
                            type="button"
                            className="ghost small"
                            disabled={busy !== null}
                            onClick={() => void changeRole(member)}
                          >
                            Cambiar
                          </Button>
                          <Button
                            type="button"
                            className="ghost small"
                            disabled={busy !== null}
                            onClick={() => void remove(member)}
                          >
                            Remover
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {inviteRoles.length > 0 && (
            <form
              className="profile-form"
              data-testid="institution-invite-form"
              onSubmit={(event) => {
                event.preventDefault();
                void invite();
              }}
            >
              <h4>Invitar</h4>
              <Field id="institution-invite-id" label="ID del personaje">
                {(control) => (
                  <input
                    {...control}
                    value={inviteId}
                    data-testid="institution-invite-id"
                    onChange={(event) => setInviteId(event.target.value)}
                    placeholder="00000000-0000-4000-8000-000000000000"
                  />
                )}
              </Field>
              <Field id="institution-invite-role" label="Rol">
                {(control) => (
                  <select
                    {...control}
                    value={inviteRole}
                    data-testid="institution-invite-role"
                    onChange={(event) => setInviteRole(event.target.value)}
                  >
                    {inviteRoles.map((role) => (
                      <option key={role.key} value={role.key}>
                        {role.displayName}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Button
                type="submit"
                className="primary small"
                disabled={busy !== null || inviteId.trim() === ''}
                data-testid="institution-invite-submit"
              >
                {busy === 'invite' ? 'Invitando…' : 'Enviar invitación'}
              </Button>
            </form>
          )}

          <div className="side-actions">
            {selected.myRole !== null &&
              !selected.myRole.permissions.includes('archive_institution') && (
                <Button
                  type="button"
                  className="ghost small"
                  disabled={busy !== null || selected.myMembershipVersion == null}
                  data-testid="institution-leave"
                  onClick={() => void leave()}
                >
                  Salir
                </Button>
              )}
            {selected.myRole?.permissions.includes('archive_institution') === true && (
              <Button
                type="button"
                className="ghost small"
                disabled={busy !== null}
                data-testid="institution-archive"
                onClick={() => void archive()}
              >
                Archivar
              </Button>
            )}
          </div>
        </Section>
      )}
    </div>
  );
}
