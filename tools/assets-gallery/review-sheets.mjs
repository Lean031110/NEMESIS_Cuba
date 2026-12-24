#!/usr/bin/env node
/* global document */
/**
 * Hojas de revisión artística por familia.
 *
 * Genera PNG en `docs/art/evidence/review-*.png` con cada atlas a tamaño
 * nativo (1×), 2× y 3×, sus frames individuales, las máscaras 0-15 del
 * tileset y la ficha de estado/licencia. Sirven para revisar el arte sin abrir
 * la galería interactiva. Requiere Chromium de Playwright.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = resolve(root, 'docs/art/evidence');
const manifest = JSON.parse(
  readFileSync(resolve(root, 'tools/assets-gallery/manifest.json'), 'utf8'),
);

const sceneShots = [
  'docs/art/evidence/game-barrio-dentro-1366x768.png',
  'docs/art/evidence/game-phaser-1366x768.png',
].filter((path) => existsSync(resolve(root, path)));

const sheets = [
  {
    slug: 'terrain',
    title: 'Terreno y tilesets',
    ids: ['terrain-caribbean-v002', 'generated-ground-tileset-v001'],
  },
  {
    slug: 'buildings',
    title: 'Arquitectura cubana',
    ids: ['buildings-community-v002', 'generated-cuban-buildings-v001'],
  },
  { slug: 'citizens', title: 'Ciudadanos', ids: ['characters-citizens-v002'] },
  {
    slug: 'props',
    title: 'Props urbanos',
    ids: ['props-urban-v002', 'generated-urban-props-v001'],
  },
  { slug: 'vehicles', title: 'Vehículos', ids: ['vehicles-cuban-v001'] },
  {
    slug: 'interiors-effects-ui',
    title: 'Interiores, efectos e interfaz',
    ids: ['interiors-furniture-v001', 'effects-ambient-v001', 'ui-icons-v001'],
  },
];

function dataUrl(path) {
  const extension = path.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  return `data:${extension};base64,${readFileSync(path).toString('base64')}`;
}

function escapeHtml(value) {
  return String(value ?? '—')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function assetBlock(asset) {
  const file = resolve(root, asset.path);
  if (!existsSync(file)) return '';
  const metadataFile = asset.metadataPath ? resolve(root, asset.metadataPath) : null;
  const metadata =
    metadataFile && existsSync(metadataFile)
      ? JSON.parse(readFileSync(metadataFile, 'utf8'))
      : null;
  const url = dataUrl(file);
  const meta = JSON.stringify({
    assetId: asset.id,
    grid: metadata?.grid,
    cell: metadata?.cell,
    frames: metadata?.frames,
    families: metadata?.families,
    animations: metadata?.animations ?? [],
  });
  const animations = (metadata?.animations ?? [])
    .map(
      (animation) =>
        `<li><code>${escapeHtml(animation.id)}</code> — fila ${animation.row ?? '—'}, ${animation.from ?? '—'}–${animation.to ?? '—'}, ${animation.frames ?? '—'} frames, ${animation.fps ?? '—'} fps</li>`,
    )
    .join('');
  return `
  <article class="asset" data-asset="${escapeHtml(asset.id)}">
    <header>
      <h2>${escapeHtml(asset.name)} <small>${escapeHtml(asset.id)}</small></h2>
      <dl>
        <dt>Versión</dt><dd>${escapeHtml(asset.version)}</dd>
        <dt>Estado</dt><dd>${escapeHtml(asset.status)} · ${escapeHtml(asset.integrationStatus)}</dd>
        <dt>Licencia</dt><dd>${escapeHtml(asset.licenseId)} · ${escapeHtml(asset.licenseStatus)}</dd>
        <dt>Procedencia</dt><dd>${escapeHtml(asset.provider)} · ${escapeHtml(asset.provenance)}</dd>
        <dt>Tamaño</dt><dd>${asset.width}×${asset.height} px${asset.cell ? ` · celda ${asset.cell.width}×${asset.cell.height}` : ''}${asset.grid ? ` · cuadrícula ${asset.grid.columns}×${asset.grid.rows}` : ''}</dd>
        <dt>SHA-256</dt><dd><code>${escapeHtml(asset.sha256)}</code></dd>
        <dt>Notas</dt><dd>${escapeHtml(asset.integrationNotes)}</dd>
      </dl>
    </header>
    <section class="scales">
      <figure><figcaption>Tamaño nativo (1×)</figcaption><img src="${url}" style="width:${asset.width}px" alt=""></figure>
      <figure><figcaption>Ampliación 2×</figcaption><img src="${url}" style="width:${asset.width * 2}px" alt=""></figure>
      <figure><figcaption>Ampliación 3×</figcaption><img src="${url}" style="width:${asset.width * 3}px" alt=""></figure>
    </section>
    ${animations ? `<section><h3>Animaciones</h3><ul>${animations}</ul></section>` : ''}
    <section class="extra" data-meta='${escapeHtml(meta)}'></section>
  </article>`;
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1320, height: 900 } });
  try {
    for (const sheet of sheets) {
      const assets = sheet.ids
        .map((id) => manifest.assets.find((asset) => asset.id === id))
        .filter(Boolean);
      const html = `<!doctype html><html><head><meta charset="utf-8"><style>
        body{margin:0;padding:24px;background:#10191d;color:#ecf0e6;font-family:system-ui,sans-serif;font-size:13px}
        h1{font-size:22px;margin:0 0 16px;color:#d9ad67}
        h2{font-size:17px;margin:0 0 6px} h2 small{color:#aab9b3;font-weight:400;font-size:12px}
        h3{font-size:13px;margin:14px 0 6px;color:#d9ad67}
        .asset{border:1px solid #344b51;border-radius:12px;padding:16px;margin-bottom:18px;background:#18262b}
        dl{display:grid;grid-template-columns:110px 1fr;gap:3px 10px;margin:0 0 12px;font-size:12px}
        dt{color:#aab9b3} dd{margin:0;overflow-wrap:anywhere} code{font-size:11px;color:#c9d6cf}
        .scales{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start}
        figure{margin:0} figcaption{color:#aab9b3;font-size:11px;margin-bottom:4px}
        img,canvas{image-rendering:pixelated;display:block;border:1px solid #344b51;background-color:#1b2a2f;background-image:linear-gradient(45deg,#24363c 25%,transparent 25%),linear-gradient(-45deg,#24363c 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#24363c 75%),linear-gradient(-45deg,transparent 75%,#24363c 75%);background-size:12px 12px;background-position:0 0,0 6px,6px -6px,-6px 0}
        .frames{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
        .frames figure{display:grid;gap:2px} .frames figcaption{font-size:10px}
        ul{margin:4px 0 0;padding-left:18px}
      </style></head><body><h1>NÉMESIS CUBA · revisión de ${escapeHtml(sheet.title)}</h1>
      ${assets.map(assetBlock).join('')}
      ${
        sceneShots.length > 0
          ? `<section class="asset"><h2>Escena real en Phaser (QA)</h2><p>Captura de la escena jugable donde se consumen terreno, props, edificios, ciudadanos y vehículos. No es arte final ni aprobación.</p>${sceneShots
              .map(
                (path) =>
                  `<figure><figcaption>${escapeHtml(path)}</figcaption><img src="${dataUrl(resolve(root, path))}" style="width:100%;max-width:1100px" alt="Escena Phaser"></figure>`,
              )
              .join('')}</section>`
          : ''
      }</body></html>`;
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(async () => {
        for (const block of document.querySelectorAll('.extra')) {
          const meta = JSON.parse(block.dataset.meta);
          const assetElement = block.closest('.asset');
          const sourceImage = assetElement.querySelector('.scales img');
          if (meta.cell && Array.isArray(meta.frames)) {
            const title = document.createElement('h3');
            title.textContent = `Frames individuales a 2× (${meta.frames.length})`;
            block.append(title);
            const grid = document.createElement('div');
            grid.className = 'frames';
            for (const frame of meta.frames) {
              const figure = document.createElement('figure');
              const canvas = document.createElement('canvas');
              const scale = 2;
              canvas.width = meta.cell.width * scale;
              canvas.height = meta.cell.height * scale;
              const context = canvas.getContext('2d');
              context.imageSmoothingEnabled = false;
              const column = Number.isInteger(frame.frame)
                ? frame.frame % meta.grid.columns
                : (frame.centerColumns?.[0] ?? frame.column ?? 0);
              const row = Number.isInteger(frame.frame)
                ? Math.floor(frame.frame / meta.grid.columns)
                : (frame.row ?? 0);
              context.drawImage(
                sourceImage,
                column * meta.cell.width,
                row * meta.cell.height,
                meta.cell.width,
                meta.cell.height,
                0,
                0,
                canvas.width,
                canvas.height,
              );
              const caption = document.createElement('figcaption');
              caption.textContent = frame.id;
              figure.append(canvas, caption);
              grid.append(figure);
            }
            block.append(grid);
          }
          if (meta.cell && Array.isArray(meta.families)) {
            const title = document.createElement('h3');
            title.textContent = 'Repetición 3×3 del centro y máscaras 0-15';
            block.append(title);
            const grid = document.createElement('div');
            grid.className = 'frames';
            for (const family of meta.families) {
              const figure = document.createElement('figure');
              const canvas = document.createElement('canvas');
              const scale = 2;
              canvas.width = meta.cell.width * 5 * scale;
              canvas.height = meta.cell.height * scale;
              const context = canvas.getContext('2d');
              context.imageSmoothingEnabled = false;
              const center = family.centerColumns?.[0] ?? 0;
              for (let index = 0; index < 4; index += 1) {
                context.drawImage(
                  sourceImage,
                  center * meta.cell.width,
                  family.row * meta.cell.height,
                  meta.cell.width,
                  meta.cell.height,
                  index * meta.cell.width * scale,
                  0,
                  meta.cell.width * scale,
                  meta.cell.height * scale,
                );
              }
              for (let mask = 0; mask < 16; mask += 1) {
                const column = family.maskColumns?.[String(mask)];
                if (column === undefined) continue;
                context.drawImage(
                  sourceImage,
                  column * meta.cell.width,
                  family.row * meta.cell.height,
                  meta.cell.width,
                  meta.cell.height,
                  (4 + (mask % 4)) * meta.cell.width * scale,
                  Math.floor(mask / 4) * meta.cell.height * scale,
                  meta.cell.width * scale,
                  meta.cell.height * scale,
                );
              }
              const caption = document.createElement('figcaption');
              caption.textContent = `${family.label ?? family.id} · 4 centros + máscaras 0-15`;
              figure.append(canvas, caption);
              grid.append(figure);
            }
            block.append(grid);
          }
        }
      });
      const output = join(outDir, `review-${sheet.slug}.png`);
      await page.screenshot({ path: output, fullPage: true });
      console.log(`REVIEW SHEET — ${sheet.slug}: ${assets.length} recursos → ${output}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
