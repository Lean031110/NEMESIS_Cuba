import type { JSX } from 'react';
import type { CharacterAppearance } from '@nemesis/domain';
import { cx } from './cx';
import { PixelAvatar } from './PixelAvatar';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface AvatarProps {
  readonly name: string;
  /** Clave del contrato de perfil; no implica que exista una ilustración. */
  readonly avatarKey?: string | null;
  /** Apariencia real del personaje; si existe, se dibuja el sprite pixel-art. */
  readonly appearance?: CharacterAppearance | null;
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

const SPRITE_HEIGHT: Record<AvatarSize, number> = { sm: 32, md: 44, lg: 64 };

export function Avatar({
  name,
  avatarKey,
  appearance,
  size = 'md',
  className,
}: AvatarProps): JSX.Element {
  if (appearance !== undefined && appearance !== null) {
    return (
      <span
        className={cx('nc-avatar', 'nc-avatar--sprite', `nc-avatar--${size}`, className)}
        data-avatar-key={avatarKey ?? undefined}
      >
        <PixelAvatar
          appearance={appearance}
          size={SPRITE_HEIGHT[size]}
          label={`Avatar de ${name}`}
        />
      </span>
    );
  }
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
