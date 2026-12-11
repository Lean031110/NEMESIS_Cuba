import type { JSX } from 'react';
import { usePackAsset } from './usePackAsset';

export interface PackIconProps {
  readonly assetId: string | null;
  readonly fallback: string;
  readonly alt?: string;
  readonly size?: number;
  readonly className?: string;
}

export function PackIcon({
  assetId,
  fallback,
  alt = '',
  size = 24,
  className,
}: PackIconProps): JSX.Element {
  const { asset: loaded } = usePackAsset(assetId ?? '', 'ui-icons');
  const asset = assetId === null ? undefined : loaded;
  if (asset === undefined) {
    return (
      <span
        className={
          className === undefined ? 'pack-icon-fallback' : `pack-icon-fallback ${className}`
        }
        aria-hidden={alt === '' ? true : undefined}
        aria-label={alt === '' ? undefined : alt}
      >
        {fallback}
      </span>
    );
  }
  return (
    <img
      className={className}
      src={asset.objectUrl}
      width={size}
      height={size}
      alt={alt}
      draggable={false}
    />
  );
}
