import type { JSX, ReactNode } from 'react';
import { cx } from './cx';

export type BadgeTone = 'neutral' | 'info' | 'gold' | 'success' | 'warning' | 'danger';

export interface BadgeProps {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
  readonly className?: string;
}

export function Badge({ children, tone = 'neutral', className }: BadgeProps): JSX.Element {
  return (
    <span className={cx('nc-badge', tone !== 'neutral' && `nc-badge--${tone}`, className)}>
      {children}
    </span>
  );
}
