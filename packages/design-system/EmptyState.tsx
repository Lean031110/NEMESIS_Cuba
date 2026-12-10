import type { JSX, ReactNode } from 'react';

export interface EmptyStateProps {
  readonly title: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}

export function EmptyState({ title, children, action }: EmptyStateProps): JSX.Element {
  return (
    <div className="nc-empty">
      <p className="nc-empty__title">{title}</p>
      {children !== undefined && <p className="nc-empty__text">{children}</p>}
      {action}
    </div>
  );
}
