import { useCallback, useEffect, useState, type JSX } from 'react';
import { Badge, Button, Card, Field } from '../../../../packages/design-system';
import {
  adminApi,
  type AdminChatHistoryPage,
  type AdminChatMember,
  type AdminChatOverview,
  type AdminChatReport,
  type AdminChatReportDetail,
  type AdminChatReportPage,
  type AdminChatModerationAction,
} from './adminApi';
import {
  Empty,
  ErrorNotice,
  Loading,
  Notice,
  Pager,
  StatusBadge,
  adminErrorMessage,
  formatDate,
} from './adminUi';

type ChatTab = 'summary' | 'reports' | 'history';

type PendingKind =
  'warn' | 'mute' | 'unmute' | 'remove_message' | 'disable_conversation' | 'resolve';

interface PendingAction {
  readonly kind: PendingKind;
  readonly report: AdminChatReport;
}

const ACTION_LABELS: Readonly<Record<PendingKind, string>> = {
  warn: 'Advertencia',
  mute: 'Silencio temporal',
  unmute: 'Levantar silencio',
  remove_message: 'Retirar mensaje',
  disable_conversation: 'Desactivar conversación',
  resolve: 'Resolver denuncia',
};

const MODERATION_ACTIONS: readonly AdminChatModerationAction[] = [
  'mute',
  'unmute',
  'remove_message',
  'disable_conversation',
  'warn',
];

const MUTE_DURATIONS: readonly { readonly minutes: number; readonly label: string }[] = [
  { minutes: 60, label: '1 hora' },
  { minutes: 360, label: '6 horas' },
  { minutes: 1440, label: '24 horas' },
  { minutes: 10080, label: '7 días' },
  { minutes: 43200, label: '30 días' },
];

const HISTORY_LABELS: Readonly<Record<string, string>> = {
  mute: 'Silencio',
  unmute: 'Silencio levantado',
  remove_message: 'Mensaje retirado',
  disable_conversation: 'Conversación desactivada',
  warn: 'Advertencia',
  'report.reviewed': 'Denuncia revisada',
  'report.dismissed': 'Denuncia descartada',
  'report.actioned': 'Denuncia con acción',
};

function actionLabel(action: string): string {
  return HISTORY_LABELS[action] ?? action;
}

function reportTarget(report: AdminChatReport): string | null {
  return report.message.senderId;
}

function conversationLabel(report: AdminChatReport): string {
  const kind = report.conversation.kind;
  const title = report.conversation.title;
  if (title !== null && title !== '') return `${title} (${kind})`;
  return `Conversación ${kind}`;
}

function Summary({
  overview,
  loading,
  error,
  onRefresh,
}: {
  readonly overview: AdminChatOverview | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly onRefresh: () => void;
}): JSX.Element {
  if (loading && overview === null) return <Loading label="Cargando resumen de moderación…" />;
  if (error !== null && overview === null) return <ErrorNotice error={error} onRetry={onRefresh} />;
  if (overview === null) return <Empty title="Sin datos de moderación" />;
  const cards = [
    ['Abiertos (pendientes de revisión)', overview.reports.open],
    ['Revisados', overview.reports.reviewed],
    ['Con acción aplicada', overview.reports.actioned],
    ['Descartados', overview.reports.dismissed],
    ['Reportes totales', overview.reports.total],
    ['Acciones administrativas', overview.moderation.total],
    ['Acciones en 24 h', overview.moderation.last24h],
    ['Mensajes en 24 h', overview.messages24h],
    ['Conversaciones', overview.conversations],
    ['Miembros silenciados', overview.mutedMembers],
  ] as const;
  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <p className="admin-muted">
          Datos del servidor · actualizado {formatDate(overview.updatedAt)}
        </p>
        <Button variant="quiet" size="sm" loading={loading} onClick={onRefresh}>
          Refrescar
        </Button>
      </div>
      <div className="admin-grid">
        {cards.map(([label, value]) => (
          <article key={label} className="admin-stat">
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </div>
      <div className="admin-chat-columns">
        <Card title="Últimas intervenciones" subtitle="Confirmadas por el servidor">
          {overview.recentModeration.length === 0 ? (
            <Empty title="Sin intervenciones registradas" />
          ) : (
            <ul className="admin-list">
              {overview.recentModeration.map((entry) => (
                <li key={entry.actionId}>
                  <strong>{actionLabel(entry.action)}</strong> · {entry.actor}
                  {entry.targetName === null ? '' : ` → ${entry.targetName}`}
                  <span className="admin-muted"> · {formatDate(entry.createdAt)}</span>
                  <p className="admin-muted">{entry.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Reportes recientes" subtitle="Actividad de la comunidad">
          {overview.recentReports.length === 0 ? (
            <Empty title="Sin reportes recientes" />
          ) : (
            <ul className="admin-list">
              {overview.recentReports.map((entry) => (
                <li key={entry.reportId}>
                  <StatusBadge status={entry.status} /> <strong>{entry.reporter}</strong>
                  <span className="admin-muted"> · {formatDate(entry.createdAt)}</span>
                  <p className="admin-muted">{entry.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Members({
  conversationId,
  onError,
}: {
  readonly conversationId: string;
  readonly onError: (message: string) => void;
}): JSX.Element {
  const [items, setItems] = useState<readonly AdminChatMember[] | null>(null);
  useEffect(() => {
    let active = true;
    void adminApi
      .chatMembers(conversationId)
      .then((value) => {
        if (active) setItems(value.items);
      })
      .catch((caught) => {
        if (active) onError(adminErrorMessage(caught));
      });
    return () => {
      active = false;
    };
  }, [conversationId, onError]);
  if (items === null) return <Loading label="Cargando miembros…" />;
  if (items.length === 0) return <Empty title="La conversación no tiene miembros" />;
  return (
    <ul className="admin-list">
      {items.map((member) => (
        <li key={member.characterId}>
          <strong>{member.name}</strong> · {member.role}
          {member.mutedUntil === null ? (
            ''
          ) : (
            <span className="admin-muted"> · silenciado hasta {formatDate(member.mutedUntil)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function CaseDetail({
  detail,
  loading,
  canWrite,
  pending,
  reason,
  reasonError,
  resolutionStatus,
  muteMinutes,
  busy,
  onStart,
  onCancel,
  onReason,
  onResolutionStatus,
  onMuteMinutes,
  onConfirm,
  onError,
}: {
  readonly detail: AdminChatReportDetail | null;
  readonly loading: boolean;
  readonly canWrite: boolean;
  readonly pending: PendingAction | null;
  readonly reason: string;
  readonly reasonError: string | null;
  readonly resolutionStatus: 'reviewed' | 'dismissed' | 'actioned';
  readonly muteMinutes: number;
  readonly busy: boolean;
  readonly onStart: (kind: PendingKind) => void;
  readonly onCancel: () => void;
  readonly onReason: (value: string) => void;
  readonly onResolutionStatus: (value: 'reviewed' | 'dismissed' | 'actioned') => void;
  readonly onMuteMinutes: (value: number) => void;
  readonly onConfirm: () => void;
  readonly onError: (message: string) => void;
}): JSX.Element {
  if (loading) return <Loading label="Cargando expediente…" />;
  if (detail === null) return <Empty title="Selecciona un reporte para ver el expediente" />;
  const target = reportTarget(detail);
  const isAdminMessage = detail.message.senderId === null;
  const toolDisabled = !canWrite;
  return (
    <div className="admin-stack">
      <div className="admin-case">
        <div className="admin-case__meta">
          <StatusBadge status={detail.status} />
          <span>{formatDate(detail.createdAt)}</span>
          <span>Denunciante: {detail.reporter.name}</span>
          <span>{conversationLabel(detail)}</span>
        </div>
        <h3>Motivo de la denuncia</h3>
        <p className="admin-case__reason">{detail.reason}</p>
        <h3>Mensaje reportado</h3>
        <blockquote className="admin-case__message">
          <p className="admin-muted">
            {detail.message.senderName ?? 'Aviso oficial'} · secuencia {detail.message.seq} ·{' '}
            {formatDate(detail.message.createdAt)}
            {detail.message.deleted ? ' · retirado' : ''}
          </p>
          <p className="admin-case__body">{detail.message.body}</p>
        </blockquote>
        {detail.status !== 'open' && (
          <Notice tone="info" title="Denuncia ya resuelta">
            <p>
              {detail.status} · {detail.reviewedBy ?? 'sin actor'} ·{' '}
              {detail.reviewedAt === null ? '' : formatDate(detail.reviewedAt)}
            </p>
            <p>{detail.resolution}</p>
          </Notice>
        )}
        <details className="admin-details">
          <summary>Miembros de la conversación</summary>
          <Members conversationId={detail.conversationId} onError={onError} />
        </details>
        {detail.relatedModeration.length > 0 && (
          <details className="admin-details">
            <summary>Intervenciones previas en esta conversación</summary>
            <ul className="admin-list">
              {detail.relatedModeration.map((entry) => (
                <li key={entry.id}>
                  <strong>{actionLabel(entry.action)}</strong> · {entry.actor} ·{' '}
                  {formatDate(entry.createdAt)}
                  <p className="admin-muted">{entry.reason}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <section className="admin-tools" aria-label="Herramientas de moderación">
        <h3>Herramientas de moderación</h3>
        {toolDisabled && (
          <Notice tone="info" title="Modo de solo lectura">
            Tu rol permite consultar, pero no aplicar intervenciones.
          </Notice>
        )}
        <div className="admin-actions">
          <Button
            variant="secondary"
            size="sm"
            disabled={toolDisabled || isAdminMessage}
            onClick={() => onStart('warn')}
          >
            Advertir
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={toolDisabled || isAdminMessage}
            onClick={() => onStart('mute')}
          >
            Silenciar
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={toolDisabled || isAdminMessage}
            onClick={() => onStart('unmute')}
          >
            Levantar silencio
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={toolDisabled || detail.message.deleted}
            onClick={() => onStart('remove_message')}
          >
            Retirar mensaje
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={toolDisabled || detail.conversation.status === 'disabled'}
            onClick={() => onStart('disable_conversation')}
          >
            Desactivar conversación
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={toolDisabled || detail.status !== 'open'}
            onClick={() => onStart('resolve')}
          >
            Resolver denuncia
          </Button>
        </div>
        {isAdminMessage && (
          <p className="admin-muted">
            El mensaje es un aviso oficial: no pertenece a un personaje y no admite advertencia ni
            silencio sobre el remitente.
          </p>
        )}
        {target === null && !isAdminMessage && (
          <p className="admin-muted">El mensaje no tiene un personaje objetivo identificable.</p>
        )}
        {pending !== null && (
          <div className="admin-confirm" role="group" aria-labelledby="admin-confirm-title">
            <h4 id="admin-confirm-title">Confirmar: {ACTION_LABELS[pending.kind]}</h4>
            <p className="admin-muted">
              {pending.kind === 'resolve'
                ? 'La denuncia quedará cerrada con el motivo indicado. La acción se audita.'
                : `Se aplicará sobre ${
                    pending.kind === 'disable_conversation'
                      ? conversationLabel(pending.report)
                      : (pending.report.message.senderName ?? 'el remitente del mensaje')
                  }. No se borra historial. La acción se audita.`}
            </p>
            {pending.kind === 'resolve' && (
              <Field id="admin-resolve-status" label="Resultado de la denuncia">
                {(control) => (
                  <select
                    {...control}
                    value={resolutionStatus}
                    onChange={(event) =>
                      onResolutionStatus(
                        event.target.value as 'reviewed' | 'dismissed' | 'actioned',
                      )
                    }
                  >
                    <option value="reviewed">Revisada</option>
                    <option value="actioned">Con acción aplicada</option>
                    <option value="dismissed">Descartada</option>
                  </select>
                )}
              </Field>
            )}
            {pending.kind === 'mute' && (
              <Field id="admin-mute-duration" label="Duración del silencio">
                {(control) => (
                  <select
                    {...control}
                    value={muteMinutes}
                    onChange={(event) => onMuteMinutes(Number(event.target.value))}
                  >
                    {MUTE_DURATIONS.map((option) => (
                      <option key={option.minutes} value={option.minutes}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <Field
              id="admin-confirm-reason"
              label="Motivo de la intervención (3–280 caracteres)"
              hint="Se guarda en la auditoría junto con tu identidad administrativa."
              error={reasonError}
            >
              {(control) => (
                <textarea
                  {...control}
                  rows={3}
                  maxLength={280}
                  value={reason}
                  onChange={(event) => onReason(event.target.value)}
                />
              )}
            </Field>
            <div className="admin-actions">
              <Button variant="danger" loading={busy} onClick={onConfirm}>
                Confirmar {ACTION_LABELS[pending.kind].toLowerCase()}
              </Button>
              <Button variant="quiet" disabled={busy} onClick={onCancel}>
                Cancelar
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export function ChatModeration({
  permissions,
}: {
  readonly permissions: readonly string[];
}): JSX.Element {
  const canWrite = permissions.includes('moderation.write');
  const [tab, setTab] = useState<ChatTab>('summary');

  const [overview, setOverview] = useState<AdminChatOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [applied, setApplied] = useState({ status: '', query: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [reports, setReports] = useState<AdminChatReportPage | null>(null);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportsError, setReportsError] = useState<string | null>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminChatReportDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [resolutionStatus, setResolutionStatus] = useState<'reviewed' | 'dismissed' | 'actioned'>(
    'reviewed',
  );
  const [muteMinutes, setMuteMinutes] = useState(1440);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [history, setHistory] = useState<AdminChatHistoryPage | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyAction, setHistoryAction] = useState('');

  const loadOverview = useCallback((): void => {
    setOverviewLoading(true);
    setOverviewError(null);
    void adminApi
      .chatOverview()
      .then((value) => setOverview(value))
      .catch((caught) => setOverviewError(adminErrorMessage(caught)))
      .finally(() => setOverviewLoading(false));
  }, []);

  const loadReports = useCallback((): void => {
    setReportsLoading(true);
    setReportsError(null);
    void adminApi
      .chatReports({
        status: applied.status,
        q: applied.query,
        from: applied.from,
        to: applied.to,
        page,
      })
      .then((value) => setReports(value))
      .catch((caught) => setReportsError(adminErrorMessage(caught)))
      .finally(() => setReportsLoading(false));
  }, [applied, page]);

  const loadHistory = useCallback((): void => {
    setHistoryLoading(true);
    setHistoryError(null);
    void adminApi
      .chatHistory({ page: historyPage, action: historyAction })
      .then((value) => setHistory(value))
      .catch((caught) => setHistoryError(adminErrorMessage(caught)))
      .finally(() => setHistoryLoading(false));
  }, [historyPage, historyAction]);

  useEffect(loadOverview, [loadOverview]);
  useEffect(loadReports, [loadReports]);
  useEffect(() => {
    if (tab !== 'history') return;
    loadHistory();
  }, [tab, loadHistory]);

  const loadDetail = useCallback((reportId: string): void => {
    setDetailLoading(true);
    setDetailError(null);
    void adminApi
      .chatReport(reportId)
      .then((value) => setDetail(value))
      .catch((caught) => setDetailError(adminErrorMessage(caught)))
      .finally(() => setDetailLoading(false));
  }, []);

  function openCase(reportId: string): void {
    setSelected(reportId);
    setPending(null);
    setReason('');
    setReasonError(null);
    setDetail(null);
    loadDetail(reportId);
  }

  function reloadAfterMutation(reportId: string): void {
    loadOverview();
    loadReports();
    if (tab === 'history') loadHistory();
    loadDetail(reportId);
  }

  function startAction(kind: PendingKind): void {
    if (detail === null) return;
    setPending({ kind, report: detail });
    setReason('');
    setReasonError(null);
    setError(null);
    setNotice(null);
  }

  function cancelAction(): void {
    setPending(null);
    setReason('');
    setReasonError(null);
  }

  async function confirmAction(): Promise<void> {
    if (pending === null || detail === null) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setReasonError('Escribe un motivo de al menos 3 caracteres.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (pending.kind === 'resolve') {
        const result = await adminApi.resolveChatReport(pending.report.reportId, {
          status: resolutionStatus,
          resolution: trimmed,
        });
        setNotice(
          `Denuncia resuelta como ${result.report.status}. Confirmada por el servidor y auditada.`,
        );
      } else {
        const target = pending.report.message.senderId;
        const input = {
          action: pending.kind,
          reason: trimmed,
          ...(pending.kind === 'remove_message'
            ? { messageId: pending.report.messageId }
            : { conversationId: pending.report.conversationId }),
          ...(target === null ? {} : { targetCharacterId: target }),
          ...(pending.kind === 'mute' ? { untilMinutes: muteMinutes } : {}),
        };
        const result = await adminApi.moderateChat(input);
        setNotice(
          `Intervención confirmada por el servidor: ${actionLabel(result.moderation.action)} · ${formatDate(result.moderation.createdAt)}.`,
        );
      }
      setPending(null);
      setReason('');
      setReasonError(null);
      reloadAfterMutation(pending.report.reportId);
    } catch (caught) {
      setError(adminErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function applyFilters(): void {
    setApplied({ status, query, from, to });
    setPage(1);
  }

  function clearFilters(): void {
    setStatus('');
    setQuery('');
    setFrom('');
    setTo('');
    setApplied({ status: '', query: '', from: '', to: '' });
    setPage(1);
  }

  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <div>
          <h2>Moderación de chat</h2>
          <p className="admin-muted">
            Bandeja de denuncias, herramientas de intervención e historial auditado.
            {canWrite ? '' : ' Tu rol es de solo lectura.'}
          </p>
        </div>
        <div className="admin-actions">
          <Badge tone={canWrite ? 'success' : 'info'}>
            {canWrite ? 'moderation.write' : 'moderation.read'}
          </Badge>
        </div>
      </div>
      <nav className="admin-subtabs" aria-label="Secciones de moderación">
        {(
          [
            ['summary', 'Resumen'],
            ['reports', 'Bandeja de reportes'],
            ['history', 'Historial'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {error !== null && (
        <Notice tone="danger" title="Operación rechazada">
          <p>{error}</p>
        </Notice>
      )}
      {notice !== null && (
        <Notice tone="success" title="Resultado confirmado">
          <p>{notice}</p>
        </Notice>
      )}

      {tab === 'summary' && (
        <Summary
          overview={overview}
          loading={overviewLoading}
          error={overviewError}
          onRefresh={loadOverview}
        />
      )}

      {tab === 'reports' && (
        <div className="admin-stack">
          <Card title="Filtros" subtitle="Estado, motivo y fecha de la denuncia">
            <form
              className="admin-form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                applyFilters();
              }}
            >
              <Field id="chat-filter-status" label="Estado">
                {(control) => (
                  <select {...control} value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Todos</option>
                    <option value="open">Abiertos</option>
                    <option value="reviewed">Revisados</option>
                    <option value="actioned">Con acción</option>
                    <option value="dismissed">Descartados</option>
                  </select>
                )}
              </Field>
              <Field id="chat-filter-q" label="Motivo contiene">
                {(control) => (
                  <input
                    {...control}
                    value={query}
                    maxLength={80}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                )}
              </Field>
              <Field id="chat-filter-from" label="Desde">
                {(control) => (
                  <input
                    {...control}
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                )}
              </Field>
              <Field id="chat-filter-to" label="Hasta">
                {(control) => (
                  <input
                    {...control}
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                )}
              </Field>
              <div className="admin-actions admin-span">
                <Button type="submit" variant="primary" size="sm">
                  Aplicar filtros
                </Button>
                <Button variant="quiet" size="sm" onClick={clearFilters}>
                  Limpiar
                </Button>
                <Button variant="quiet" size="sm" loading={reportsLoading} onClick={loadReports}>
                  Refrescar
                </Button>
              </div>
            </form>
          </Card>
          {reportsError !== null && <ErrorNotice error={reportsError} onRetry={loadReports} />}
          {reportsLoading && reports === null && <Loading label="Cargando reportes…" />}
          {reports !== null && reports.items.length === 0 && (
            <Empty title="No hay reportes con estos filtros">
              Ajusta el estado, el motivo o las fechas.
            </Empty>
          )}
          {reports !== null && reports.items.length > 0 && (
            <>
              <ul className="admin-case-list">
                {reports.items.map((report) => (
                  <li key={report.reportId}>
                    <article
                      className={
                        selected === report.reportId
                          ? 'admin-case-row admin-case-row--active'
                          : 'admin-case-row'
                      }
                    >
                      <header>
                        <StatusBadge status={report.status} />
                        <strong>{report.reporter.name}</strong>
                        <span className="admin-muted">{formatDate(report.createdAt)}</span>
                        <span className="admin-muted">{conversationLabel(report)}</span>
                      </header>
                      <p className="admin-case-row__reason">{report.reason}</p>
                      <p className="admin-case-row__message">
                        {report.message.senderName ?? 'Aviso oficial'}: {report.message.body}
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-expanded={selected === report.reportId}
                        onClick={() => openCase(report.reportId)}
                      >
                        {selected === report.reportId ? 'Recargar expediente' : 'Ver expediente'}
                      </Button>
                    </article>
                  </li>
                ))}
              </ul>
              <Pager
                page={reports.page}
                hasMore={reports.hasMore}
                busy={reportsLoading}
                onPage={setPage}
                label="reportes de chat"
              />
            </>
          )}
          {selected !== null && (
            <Card
              title="Expediente del reporte"
              subtitle="Detalle, mensaje reportado y herramientas"
              actions={
                <Button
                  variant="quiet"
                  size="sm"
                  loading={detailLoading}
                  onClick={() => loadDetail(selected)}
                >
                  Refrescar expediente
                </Button>
              }
            >
              {detailError !== null && (
                <ErrorNotice error={detailError} onRetry={() => loadDetail(selected)} />
              )}
              <CaseDetail
                detail={detail}
                loading={detailLoading && detail === null}
                canWrite={canWrite}
                pending={pending}
                reason={reason}
                reasonError={reasonError}
                resolutionStatus={resolutionStatus}
                muteMinutes={muteMinutes}
                busy={busy}
                onStart={startAction}
                onCancel={cancelAction}
                onReason={(value) => {
                  setReason(value);
                  if (value.trim().length >= 3) setReasonError(null);
                }}
                onResolutionStatus={setResolutionStatus}
                onMuteMinutes={setMuteMinutes}
                onConfirm={() => void confirmAction()}
                onError={setError}
              />
            </Card>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="admin-stack">
          <div className="admin-toolbar">
            <Field id="chat-history-action" label="Tipo de intervención">
              {(control) => (
                <select
                  {...control}
                  value={historyAction}
                  onChange={(event) => {
                    setHistoryAction(event.target.value);
                    setHistoryPage(1);
                  }}
                >
                  <option value="">Todas</option>
                  {MODERATION_ACTIONS.map((action) => (
                    <option key={action} value={action}>
                      {actionLabel(action)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Button variant="quiet" size="sm" loading={historyLoading} onClick={loadHistory}>
              Refrescar
            </Button>
          </div>
          {historyError !== null && <ErrorNotice error={historyError} onRetry={loadHistory} />}
          {historyLoading && history === null && <Loading label="Cargando historial…" />}
          {history !== null && history.items.length === 0 && (
            <Empty title="Sin intervenciones registradas" />
          )}
          {history !== null && history.items.length > 0 && (
            <>
              <ul className="admin-list admin-history">
                {history.items.map((entry) => (
                  <li key={`${entry.kind}:${entry.id}`}>
                    <header>
                      <Badge tone={entry.kind === 'report' ? 'info' : 'warning'}>
                        {entry.kind === 'report' ? 'denuncia' : 'intervención'}
                      </Badge>{' '}
                      <strong>{actionLabel(entry.action)}</strong>
                      <span className="admin-muted"> · {formatDate(entry.createdAt)}</span>
                    </header>
                    <p className="admin-muted">
                      Actor: {entry.actor}
                      {entry.actorRole === null ? '' : ` (${entry.actorRole})`}
                      {entry.targetName === null ? '' : ` · Afectado: ${entry.targetName}`}
                      {entry.conversationTitle === null
                        ? ''
                        : ` · Conversación: ${entry.conversationTitle}`}
                    </p>
                    <p>{entry.reason}</p>
                    <p className="admin-muted">Resultado: {entry.outcome}</p>
                  </li>
                ))}
              </ul>
              <Pager
                page={history.page}
                hasMore={history.hasMore}
                busy={historyLoading}
                onPage={setHistoryPage}
                label="historial de moderación"
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
