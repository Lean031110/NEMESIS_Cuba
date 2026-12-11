import type { CSSProperties, HTMLAttributes, JSX } from 'react';
import { usePackAsset } from './usePackAsset';

export interface NineSliceFrameProps extends HTMLAttributes<HTMLDivElement> {
  readonly assetId: string;
}

export function NineSliceFrame({
  assetId,
  className,
  children,
  style,
  ...rest
}: NineSliceFrameProps): JSX.Element {
  const loaded = usePackAsset(assetId, 'nine-slice').asset;
  const classes = [className, loaded !== undefined ? 'ns-frame ns-frame--loaded' : 'ns-frame']
    .filter((value) => value !== undefined && value !== '')
    .join(' ');
  const verifiedStyle =
    loaded === undefined
      ? style
      : ({ ...style, '--ns-source': `url("${loaded.objectUrl}")` } as CSSProperties);
  return (
    <div
      className={classes}
      data-ns-asset={loaded !== undefined ? assetId : undefined}
      style={verifiedStyle}
      {...rest}
    >
      {children}
    </div>
  );
}
