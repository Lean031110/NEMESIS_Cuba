import type { JSX, ReactNode } from 'react';
import type { ApiFailure } from '../../api/client';
import { portalErrorMessage } from '../../api/publicApi';
import { Badge, Button, Card, Spinner, StatusBanner } from '../../ui';
import { ActionLink } from '../../app/components/ActionLink';
import { Link } from '../../app/router';

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Fecha editorial `YYYY-MM-DD` sin desplazamiento por zona horaria. */
export function formatContentDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (match === null) return iso;
  const month = MONTHS[Number(match[2]) - 1] ?? '';
  return `${Number(match[3])} de ${month} de ${match[1]}`;
}

export function formatTimestamp(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Intl.DateTimeFormat('es-CU', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Havana',
  }).format(ms);
}

export function PageHero({
  eyebrow,
  title,
  lead,
  actions,
  meta,
}: {
  readonly eyebrow?: string;
  readonly title: string;
  readonly lead?: string;
  readonly actions?: ReactNode;
  readonly meta?: ReactNode;
}): JSX.Element {
  return (
    <header className="page-hero">
      {eyebrow !== undefined && <p className="page-hero__eyebrow">{eyebrow}</p>}
      <h1 className="page-hero__title">{title}</h1>
      {lead !== undefined && <p className="page-hero__lead">{lead}</p>}
      {actions !== undefined && <div className="page-hero__actions">{actions}</div>}
      {meta !== undefined && <div className="page-hero__meta">{meta}</div>}
    </header>
  );
}

export function Section({
  id,
  eyebrow,
  title,
  description,
  actions,
  children,
  tone = 'plain',
}: {
  readonly id?: string;
  readonly eyebrow?: string;
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly tone?: 'plain' | 'sunken';
}): JSX.Element {
  return (
    <section
      className={tone === 'sunken' ? 'page-section page-section--sunken' : 'page-section'}
      id={id}
    >
      <div className="page-section__head">
        <div>
          {eyebrow !== undefined && <p className="page-section__eyebrow">{eyebrow}</p>}
          <h2 className="page-section__title">{title}</h2>
          {description !== undefined && <p className="page-section__description">{description}</p>}
        </div>
        {actions !== undefined && <div className="page-section__actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function Prose({ paragraphs }: { readonly paragraphs: readonly string[] }): JSX.Element {
  return (
    <div className="prose">
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </div>
  );
}

export function Meta({
  items,
}: {
  readonly items: ReadonlyArray<{ readonly label: string; readonly value: ReactNode }>;
}): JSX.Element {
  return (
    <dl className="meta-list">
      {items.map((item) => (
        <div className="meta-list__item" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StateBadge({
  state,
}: {
  readonly state: 'available' | 'partial' | 'planned';
}): JSX.Element {
  const map = {
    available: { tone: 'success' as const, label: 'Disponible' },
    partial: { tone: 'warning' as const, label: 'Parcial' },
    planned: { tone: 'info' as const, label: 'Planificado' },
  };
  return <Badge tone={map[state].tone}>{map[state].label}</Badge>;
}

export function LoadingBlock({ label = 'Cargando…' }: { readonly label?: string }): JSX.Element {
  return (
    <div className="async-block" role="status" aria-live="polite">
      <Spinner label={label} />
      <p>{label}</p>
    </div>
  );
}

export function ErrorBlock({
  failure,
  onRetry,
  title = 'No se pudo cargar la información',
}: {
  readonly failure: ApiFailure;
  readonly onRetry: () => void;
  readonly title?: string;
}): JSX.Element {
  return (
    <Card className="async-block async-block--error">
      <h3>{title}</h3>
      <p>{portalErrorMessage(failure)}</p>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </Card>
  );
}

export function EmptyBlock({
  title,
  text,
  action,
}: {
  readonly title: string;
  readonly text: string;
  readonly action?: ReactNode;
}): JSX.Element {
  return (
    <Card className="empty-block">
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </Card>
  );
}

export function Pagination({
  page,
  hasMore,
  onChange,
}: {
  readonly page: number;
  readonly hasMore: boolean;
  readonly onChange: (page: number) => void;
}): JSX.Element {
  return (
    <nav className="pagination" aria-label="Paginación">
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Anterior
      </Button>
      <span aria-live="polite">Página {page}</span>
      <Button size="sm" variant="secondary" disabled={!hasMore} onClick={() => onChange(page + 1)}>
        Siguiente
      </Button>
    </nav>
  );
}

export function Breadcrumbs({
  items,
}: {
  readonly items: ReadonlyArray<{ readonly label: string; readonly to?: string }>;
}): JSX.Element {
  return (
    <nav className="breadcrumbs" aria-label="Migas de pan">
      <ol>
        {items.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            {item.to === undefined ? (
              <span aria-current="page">{item.label}</span>
            ) : (
              <Link to={item.to}>{item.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Callout({
  tone = 'info',
  title,
  children,
}: {
  readonly tone?: 'info' | 'warning' | 'success' | 'danger';
  readonly title: string;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <StatusBanner tone={tone}>
      <strong>{title}</strong> {children}
    </StatusBanner>
  );
}

export function ActionPair({
  primary,
  secondary,
}: {
  readonly primary: { readonly to: string; readonly label: string };
  readonly secondary?: { readonly to: string; readonly label: string };
}): JSX.Element {
  return (
    <div className="action-pair">
      <ActionLink variant="primary" to={primary.to}>
        {primary.label}
      </ActionLink>
      {secondary !== undefined && (
        <ActionLink variant="secondary" to={secondary.to}>
          {secondary.label}
        </ActionLink>
      )}
    </div>
  );
}
