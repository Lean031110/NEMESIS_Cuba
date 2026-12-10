import type { JSX, ReactNode } from 'react';
import { Link, type LinkProps } from '../router';
import { cx } from '../../ui/cx';

export interface ActionLinkProps extends Omit<LinkProps, 'children'> {
  readonly variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  readonly size?: 'md' | 'sm';
  readonly block?: boolean;
  readonly children: ReactNode;
}

/** Enlace con apariencia de botón; no anida un `<a>` dentro de un `<button>`. */
export function ActionLink({
  variant = 'secondary',
  size = 'md',
  block = false,
  className,
  children,
  ...rest
}: ActionLinkProps): JSX.Element {
  return (
    <Link
      {...rest}
      className={cx(
        'nc-button',
        `nc-button--${variant}`,
        size === 'sm' && 'nc-button--sm',
        block && 'nc-button--block',
        'nc-button--link',
        className,
      )}
    >
      {children}
    </Link>
  );
}
