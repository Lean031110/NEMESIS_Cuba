import type { JSX, ReactNode } from 'react';
import { cx } from './cx';

export interface CardProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly variant?: 'surface' | 'raised';
  readonly flush?: boolean;
  readonly title?: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly labelledBy?: string;
}

export function Card({
  children,
  className,
  variant = 'surface',
  flush = false,
  title,
  subtitle,
  actions,
  labelledBy,
}: CardProps): JSX.Element {
  const hasHeader = title !== undefined || subtitle !== undefined || actions !== undefined;
  return (
    <section
      className={cx(
        'nc-card',
        variant === 'raised' && 'nc-card--raised',
        flush && 'nc-card--flush',
        className,
      )}
      aria-labelledby={labelledBy}
    >
      {hasHeader && (
        <header className="nc-card__header">
          <div>
            {title !== undefined && (
              <h2 className="nc-card__title" id={labelledBy}>
                {title}
              </h2>
            )}
            {subtitle !== undefined && <p className="nc-card__subtitle">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}
