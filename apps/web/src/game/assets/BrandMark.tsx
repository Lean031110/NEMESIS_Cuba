import type { JSX } from 'react';
import { usePackAsset } from './usePackAsset';

export function BrandMark(): JSX.Element {
  const small = usePackAsset('brd-logo-015', 'brand').asset;
  const large = usePackAsset('brd-logo-018', 'brand').asset;
  if (small === undefined) {
    return (
      <span className="auth-brand auth-brand--fallback" role="img" aria-label="NÉMESIS CUBA">
        NÉMESIS CUBA
      </span>
    );
  }
  return (
    <img
      className="auth-brand"
      src={small.objectUrl}
      srcSet={large === undefined ? undefined : `${small.objectUrl} 1x, ${large.objectUrl} 8x`}
      alt="NÉMESIS CUBA"
      width={48}
      height={48}
      draggable={false}
    />
  );
}
