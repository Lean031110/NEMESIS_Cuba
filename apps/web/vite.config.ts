import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// PATH fijo: el binario se resuelve en directorios de sistema, no en rutas
// escribibles heredadas del entorno del proceso.
const GIT_PATH = '/usr/local/bin:/usr/bin:/bin';

function gitHead(): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      env: { PATH: GIT_PATH },
    }).trim();
  } catch {
    return 'unknown';
  }
}

/**
 * Publica `/release.json` con el commit que originó el build. El smoke remoto
 * lo compara con el commit esperado para acreditar qué artefacto está servido.
 */
function releaseMarker(): Plugin {
  let outDir = '';
  return {
    name: 'nemesis-release-marker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const marker = {
        schema: 1,
        commit: process.env['GITHUB_SHA'] || gitHead(),
        builtAt: new Date().toISOString(),
      };
      writeFileSync(path.join(outDir, 'release.json'), `${JSON.stringify(marker, null, 2)}\n`);
    },
  };
}

export default defineConfig({
  plugins: [react(), releaseMarker()],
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
