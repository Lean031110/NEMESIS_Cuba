import type { JSX } from 'react';
import { cx } from './cx';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  readonly name: string;
  /** Clave del contrato de perfil; no implica que exista una ilustración. */
  readonly avatarKey?: string | null;
  readonly size?: AvatarSize;
  readonly className?: string;
}

function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return '?';
  }
  const first = words[0]?.[0] ?? '?';
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

export function Avatar({ name, avatarKey, size = 'md', className }: AvatarProps): JSX.Element {
  return (
    <span
      className={cx('nc-avatar', `nc-avatar--${size}`, className)}
      role="img"
      aria-label={`Avatar de ${name}`}
      data-avatar-key={avatarKey ?? undefined}
    >
      <span className="nc-avatar__initials" aria-hidden="true">
        {initials(name)}
      </span>
    </span>
  );
}
