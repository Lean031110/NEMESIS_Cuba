/* global document, window, fetch, Image, setInterval, clearInterval, performance */

const state = {
  assets: [],
  query: '',
  category: '',
  status: '',
  integration: '',
  pendingOnly: false,
  issuesOnly: false,
  brokenFiles: new Set(),
};

const getElement = (id) => document.getElementById(id);

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}

function hasMetadata(asset) {
  return typeof asset.metadataPath === 'string' && asset.metadataPath !== '';
}

function technicalIssues(asset) {
  const issues = [];
  if (!asset.sha256 || asset.sha256.length !== 64) issues.push('Hash SHA-256 ausente o inválido');
  if (
    asset.path.endsWith('.png') &&
    !asset.metadataPath &&
    !['ui', 'effects'].includes(asset.category)
  ) {
    issues.push('PNG sin metadatos de atlas');
  }
  const runtime =
    asset.integrationStatus === 'integrated' || asset.integrationStatus === 'partially-integrated';
  if (runtime && (!asset.sceneUsage || asset.sceneUsage.length === 0)) {
    issues.push('Integrado sin escena declarada');
  }
  if (runtime && (!asset.consumerChecks || asset.consumerChecks.length === 0)) {
    issues.push('Integración sin pruebas de consumidor');
  }
  if (asset.integrationStatus === 'partially-integrated' && !asset.integrationNotes) {
    issues.push('Integración parcial sin notas de alcance');
  }
  if (asset.integrationStatus === 'prepared' && !asset.integrationNotes) {
    issues.push('Preparado sin explicación de qué falta');
  }
  if (asset.distributionReady === true && asset.status !== 'approved') {
    issues.push('distributionReady=true sin aprobación del titular');
  }
  if (asset.integrationStatus !== 'integrated' && asset.status === 'approved') {
    issues.push('Aprobado sin integración real');
  }
  if (asset.status === 'approved' && asset.licenseStatus !== 'rights-cleared') {
    issues.push('Aprobado sin derechos acreditados');
  }
  if (asset.status === 'approved' && asset.licenseEvidence == null) {
    issues.push('Aprobado sin evidencia de derechos');
  }
  if (asset.embeddedDistribution !== true) {
    issues.push('Sin distribución integrada autorizada');
  }
  if (asset.standaloneRedistribution !== false) {
    issues.push('Redistribución independiente no prohibida');
  }
  if (state.brokenFiles.has(asset.path)) issues.push('No se pudo cargar el archivo');
  return issues;
}

function hasIssue(asset) {
  return technicalIssues(asset).length > 0;
}

function formatBytes(bytes) {
  if (typeof bytes !== 'number') return '—';
  return bytes < 1024 ? bytes + ' B' : (bytes / 1024).toFixed(1) + ' KB';
}

function getFilteredAssets() {
  return state.assets.filter((asset) => {
    const matchesCategory = !state.category || asset.category === state.category;
    const matchesStatus = !state.status || asset.status === state.status;
    const matchesIntegration = !state.integration || asset.integrationStatus === state.integration;
    const matchesPending = !state.pendingOnly || asset.integrationStatus !== 'integrated';
    const matchesIssues = !state.issuesOnly || hasIssue(asset);
    const searchableText = [
      asset.name,
      asset.id,
      asset.description,
      asset.category,
      ...(asset.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
    const matchesQuery = !state.query || searchableText.includes(state.query);
    return (
      matchesCategory &&
      matchesStatus &&
      matchesIntegration &&
      matchesPending &&
      matchesIssues &&
      matchesQuery
    );
  });
}

function renderDiagnostics() {
  const assets = state.assets;
  const categories = new Map();
  for (const asset of assets) {
    categories.set(asset.category, (categories.get(asset.category) ?? 0) + 1);
  }
  const hashes = new Map();
  for (const asset of assets) {
    const list = hashes.get(asset.sha256) ?? [];
    list.push(asset.id);
    hashes.set(asset.sha256, list);
  }
  const duplicates = [...hashes.values()].filter((ids) => ids.length > 1);
  const integrated = assets.filter((asset) => asset.integrationStatus === 'integrated').length;
  const partial = assets.filter(
    (asset) => asset.integrationStatus === 'partially-integrated',
  ).length;
  const prepared = assets.filter((asset) => asset.integrationStatus === 'prepared').length;
  const drafts = assets.filter((asset) => asset.status === 'draft').length;
  const issues = assets.flatMap((asset) =>
    technicalIssues(asset).map((message) => `${asset.id}: ${message}`),
  );
  const diagnostics = getElement('diagnostics');
  diagnostics.replaceChildren();
  const chips = [
    `${assets.length} recursos`,
    `${integrated} integrados`,
    `${partial} parcialmente integrados`,
    `${prepared} preparados`,
    `${drafts} en draft`,
    `${categories.size} categorías`,
    `${duplicates.length} hashes duplicados`,
    `${issues.length} avisos técnicos`,
  ];
  for (const chip of chips) diagnostics.append(createElement('span', 'tag', chip));
  const list = getElement('issueList');
  list.replaceChildren();
  for (const message of issues) list.append(createElement('li', '', message));
  if (issues.length === 0) {
    list.append(createElement('li', 'ok', 'Sin problemas técnicos detectados en el manifiesto.'));
  }
}

async function startAnimationPlayer(container, asset) {
  container.replaceChildren();
  let metadata;
  try {
    const response = await fetch('../../' + asset.metadataPath, { cache: 'no-store' });
    if (!response.ok) throw new Error('metadata ' + response.status);
    metadata = await response.json();
  } catch (error) {
    container.append(createElement('p', 'muted', 'Sin metadatos de animación: ' + error));
    return;
  }
  const animations = metadata.animations ?? [];
  if (animations.length === 0) {
    container.append(createElement('p', 'muted', 'Este atlas no declara animaciones.'));
    return;
  }
  container.append(createElement('h3', '', 'Reproducción de animación'));
  const controls = createElement('div', 'player-controls');
  const select = createElement('select');
  select.setAttribute('aria-label', 'Animación');
  for (const animation of animations) {
    const option = createElement(
      'option',
      '',
      `${animation.name} · ${animation.fps} fps · ${animation.loop ? 'loop' : 'una vez'}`,
    );
    option.value = animation.name;
    select.append(option);
  }
  const toggle = createElement('button', '', 'Pausar');
  toggle.type = 'button';
  controls.append(select, toggle);
  const canvas = createElement('canvas');
  const scale = 3;
  canvas.width = metadata.cell.width * scale;
  canvas.height = metadata.cell.height * scale;
  canvas.className = 'animation-canvas';
  container.append(controls, canvas);

  const image = new Image();
  image.src = '../../' + asset.path;
  await image.decode().catch(() => undefined);
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;
  let animation = animations[0];
  let playing = true;
  let started = performance.now();
  let timer = 0;

  function drawFrame() {
    const elapsed = performance.now() - started;
    const rawIndex = Math.floor((elapsed / 1000) * animation.fps);
    const frameIndex = animation.loop
      ? rawIndex % animation.frames.length
      : Math.min(animation.frames.length - 1, rawIndex);
    const local = animation.frames[frameIndex];
    let column;
    let row = 0;
    if (metadata.frameLayout) {
      column = local;
      row = 0;
    } else {
      column = local % metadata.grid.columns;
      row = Math.floor(local / metadata.grid.columns);
    }
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(
      image,
      column * metadata.cell.width,
      row * metadata.cell.height,
      metadata.cell.width,
      metadata.cell.height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    if (playing && !animation.loop && rawIndex >= animation.frames.length - 1) {
      stop();
      playing = false;
      toggle.textContent = 'Reproducir';
    }
  }

  function stop() {
    if (timer !== 0) {
      clearInterval(timer);
      timer = 0;
    }
  }

  function play() {
    stop();
    playing = true;
    toggle.textContent = 'Pausar';
    drawFrame();
    timer = setInterval(drawFrame, 1000 / 30);
  }

  select.addEventListener('change', () => {
    animation = animations.find((entry) => entry.name === select.value) ?? animations[0];
    started = performance.now();
    play();
  });
  toggle.addEventListener('click', () => {
    if (playing) {
      stop();
      playing = false;
      toggle.textContent = 'Reproducir';
    } else {
      started = performance.now();
      play();
    }
  });
  play();
}

function maskBitsLabel(mask) {
  const bits = [];
  if (mask & 1) bits.push('N');
  if (mask & 2) bits.push('E');
  if (mask & 4) bits.push('S');
  if (mask & 8) bits.push('W');
  return bits.length > 0 ? bits.join(' / ') : 'ninguno (isla recortada en los 4 lados)';
}

function drawTilesetPreview(container, image, metadata) {
  container.replaceChildren();
  const families = metadata.families ?? [];
  if (families.length === 0) return;
  container.append(createElement('h3', '', 'Repetición 3×3 y máscaras de transición 0-15'));
  const controls = createElement('div', 'player-controls');
  const familySelect = createElement('select');
  familySelect.setAttribute('aria-label', 'Material');
  for (const family of families) {
    const option = createElement('option', '', family.label ?? family.id);
    option.value = family.id;
    familySelect.append(option);
  }
  const modeSelect = createElement('select');
  modeSelect.setAttribute('aria-label', 'Vista del material');
  for (const [value, label] of [
    ['center', 'Centro (repetición 3×3)'],
    ['mask', 'Máscara de transición'],
  ]) {
    const option = createElement('option', '', label);
    option.value = value;
    modeSelect.append(option);
  }
  const maskSelect = createElement('select');
  maskSelect.setAttribute('aria-label', 'Máscara 0-15');
  for (let mask = 0; mask < 16; mask += 1) {
    const option = createElement('option', '', `Máscara ${mask} · ${maskBitsLabel(mask)}`);
    option.value = String(mask);
    maskSelect.append(option);
  }
  maskSelect.hidden = true;
  controls.append(familySelect, modeSelect, maskSelect);
  const legend = createElement('p', 'mask-legend', '');
  const canvas = createElement('canvas');
  const scale = 4;
  const tile = metadata.cell.width;
  canvas.width = tile * 3 * scale;
  canvas.height = tile * 3 * scale;
  canvas.className = 'animation-canvas checker';
  container.append(controls, legend, canvas);

  function repaint() {
    const family = families.find((entry) => entry.id === familySelect.value) ?? families[0];
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const mode = modeSelect.value;
    maskSelect.hidden = mode !== 'mask';
    if (mode === 'center') {
      for (let variant = 0; variant < family.centerColumns.length; variant += 1) {
        context.drawImage(
          image,
          family.centerColumns[variant] * metadata.cell.width,
          family.row * metadata.cell.height,
          metadata.cell.width,
          metadata.cell.height,
          (variant % 3) * tile * scale,
          Math.floor(variant / 3) * tile * scale,
          tile * scale,
          tile * scale,
        );
      }
      legend.textContent = `Variantes de centro: ${family.centerColumns.length} (columnas ${family.centerColumns.join(', ')}).`;
      canvas.dataset.preview = 'center:' + family.id;
    } else {
      const mask = Number(maskSelect.value);
      const column = family.maskColumns?.[String(mask)];
      if (column !== undefined) {
        context.drawImage(
          image,
          column * metadata.cell.width,
          family.row * metadata.cell.height,
          metadata.cell.width,
          metadata.cell.height,
          0,
          0,
          tile * scale,
          tile * scale,
        );
      }
      legend.textContent = `Máscara ${mask}: conserva ${maskBitsLabel(mask)} (columna ${column ?? '—'}). El resto se recorta para revelar la capa inferior.`;
      canvas.dataset.preview = 'mask:' + family.id + ':' + mask;
    }
  }
  for (const control of [familySelect, modeSelect, maskSelect]) {
    control.addEventListener('change', repaint);
  }
  repaint();
}

function drawFrameExplorer(container, image, metadata) {
  container.replaceChildren();
  const frames = Array.isArray(metadata.frames) ? metadata.frames : [];
  if (frames.length === 0) return;
  const grid = metadata.grid ?? { columns: 1, rows: 1 };
  const cell = metadata.cell;
  container.append(
    createElement('h3', '', `Frames individuales (${frames.length}) · 1× / 2× / 3×`),
  );
  const list = createElement('div', 'frames-grid');
  const scales = [1, 2, 3];
  for (const frame of frames) {
    const figure = createElement('figure', 'frame');
    const caption = createElement(
      'figcaption',
      '',
      `${frame.id}${frame.label ? ' · ' + frame.label : ''}`,
    );
    const rowScales = createElement('div', 'frame-scales');
    const hasExplicitFrame = Number.isInteger(frame.frame);
    const column = hasExplicitFrame
      ? frame.frame % grid.columns
      : Number.isInteger(frame.column)
        ? frame.column
        : (frame.centerColumns?.[0] ?? 0);
    const row = hasExplicitFrame
      ? Math.floor(frame.frame / grid.columns)
      : Number.isInteger(frame.row)
        ? frame.row
        : 0;
    for (const scale of scales) {
      const wrapper = createElement('div', 'frame-scale');
      const canvas = createElement('canvas');
      canvas.width = cell.width * scale;
      canvas.height = cell.height * scale;
      canvas.className = 'checker';
      canvas.dataset.frame = frame.id;
      canvas.dataset.scale = String(scale);
      const context = canvas.getContext('2d');
      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        image,
        column * cell.width,
        row * cell.height,
        cell.width,
        cell.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      wrapper.append(canvas, createElement('span', '', scale + '×'));
      rowScales.append(wrapper);
    }
    figure.append(caption, rowScales);
    list.append(figure);
  }
  container.append(list);
}

function drawVersionComparison(container, asset, onOpen) {
  container.replaceChildren();
  const versions = state.assets.filter(
    (entry) => entry.category === asset.category && entry.id !== asset.id,
  );
  container.append(
    createElement('h3', '', `Comparación de versiones y familia (${asset.category})`),
  );
  if (versions.length === 0) {
    container.append(
      createElement('p', 'muted', 'No hay otra versión o recurso en esta categoría.'),
    );
    return;
  }
  const list = createElement('ul', 'compare-list');
  for (const entry of versions) {
    const item = createElement('li');
    const label = createElement(
      'span',
      '',
      `${entry.name} · ${entry.version ?? 'sin versión'} · ${entry.integrationStatus} · ${entry.width}×${entry.height} · sha ${String(entry.sha256 ?? '').slice(0, 12)}`,
    );
    const button = createElement('button', '', 'Ver esta ficha');
    button.type = 'button';
    button.addEventListener('click', () => onOpen(entry));
    item.append(label, button);
    list.append(item);
  }
  container.append(list);
}

async function showDetails(asset) {
  const content = getElement('detailContent');
  content.replaceChildren();
  content.append(createElement('h2', '', asset.name));
  content.append(createElement('p', '', asset.description));

  const layout = createElement('div', 'detail');
  const figure = createElement('figure');
  const image = createElement('img');
  image.src = '../../' + asset.path;
  image.alt = asset.name;
  image.loading = 'eager';
  image.addEventListener('error', () => {
    state.brokenFiles.add(asset.path);
    renderDiagnostics();
    renderGallery();
  });
  figure.append(image);
  layout.append(figure);

  const definitionList = createElement('dl');
  const details = [
    ['ID', asset.id],
    ['Versión', asset.version ?? '—'],
    ['Categoría', asset.category],
    ['Dimensiones', asset.width + ' x ' + asset.height + ' px'],
    [
      'Cuadrícula',
      asset.grid
        ? asset.grid.columns +
          ' x ' +
          asset.grid.rows +
          '; celda ' +
          asset.grid.cellWidth +
          ' x ' +
          asset.grid.cellHeight
        : '—',
    ],
    ['Frames', asset.frames ?? '—'],
    ['Estado', asset.status],
    ['Validación', asset.validationStatus ?? '—'],
    ['Integración', asset.integrationStatus],
    ['Escena', (asset.sceneUsage ?? []).join(', ') || '—'],
    ['Pruebas de consumidor', (asset.consumerChecks ?? []).join(', ') || '—'],
    ['Pendiente / alcance', asset.integrationNotes ?? '—'],
    ['Licencia', asset.licenseId ?? '—'],
    ['Derechos', asset.licenseStatus],
    [
      'Distribución integrada',
      asset.embeddedDistribution === true ? 'permitida en el juego oficial' : 'revisar',
    ],
    [
      'Redistribución independiente',
      asset.standaloneRedistribution === false ? 'prohibida' : 'revisar',
    ],
    [
      'Revisión',
      asset.reviewedBy ? `${asset.reviewedBy} · ${asset.reviewedAt ?? 'sin fecha'}` : '—',
    ],
    ['Evidencia de derechos', asset.licenseEvidence ?? '—'],
    ['distributionReady', asset.distributionReady === true ? 'sí' : 'no'],
    ['Proveedor', asset.provider ?? '—'],
    ['Procedencia', asset.provenance ?? '—'],
    ['Etiquetas', (asset.tags ?? []).join(', ') || '—'],
    ['Tamaño', formatBytes(asset.bytes)],
    ['SHA-256', asset.sha256],
    ['Metadatos', asset.metadataPath ?? '—'],
    ['Brief', asset.prompt],
  ];
  for (const [label, value] of details) {
    definitionList.append(createElement('dt', '', label));
    definitionList.append(createElement('dd', '', value));
  }
  layout.append(definitionList);
  content.append(layout);

  if (hasMetadata(asset)) {
    const previews = createElement('div', 'previews');
    content.append(previews);
    let metadata;
    try {
      const response = await fetch('../../' + asset.metadataPath, { cache: 'no-store' });
      metadata = await response.json();
    } catch {
      metadata = null;
    }
    if (metadata !== null) {
      if (Array.isArray(metadata.families)) {
        const tilesetBox = createElement('section');
        previews.append(tilesetBox);
        drawTilesetPreview(tilesetBox, image, metadata);
      }
      if (Array.isArray(metadata.animations)) {
        const animationBox = createElement('section');
        previews.append(animationBox);
        void startAnimationPlayer(animationBox, asset);
      }
      if (Array.isArray(metadata.frames)) {
        const framesBox = createElement('section');
        previews.append(framesBox);
        drawFrameExplorer(framesBox, image, metadata);
      }
    }
  }
  const comparisonBox = createElement('section');
  comparisonBox.className = 'previews';
  drawVersionComparison(comparisonBox, asset, (entry) => {
    getElement('detail').close();
    void showDetails(entry);
  });
  content.append(comparisonBox);
  getElement('detail').showModal();
}

function createAssetCard(asset) {
  const card = createElement('article', 'card');
  const preview = createElement('div', 'preview');
  const image = createElement('img');
  image.loading = 'eager';
  image.src = '../../' + asset.path;
  image.alt = asset.name;
  image.addEventListener('error', () => {
    state.brokenFiles.add(asset.path);
    renderDiagnostics();
    renderGallery();
  });
  preview.append(image);
  card.append(preview);

  const body = createElement('div', 'body');
  const tags = createElement('div', 'tags');
  tags.append(createElement('span', 'tag', asset.category));
  tags.append(createElement('span', 'tag review', asset.status));
  tags.append(
    createElement(
      'span',
      'tag ' +
        (asset.integrationStatus === 'integrated'
          ? 'ok'
          : asset.integrationStatus === 'partially-integrated'
            ? 'partial'
            : ''),
      asset.integrationStatus,
    ),
  );
  tags.append(createElement('span', 'tag review', asset.licenseStatus));
  body.append(tags);
  body.append(createElement('h2', '', asset.name));
  body.append(createElement('p', '', asset.description));

  const metadata = createElement('div', 'tags');
  metadata.append(createElement('span', 'tag', asset.width + ' x ' + asset.height + ' px'));
  metadata.append(createElement('span', 'tag', asset.format));
  metadata.append(createElement('span', 'tag', (asset.frames ?? '—') + ' frames'));
  metadata.append(createElement('span', 'tag', formatBytes(asset.bytes)));
  body.append(metadata);

  const issues = technicalIssues(asset);
  if (issues.length > 0) {
    const warning = createElement('p', 'warning', issues.join(' · '));
    body.append(warning);
  }

  const detailsButton = createElement('button', '', 'Ficha técnica');
  detailsButton.type = 'button';
  detailsButton.addEventListener('click', () => {
    void showDetails(asset);
  });

  const originalButton = createElement('button', '', 'Original');
  originalButton.type = 'button';
  originalButton.addEventListener('click', () => {
    window.open('../../' + asset.path, '_blank', 'noopener');
  });

  body.append(detailsButton, originalButton);
  card.append(body);
  return card;
}

function renderGallery() {
  const assets = getFilteredAssets();
  const grid = getElement('grid');
  grid.replaceChildren();
  for (const asset of assets) grid.append(createAssetCard(asset));
  getElement('summary').textContent = assets.length + ' / ' + state.assets.length + ' recursos';
  getElement('empty').hidden = assets.length > 0;
}

async function main() {
  try {
    const response = await fetch('./manifest.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('manifest.json: ' + response.status);
    const manifest = await response.json();
    state.assets = manifest.assets ?? [];

    const categories = [...new Set(state.assets.map((asset) => asset.category))].sort();
    for (const category of categories) {
      const option = createElement('option', '', category);
      option.value = category;
      getElement('category').append(option);
    }

    getElement('search').addEventListener('input', (event) => {
      state.query = event.target.value.trim().toLowerCase();
      renderGallery();
    });
    getElement('category').addEventListener('change', (event) => {
      state.category = event.target.value;
      renderGallery();
    });
    getElement('status').addEventListener('change', (event) => {
      state.status = event.target.value;
      renderGallery();
    });
    getElement('integration').addEventListener('change', (event) => {
      state.integration = event.target.value;
      renderGallery();
    });
    getElement('pending').addEventListener('change', (event) => {
      state.pendingOnly = event.target.checked;
      renderGallery();
    });
    getElement('issues').addEventListener('change', (event) => {
      state.issuesOnly = event.target.checked;
      renderGallery();
    });
    getElement('close').addEventListener('click', () => {
      getElement('detail').close();
    });

    renderDiagnostics();
    renderGallery();
  } catch (error) {
    getElement('summary').textContent = 'Error al cargar el inventario';
    getElement('empty').hidden = false;
    getElement('empty').textContent = String(error);
  }
}

void main();
