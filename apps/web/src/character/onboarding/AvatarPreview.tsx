import type { JSX } from 'react';
import type { CharacterAppearance } from '@nemesis/domain';
import { PixelAvatar } from '../../ui';

/** Vista previa del sprite real que se guarda en el servidor. */
export function AvatarPreview({
  appearance,
  size = 264,
}: {
  readonly appearance: CharacterAppearance;
  readonly size?: number;
}): JSX.Element {
  return <PixelAvatar appearance={appearance} size={size} className="avatar-preview" />;
}
