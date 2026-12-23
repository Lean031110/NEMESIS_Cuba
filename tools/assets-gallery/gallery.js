const state = {
  assets: [],
  query: "",
  category: "",
  status: "",
  pendingOnly: false,
};

const getElement = (id) => document.getElementById(id);

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}

function getFilteredAssets() {
  return state.assets.filter((asset) => {
    const matchesCategory = !state.category || asset.category === state.category;
    const matchesStatus = !state.status || asset.status === state.status;
    const matchesIntegration =
      !state.pendingOnly || asset.integrationStatus !== "integrated";
    const searchableText = [
      asset.name,
      asset.id,
      asset.description,
      asset.category,
    ]
      .join(" ")
      .toLowerCase();
    const matchesQuery = !state.query || searchableText.includes(state.query);

    return (
      matchesCategory &&
      matchesStatus &&
      matchesIntegration &&
      matchesQuery
    );
  });
}

function showDetails(asset) {
  const content = getElement("detailContent");
  content.replaceChildren();

  content.append(createElement("h2", "", asset.name));
  content.append(createElement("p", "", asset.description));

  const layout = createElement("div", "detail");
  const figure = createElement("figure");
  const image = createElement("img");
  image.src = "../../" + asset.path;
  image.alt = asset.name;
  figure.append(image);
  layout.append(figure);

  const definitionList = createElement("dl");
  const details = [
    ["ID", asset.id],
    ["Dimensiones", asset.width + " × " + asset.height + " px"],
    [
      "Cuadrícula",
      asset.grid.columns +
        " × " +
        asset.grid.rows +
        "; celda " +
        asset.grid.cellWidth +
        " × " +
        asset.grid.cellHeight,
    ],
    ["Estado", asset.status],
    ["Integración", asset.integrationStatus],
    ["Derechos", asset.licenseStatus],
    ["Procedencia", asset.provider],
    ["SHA-256", asset.sha256],
    ["Brief", asset.prompt],
  ];

  for (const [label, value] of details) {
    definitionList.append(createElement("dt", "", label));
    definitionList.append(createElement("dd", "", value));
  }

  layout.append(definitionList);
  content.append(layout);
  getElement("detail").showModal();
}

function createAssetCard(asset) {
  const card = createElement("article", "card");
  const preview = createElement("div", "preview");
  const image = createElement("img");
  image.loading = "lazy";
  image.src = "../../" + asset.path;
  image.alt = asset.name;
  preview.append(image);
  card.append(preview);

  const body = createElement("div", "body");
  const tags = createElement("div", "tags");
  tags.append(createElement("span", "tag", asset.category));
  tags.append(createElement("span", "tag review", asset.status));
  body.append(tags);
  body.append(createElement("h2", "", asset.name));
  body.append(createElement("p", "", asset.description));

  const metadata = createElement("div", "tags");
  metadata.append(
    createElement("span", "tag", asset.width + " × " + asset.height + " px"),
  );
  metadata.append(createElement("span", "tag", asset.format));
  metadata.append(createElement("span", "tag", asset.frames + " celdas"));
  body.append(metadata);

  const detailsButton = createElement("button", "", "Ficha técnica");
  detailsButton.type = "button";
  detailsButton.addEventListener("click", () => showDetails(asset));

  const originalButton = createElement("button", "", "Original");
  originalButton.type = "button";
  originalButton.addEventListener("click", () => {
    window.open("../../" + asset.path, "_blank", "noopener");
  });

  body.append(detailsButton, originalButton);
  card.append(body);
  return card;
}

function renderGallery() {
  const assets = getFilteredAssets();
  const grid = getElement("grid");
  grid.replaceChildren();

  for (const asset of assets) {
    grid.append(createAssetCard(asset));
  }

  getElement("summary").textContent =
    assets.length + " / " + state.assets.length + " recursos";
  getElement("empty").hidden = assets.length > 0;
}

async function main() {
  try {
    const response = await fetch("./manifest.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("manifest.json: " + response.status);
    }

    const manifest = await response.json();
    state.assets = manifest.assets ?? [];

    const categories = [
      ...new Set(state.assets.map((asset) => asset.category)),
    ].sort();

    for (const category of categories) {
      const option = createElement("option", "", category);
      option.value = category;
      getElement("category").append(option);
    }

    getElement("search").addEventListener("input", (event) => {
      state.query = event.target.value.trim().toLowerCase();
      renderGallery();
    });

    getElement("category").addEventListener("change", (event) => {
      state.category = event.target.value;
      renderGallery();
    });

    getElement("status").addEventListener("change", (event) => {
      state.status = event.target.value;
      renderGallery();
    });

    getElement("pending").addEventListener("change", (event) => {
      state.pendingOnly = event.target.checked;
      renderGallery();
    });

    getElement("close").addEventListener("click", () => {
      getElement("detail").close();
    });

    renderGallery();
  } catch (error) {
    getElement("summary").textContent = "Error al cargar el inventario";
    getElement("empty").hidden = false;
    getElement("empty").textContent = String(error);
  }
}

void main();
