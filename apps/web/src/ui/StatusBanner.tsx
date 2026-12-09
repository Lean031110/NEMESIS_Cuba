import type { JSX, ReactNode } from 'react';
import { cx } from './cx';

export type StatusTone = 'info' | 'success' | 'warning' | 'danger';

export interface StatusBannerProps {
  readonly tone?: StatusTone;
  readonly title?: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
  readonly className?: string;
  readonly testId?: string;
}

export function StatusBanner({
  tone = 'info',
  title,
  children,
  action,
  className,
  testId,
}: StatusBannerProps): JSX.Element {
  const isAlert = tone === 'danger' || tone === 'warning';
  return (
    <div
      className={cx('nc-status', `nc-status--${tone}`, className)}
      role={isAlert ? 'alert' : 'status'}
      data-testid={testId}
    >
      <div className="nc-status__body">
        {title !== undefined && <p className="nc-status__title">{title}</p>}
        {children !== undefined && <div className="nc-status__text">{children}</div>}
      </div>
      {action}
    </div>
  );
}
