import { useCallback, useEffect, useState, type JSX } from 'react';
import { Badge, Button, Card } from '../../../../packages/design-system';
import { adminApi, type AdminSecurityAccount, type AdminSecuritySession } from './adminApi';
import { Empty, ErrorNotice, Loading, Notice, adminErrorMessage, formatDate } from './adminUi';

type Confirmation =
  | { readonly kind: 'disable'; readonly account: AdminSecurityAccount }
  | { readonly kind: 'enable'; readonly account: AdminSecurityAccount }
  | { readonly kind: 'revoke'; readonly session: AdminSecuritySession };

export function SecurityPanel({ currentId }: { readonly currentId: string }): JSX.Element {
  const [accounts, setAccounts] = useState<readonly AdminSecurityAccount[] | null>(null);
  const [sessions, setSessions] = useState<readonly AdminSecuritySession[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback((): void => {
    setLoading(true);
    setError(null);
    void Promise.all([adminApi.securityAccounts(), adminApi.securitySessions()])
      .then(([accountPage, sessionPage]) => {
        setAccounts(accountPage.items);
        setSessions(sessionPage.items);
      })
      .catch((caught) => setError(adminErrorMessage(caught)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  async function confirm(): Promise<void> {
    if (confirmation === null) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (confirmation.kind === 'disable') {
        await adminApi.disableAdminAccount(confirmation.account.id);
        setNotice(`Cuenta ${confirmation.account.username} deshabilitada y sesiones revocadas.`);
      } else if (confirmation.kind === 'enable') {
        await adminApi.enableAdminAccount(confirmation.account.id);
        setNotice(`Cuenta ${confirmation.account.username} habilitada.`);
      } else {
        await adminApi.revokeAdminSession(confirmation.session.id);
        setNotice(`Sesión de ${confirmation.session.username} revocada.`);
      }
      setConfirmation(null);
      load();
    } catch (caught) {
      setError(adminErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-stack">
      <div className="admin-toolbar">
        <div>
          <h2>Seguridad</h2>
          <p className="admin-muted">
            Cuentas administrativas y sesiones activas. Solo superadministración.
          </p>
        </div>
        <Button variant="quiet" size="sm" loading={loading} onClick={load}>
          Refrescar
        </Button>
      </div>
      <Badge tone="warning">admin.manage</Badge>
      {error !== null && <ErrorNotice error={error} onRetry={load} />}
      {notice !== null && <Notice tone="success">{notice}</Notice>}
      {loading && accounts === null && <Loading label="Cargando seguridad administrativa…" />}

      {confirmation !== null && (
        <Notice tone="danger" title="Confirmar intervención">
          <p>
            {confirmation.kind === 'revoke'
              ? `Se revocará la sesión de ${confirmation.session.username}.`
              : confirmation.kind === 'disable'
                ? `Se deshabilitará ${confirmation.account.username} y se cerrarán sus sesiones.`
                : `Se habilitará ${confirmation.account.username}.`}
          </p>
          <div className="admin-actions">
            <Button variant="danger" loading={busy} onClick={() => void confirm()}>
              Confirmar
            </Button>
            <Button variant="quiet" onClick={() => setConfirmation(null)}>
              Cancelar
            </Button>
          </div>
        </Notice>
      )}

      <Card title="Cuentas administrativas" subtitle="Rol, estado y sesiones activas">
        {accounts !== null && accounts.length === 0 && <Empty title="Sin cuentas" />}
        <ul className="admin-list">
          {(accounts ?? []).map((account) => (
            <li key={account.id}>
              <strong>{account.username}</strong> <Badge tone="info">{account.role}</Badge>{' '}
              {account.disabled ? (
                <Badge tone="danger">deshabilitada</Badge>
              ) : (
                <Badge tone="success">activa</Badge>
              )}
              <p className="admin-muted">
                {account.activeSessions} sesiones ·{' '}
                {account.lastSeenAt === null
                  ? 'sin acceso registrado'
                  : `último acceso ${formatDate(account.lastSeenAt)}`}
                {account.totpConfirmed ? ' · MFA confirmado' : ' · MFA pendiente'}
              </p>
              {account.id === currentId ? (
                <span className="admin-muted">Tu propia cuenta</span>
              ) : account.disabled ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setConfirmation({ kind: 'enable', account })}
                >
                  Habilitar
                </Button>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmation({ kind: 'disable', account })}
                >
                  Deshabilitar
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Sesiones activas" subtitle="Dispositivos con sesión administrativa vigente">
        {sessions !== null && sessions.length === 0 && <Empty title="Sin sesiones activas" />}
        <ul className="admin-list">
          {(sessions ?? []).map((session) => (
            <li key={session.id}>
              <strong>{session.username}</strong> <Badge tone="info">{session.role}</Badge>{' '}
              {session.current ? <Badge tone="success">esta sesión</Badge> : null}
              <p className="admin-muted">
                Inicio {formatDate(session.createdAt)} · último uso {formatDate(session.lastSeenAt)}{' '}
                · caduca {formatDate(session.expiresAt)}
              </p>
              {session.current ? null : (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmation({ kind: 'revoke', session })}
                >
                  Revocar sesión
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
