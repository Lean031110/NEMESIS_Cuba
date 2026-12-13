import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@nemesis/economy': fileURLToPath(new URL('../economy/src/index.ts', import.meta.url)),
    },
  },
});
