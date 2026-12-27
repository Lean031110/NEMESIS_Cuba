declare module 'virtual:pilot-world' {
  const base: unknown;
  export default base;
  export const manifest: import('./sectorStream').Manifest & {
    zones: readonly {
      id: string;
      parentId: string;
      kind: 'neighborhood' | 'interior';
      status: 'TEST_ONLY';
      contentHash: string;
      version: string;
      source: string;
    }[];
  };
}
