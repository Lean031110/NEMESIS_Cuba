import type { JSX } from 'react';
import { cx } from './cx';

export interface SpinnerProps {
  readonly className?: string;
  readonly label?: string;
}

export function Spinner({ className, label = 'Cargando' }: SpinnerProps): JSX.Element {
  return (
    <span
      className={cx('nc-spinner', className)}
      role="status"
      aria-label={label}
      data-testid="spinner"
    />
  );
}
