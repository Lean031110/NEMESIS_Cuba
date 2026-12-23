const state = {
  assets: [],
  query: "",
  category: "",
  status: "",
  pendingOnly: false,
};

const byId = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function filteredAssets() {
  return state.assets.filter((asset) => {
    const matchesCategory = !state.category || asset.category === state.category;
    const matchesStatus = !state.status || asset.status === state.status;
    const matchesIntegration = !state.pendingOnly || asset.integrationStatus !== "integrated";
    const searchable = [asset.name, asset.id, asset.description, asset.category]
      .join(" ")
      .toLowerCase();
    const matchesQuery = !state.query || searchable.includes(state.query);

    return matchesCategory && matchesStatus && matchesIntegration && matchesQuery;
  });
}

function renderGallery() {
  const assets = filteredAssets();
  byId("summary").textContent = `${assets.length} / ${state.assets.length} recursos`;
  byId("grid").innerHTML = assets.map((asset) => `
    <article class="card">
      <div class="preview">
        <img
          loading="lazy"
          src="../../${escapeHtml(asset.path)}"
          alt="${escapeHtml(asset.name)}"
        >
      </div>
      <div class="body">
        <div class="tags">
          <span class="tag">${escapeHtml(asset.category)}</span>
          <span class="tag review">${escapeHtml(asset.status)}</span>
        </div>
        <h2>${escapeHtml(asset.name)}</h2>
        <p>${escapeHtml(asset.description)}</p>
        <div class="tags">
          <span class="tag">${asset.width} × ${asset.height} px</span>
          <span class="tag">${escapeHtml(asset.format)}</span>
          <span class="tag">${asset.frames} celdas</span>
        </div>
        <button type="button" data-detail="${escapeHtml(asset.id)}">Ficha técnica</button>
        <button type="button" data-open="${escapeHtml(asset.id)}">Original</button>
      </div>
    </article>
  `).join("");

  byId("empty").hidden = assets.length > 0;

  document.querySelectorAll("[data-detail]").forEach((button) => {
    button.addEventListener("click", () => showDetails(button.dataset.detail));
  });

  document.querySelectorAll("[data-open]").forEach((button) => {
    button.addEventListener("click", () => {
      const asset = state.assets.find((item) => item.id === button.dataset.open);
      if (asset) {
        window.open(`../../${asset.path}`, "_blank", "noopener");
      }
    });
  });
}

function showDetails(id) {
  const asset = state.assets.find((item) => item.id === id);
  if (!asset) return;

  byId("detailContent").innerHTML = `
    <h2>${escapeHtml(asset.name)}</h2>
    <p>${escapeHtml(asset.description)}</p>
    <div class="detail">
      <figure>
        <img src="../../${escapeHtml(asset.path)}" alt="${escapeHtml(asset.name)}">
      </figure>
      <dl>
        <dt>ID</dt><dd>${escapeHtml(asset.id)}</dd>
        <dt>Dimensiones</dt><dd>${asset.width} × ${asset.height} px</dd>
        <dt>Cuadrícula</dt>
        <dd>${asset.grid.columns} × ${asset.grid.rows}; celda ${asset.grid.cellWidth} × ${asset.grid.cellHeight}</dd>
        <dt>Estado</dt><dd>${escapeHtml(asset.status)}</dd>
        <dt>Integración</dt><dd>${escapeHtml(asset.integrationStatus)}</dd>
        <dt>Derechos</dt><dd>${escapeHtml(asset.licenseStatus)}</dd>
        <dt>Procedencia</dt><dd>${escapeHtml(asset.provider)}</dd>
        <dt>SHA-256</dt><dd><code>${escapeHtml(asset.sha256)}</code></dd>
        <dt>Brief</dt><dd>${escapeHtml(asset.prompt)}</dd>
      </dl>
    </div>
  `;

  byId("detail").showModal();
}

async function main() {
  try {
    const response = await fetch("./manifest.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`manifest.json: ${response.status}`);
    }

    const manifest = await response.json();
    state.assets = manifest.assets ?? [];

    [...new Set(state.assets.map((asset) => asset.category))].sort().forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category;
      byId("category").append(option);
    });

    byId("search").addEventListener("input", (event) => {
      state.query = event.target.value.trim().toLowerCase();
      renderGallery();
    });
    byId("category").addEventListener("change", (event) => {
      state.category = event.target.value;
      renderGallery();
    });
    byId("status").addEventListener("change", (event) => {
      state.status = event.target.value;
      renderGallery();
    });
    byId("pending").addEventListener("change", (event) => {
      state.pendingOnly = event.target.checked;
      renderGallery();
    });
    byId("close").addEventListener("click", () => byId("detail").close());

    renderGallery();
  } catch (error) {
    byId("summary").textContent = "Error al cargar el inventario";
    byId("empty").hidden = false;
    byId("empty").textContent = String(error);
  }
}

void main();
