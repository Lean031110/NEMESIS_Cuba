import type { HTMLAttributes, JSX } from 'react';
import { usePackAsset } from './usePackAsset';

export interface NineSliceFrameProps extends HTMLAttributes<HTMLDivElement> {
  readonly assetId: string;
}

export function NineSliceFrame({
  assetId,
  className,
  children,
  ...rest
}: NineSliceFrameProps): JSX.Element {
  const loaded = usePackAsset(assetId, 'nine-slice').asset !== undefined;
  const classes = [className, loaded ? `ns-frame ns-frame--loaded ns-${assetId}` : 'ns-frame']
    .filter((value) => value !== undefined && value !== '')
    .join(' ');
  return (
    <div className={classes} data-ns-asset={loaded ? assetId : undefined} {...rest}>
      {children}
    </div>
  );
}
