# World Content Registry — NÉMESIS CUBA

Paquete **independiente** para describir el mundo de NÉMESIS CUBA antes de
conectarlo al motor de juego: jerarquía territorial, escenas 2D abstractas, red de
rutas, registro de recursos y un validador con CLI.

No está incluido en el monorepo raíz. No importa nada de `packages/*`,
`services/*` ni `apps/*`. No implementa energía, hambre, sueño, reloj,
inventario, movimiento, NPC, misiones, economía ni social: esos sistemas se
consumirán después mediante los contratos de `src/contracts.mjs`.

- Node.js **>= 22** (probado con Node 24.22.1).
- **Cero dependencias externas.** Solo módulos integrados (`node:fs`,
  `node:crypto`, `node:test`, `node:child_process`).
- Los datos son JSON versionado (`schemaVersion: 1`), sin binarios ni imágenes.

## Comandos

Todos se ejecutan desde la raíz del repositorio:

```sh
npm --prefix tools/world-content test

node tools/world-content/src/cli.mjs validate
node tools/world-content/src/cli.mjs validate --json
node tools/world-content/src/cli.mjs validate --report reports/validation-report.md
node tools/world-content/src/cli.mjs validate --strict

node tools/world-content/src/cli.mjs list
node tools/world-content/src/cli.mjs list --type building --json
node tools/world-content/src/cli.mjs list --scene demo-escena-barrio --tag synthetic

node tools/world-content/src/cli.mjs inspect demo-casa-familia
node tools/world-content/src/cli.mjs graph
node tools/world-content/src/cli.mjs graph --path demo-casa-familia demo-plaza
node tools/world-content/src/cli.mjs hash
node tools/world-content/src/cli.mjs export-summary
node tools/world-content/src/cli.mjs export --out /tmp/camaguey-demo.bundle.json

node tools/world-content/src/benchmark.mjs --locations 10000 --scenes 25
node fixtures/generate-fixtures.mjs   # regenera los fixtures de fallo
```

Códigos de salida:

| Código | Significado |
| --- | --- |
| `0` | Correcto. |
| `1` | Errores bloqueantes (o `--strict` con advertencias). |
| `2` | Uso incorrecto o comando desconocido. |
| `3` | El catálogo no se puede cargar o escribir. |

`export` **se niega a escribir** si el catálogo tiene errores bloqueantes, de modo
que un catálogo inválido no puede exportarse como válido (lo cubre
`tests/cli.test.mjs`).

## Estructura

```text
tools/world-content/
├── package.json            # paquete aislado, sin dependencias
├── README.md
├── schemas/
│   └── world-catalog.schema.json   # JSON Schema (draft 2020-12, subconjunto)
├── src/
│   ├── cli.mjs             # CLI
│   ├── pipeline.mjs        # cargar -> validar -> hash (misma ruta que las pruebas)
│   ├── loader.mjs          # catálogo en directorio o bundle de un archivo
│   ├── catalog.mjs         # normalización, hash de contenido, export, resumen
│   ├── canonical.mjs       # JSON canónico + SHA-256
│   ├── json-schema.mjs     # validador de esquema sin dependencias
│   ├── validator.mjs       # reglas semánticas, jerarquía, geometría
│   ├── route-graph.mjs     # grafo de rutas, portales, ciclos, Dijkstra
│   ├── contracts.mjs       # contratos de integración (API de consulta)
│   ├── report.mjs          # informes deterministas
│   ├── generate.mjs        # generador sintético determinista
│   ├── benchmark.mjs       # benchmark real
│   └── index.mjs           # API pública
├── data/camaguey-demo/     # primer mundo de prueba (sintético)
│   ├── catalog.json        # manifiesto + fuentes citadas
│   ├── world.json          # mundo, sistema de coordenadas, fuentes
│   ├── locations.json      # jerarquía territorial y localizaciones
│   ├── scenes.json         # escenas, capas, zonas, portales
│   ├── assets.json         # registro de recursos (sin aprobar)
│   └── routes.json         # grafo de conexiones
├── fixtures/               # 19 catálogos con fallos deliberados + generador
├── tests/                  # 98 pruebas con node:test
└── reports/                # validación, hash y benchmark medidos
```

## Modelo de datos en una vista

- **Localización**: `id`, `type` extensible, `worldId`, `parentId`,
  `relationToParent`, `sceneId`, `name`, `description`, `position`, `bounds`,
  `tags`, `status`, `contentVersion`, `dataProvenance`, `localization`, `assets`,
  `metadata`. Ver `docs/world-content/DATA_MODEL.md`.
- **Escena**: rectángulo en unidades de mundo, capas (`walkable`, `blocked`,
  `building`, `street`, `gateway`, `interaction-point`, `landmark`,
  `decoration`), rejilla `cells` solo como ayuda de render.
- **Conexión**: `from`/`to` (`location` o `scene`), `type`, `distance` abstracta,
  `direction`, `restrictions`, `status`, `allowCycles`, `metadata.portalId` para
  portales emparejados.
- **Recurso**: `id`, `kind`, `status` (`unreviewed`/`pending`/`approved`/
  `rejected`), sin ruta binaria en este paquete.

## Determinismo

- `canonicalize()` serializa con claves ordenadas y sin espacios.
- El **hash de contenido** (`contentHash`) ordena los registros por `id`, así que
  el orden de archivos y de registros no lo altera. `export` produce un bundle
  que, reimportado, devuelve el mismo hash (probado en `tests/export.test.mjs`).
- No hay marcas de tiempo en los datos ni en los informes.
- SHA-256 actual del catálogo demo: `22ea9c047b0538c9ff369aa9073ad4b0d2c49d08a2e1c1b1ac88b13203d1ae43`
  (ver `reports/catalog.sha256`).

## Severidades

| Severidad | Significado | ¿Bloquea? |
| --- | --- | --- |
| `error` | Catálogo inválido. | Sí (salida 1) |
| `warning` | Sospechoso pero exportable. | Solo con `--strict` |
| `pending` | Diferido a propósito (arte sin revisar, ruta planificada). | No |

## Añadir otro mundo

1. Crea `data/<mi-mundo>/catalog.json` con `bundleFormat`, `schemaVersion: 1`,
   `id` kebab-case, `files` y `dataProvenance`.
2. Añade `world.json`, `locations.json`, `scenes.json`, `assets.json`,
   `routes.json` con `schemaVersion: 1` y el `kind` correspondiente.
3. Ejecuta `validate` hasta tener `0` errores.
4. Opcional: `export --out` para generar un bundle de un solo archivo y
   commitearlo como artefacto reproducible.

## Límites conocidos

- El validador de esquema implementa un **subconjunto** de JSON Schema 2020-12.
  Si un esquema usa una palabra clave no soportada, `compileSchema` falla con
  error explícito en lugar de ignorarla.
- La comprobación de zonas transitables es por rectángulos y adyacencia, no un
  análisis de polígonos ni de navegación real (no hay pathfinding geométrico).
- El grafo no modela tiempos, combustible, energía, clima, horarios ni precios:
  son parámetros de otros módulos.
- El benchmark mide una sola máquina y una sola ejecución; no es una comparación
  entre plataformas.
