import { useEffect, useState } from 'react';
import { isCategoryEnabled, type AssetCategory } from './assetPack';
import { loadPackAsset, type LoadedAsset } from './loadPack';

export interface PackAssetState {
  readonly asset: LoadedAsset | undefined;
  readonly status: 'idle' | 'loading' | 'ready' | 'missing';
}

export function usePackAsset(assetId: string, category: AssetCategory): PackAssetState {
  const enabled = isCategoryEnabled(category);
  const [asset, setAsset] = useState<LoadedAsset | undefined>(undefined);
  const [status, setStatus] = useState<PackAssetState['status']>(enabled ? 'loading' : 'idle');

  useEffect(() => {
    if (!enabled) {
      setAsset(undefined);
      setStatus('idle');
      return;
    }
    let active = true;
    setStatus('loading');
    void loadPackAsset(assetId).then((loaded) => {
      if (!active) return;
      setAsset(loaded ?? undefined);
      setStatus(loaded === null ? 'missing' : 'ready');
    });
    return () => {
      active = false;
    };
  }, [assetId, enabled]);

  return { asset, status };
}
