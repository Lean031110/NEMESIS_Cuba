import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { assetPackPlugin } from './vite-asset-pack-plugin';

export default defineConfig({
  plugins: [react(), assetPackPlugin()],
  // El pack visual no se publica por defecto: solo entra en dist cuando el
  // plugin copia las categorías habilitadas por VITE_ASSET_PACK.
  publicDir: false,
  server: {
    // La API vive en el servicio Fastify; el navegador usa el mismo origen.
    proxy: {
      '/auth': 'http://localhost:3000',
      '/worlds': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
      '/ready': 'http://localhost:3000',
      '/ws': { target: 'http://localhost:3000', ws: true },
    },
  },
});
