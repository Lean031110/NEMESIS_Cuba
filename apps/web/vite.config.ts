import { worldTiles } from './worldTiles.mjs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), worldTiles()],
  server: {
    // La API vive en el servicio Fastify; el navegador usa el mismo origen.
    proxy: {
      '/auth': 'http://localhost:3000',
      '/worlds': 'http://localhost:3000',
      '/public': 'http://localhost:3000',
      '/admin': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
      '/ready': 'http://localhost:3000',
      '/ws': { target: 'http://localhost:3000', ws: true },
    },
  },
});
