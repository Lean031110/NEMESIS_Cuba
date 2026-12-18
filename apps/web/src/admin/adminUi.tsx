import type { JSX, ReactNode } from 'react';
import {
  Badge,
  Button,
  EmptyState,
  Spinner,
  StatusBanner,
} from '../../../../packages/design-system';
import { AdminApiError } from './adminApi';

export function adminErrorMessage(error: unknown): string {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return 'La sesión administrativa caducó. Vuelve a entrar.';
    if (error.status === 403) return 'No tienes permiso para esta acción.';
    if (error.status === 409) return 'La operación choca con el estado actual. Recarga los datos.';
    if (error.status === 429) return 'Demasiadas solicitudes. Espera un momento.';
    return `Error ${error.status}: ${error.code}`;
  }
  return 'No se pudo completar la operación.';
}

export function Loading({ label }: { readonly label: string }): JSX.Element {
  return (
    <p className="admin-loading">
      <Spinner />
      <span>{label}</span>
    </p>
  );
}

export function ErrorNotice({
  error,
  onRetry,
}: {
  readonly error: string;
  readonly onRetry?: () => void;
}): JSX.Element {
  return (
    <StatusBanner tone="danger" title="No se pudo cargar la información">
      <p>{error}</p>
      {onRetry !== undefined && (
        <Button variant="quiet" size="sm" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </StatusBanner>
  );
}

export function Notice({
  tone = 'success',
  title,
  children,
}: {
  readonly tone?: 'info' | 'success' | 'warning' | 'danger';
  readonly title?: string;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <StatusBanner tone={tone} title={title}>
      {children}
    </StatusBanner>
  );
}

export function Pager({
  page,
  hasMore,
  busy,
  onPage,
  label,
}: {
  readonly page: number;
  readonly hasMore: boolean;
  readonly busy: boolean;
  readonly onPage: (page: number) => void;
  readonly label: string;
}): JSX.Element {
  return (
    <nav className="admin-pager" aria-label={`Paginación de ${label}`}>
      <Button
        variant="quiet"
        size="sm"
        disabled={busy || page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Anterior
      </Button>
      <span className="admin-pager__status">Página {page}</span>
      <Button
        variant="quiet"
        size="sm"
        disabled={busy || !hasMore}
        onClick={() => onPage(page + 1)}
      >
        Siguiente
      </Button>
    </nav>
  );
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return date.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' });
}

export function StatusBadge({ status }: { readonly status: string }): JSX.Element {
  const tone =
    status === 'open'
      ? 'warning'
      : status === 'reviewed'
        ? 'info'
        : status === 'actioned'
          ? 'success'
          : status === 'dismissed'
            ? 'neutral'
            : status === 'operational' || status === 'READY'
              ? 'success'
              : status === 'degraded' || status === 'test_only' || status === 'read_only'
                ? 'warning'
                : status === 'unavailable' || status === 'FAILED' || status === 'disabled'
                  ? 'danger'
                  : 'neutral';
  return <Badge tone={tone}>{status}</Badge>;
}

export function Empty({
  title,
  children,
}: {
  readonly title: string;
  readonly children?: ReactNode;
}): JSX.Element {
  return <EmptyState title={title}>{children}</EmptyState>;
}
