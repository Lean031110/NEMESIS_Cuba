import type { JSX } from 'react';
import { avatarLabel, composeAvatar, type CharacterAppearance } from '@nemesis/domain';
import { cx } from './cx';

export interface PixelAvatarProps {
  readonly appearance: CharacterAppearance;
  readonly size?: number;
  readonly className?: string;
  readonly label?: string;
}

/**
 * Sprite pixel-art del personaje. La misma composición se usa en el portal y
 * en Phaser; aquí se dibuja como SVG con rectángulos de 1×1 sin suavizado.
 */
export function PixelAvatar({
  appearance,
  size = 96,
  className,
  label,
}: PixelAvatarProps): JSX.Element {
  const sprite = composeAvatar(appearance);
  const width = Math.round((size * sprite.width) / sprite.height);
  return (
    <svg
      className={cx('pixel-avatar', className)}
      width={width}
      height={size}
      viewBox={`0 0 ${sprite.width} ${sprite.height}`}
      role="img"
      aria-label={label ?? `Personaje pixel-art: ${avatarLabel(appearance)}`}
      shapeRendering="crispEdges"
      style={{ imageRendering: 'pixelated' }}
    >
      <rect width={sprite.width} height={sprite.height} fill="#0c2029" />
      {sprite.pixels.map((row, y) =>
        row.map((pixel, x) => {
          if (pixel === '.') return null;
          const fill = sprite.palette[pixel];
          return fill === undefined ? null : (
            <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} />
          );
        }),
      )}
    </svg>
  );
}
