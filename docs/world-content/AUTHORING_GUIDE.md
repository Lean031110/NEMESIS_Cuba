# Authoring guide — World Content Registry

## 1. Choose the right place

| What you are adding | Where |
|---|---|
| A real province, municipality or special territory | `reference/cuba-administrative/source.mjs`, then regenerate |
| A playable scene, building or route | `data/camaguey-demo/` (or a new catalog directory) |
| A reproducible defect | `fixtures/cases.mjs` (base + one mutation), then regenerate |
| An asset reference | the catalog's `assets.json` — never a binary |

Never put real geography into a playable catalog, and never put scenes, coordinates or
playable flags into the reference pack.

## 2. Adding a territorial unit

### Province

1. Add a `TERRITORIES` entry in `reference/cuba-administrative/source.mjs`:
   `{ code: '31', name: 'La Habana', municipalities: [{ code: '3101', name: '…' }] }`.
2. Keep the official spelling with accents; ids are derived by folding accents.
3. Run `node reference/cuba-administrative/build-reference.mjs`.
4. Run `npm --prefix tools/world-content test` — the 15/1/168 counters, unique codes and parent
   checks must stay green.

### Municipality

Same file, inside the right territory. Important: **Isla de la Juventud is a
`special-municipality`, a direct child of the country, and counts as one of the 168**. It is not
a province and it does not contain municipalities. If a code or a name cannot be proven
current, leave it out and record the limitation in `README.md` of the pack.

### Settlement, district, neighbourhood, locality, parcel, interior

In a playable catalog, add a location with the right `type` and `parentId`:

```json
{
  "id": "demo-reparto-almendros",
  "type": "neighborhood",
  "parentId": "demo-asentamiento-camaguey",
  "relationToParent": "located-in",
  "sceneId": "demo-escena-casa",
  "worldId": "demo-mundo",
  "position": { "x": 320, "y": 160 },
  "bounds": { "x": 288, "y": 128, "width": 64, "height": 64 },
  "name": "Reparto Almendros",
  "status": "draft",
  "dataProvenance": "synthetic",
  "metadata": { "geometry": "synthetic" }
}
```

Rules: connection-depth table is enforced for `contains`; children must overlap their parent;
siblings of the same type must not overlap; `interior` hangs under a `building`, `building` under
a `parcel`.

## 3. Adding a scene

1. Add the scene to `scenes.json` with `id`, `worldId`, `bounds`, `cells`, and layers.
2. Each layer has a unique `id` and a unique `z`.
3. Add a gateway feature for each portal, with a `portalId`.
4. Place every interaction point on a walkable area, and link it to its location.
5. Update `catalog.json` only if you add a new file.
6. Validate: `node tools/world-content/src/cli.mjs validate`.

## 4. Adding a route

```json
{ "id": "demo-ruta-plaza-mercado", "type": "street",
  "from": { "kind": "location", "id": "demo-plaza" },
  "to": { "kind": "location", "id": "demo-mercado" },
  "bidirectional": true, "distance": 40, "status": "open" }
```

- One-way: `bidirectional: false` and `metadata.oppositeDirection` documented. A one-way route is
  never traversable backwards.
- Closed or planned routes stay in the graph for history but do not allow navigation.
- A connection that closes a loop of three or more connections needs `allowCycles: true`, or
  validation reports `CYCLE_NOT_ALLOWED`. A two-way street is not a loop.

## 5. Generating and reviewing a catalog

```sh
node tools/world-content/src/cli.mjs validate              # report, exit 1 on errors
node tools/world-content/src/cli.mjs validate --strict     # warnings also fail
node tools/world-content/src/cli.mjs list --type province
node tools/world-content/src/cli.mjs inspect <id>
node tools/world-content/src/cli.mjs graph --path <from> <to>
node tools/world-content/src/cli.mjs hash
node tools/world-content/src/cli.mjs export-summary
node tools/world-content/src/cli.mjs export --out dist/catalog.bundle.json
```

Review checklist before exporting: 0 errors; every warning explained or fixed; the pending list
contains only asset reviews you did not authorize; the hash matches `reports/catalog.sha256`
once you re-pin it; export/import round-trips to the same hash.

## 6. Fixtures

Fixtures are **one valid baseline plus one minimal mutation per case**. Never duplicate a whole
catalog.

```sh
node fixtures/generate-fixtures.mjs          # regenerate fixtures/cases/*.json + index.json
node fixtures/generate-fixtures.mjs --check  # fail if the files on disk drifted
```

Add a case in `fixtures/cases.mjs` (`CASES`), give it the smallest mutation that triggers the
finding, and assert the exact finding codes in `tests/fixtures.test.mjs`. Current cases:

`valid-minimal`, `valid-portal`, `valid-parcel-interior`, `duplicate-location-id`,
`missing-parent`, `circular-hierarchy`, `invalid-parent-type`,
`special-municipality-as-province`, `special-municipality-contains-municipality`,
`duplicate-administrative-code`, `out-of-bounds-coordinates`, `bounds-outside-scene`,
`negative-dimensions`, `route-missing-target`, `disconnected-graph`, `unpaired-portal`,
`portal-missing-pair`, `cycle-not-allowed`, `two-way-street-is-not-a-cycle`,
`missing-asset`, `rejected-asset`, `malformed-content`, `duplicate-connection-id`,
`route-to-retired`, `closed-route-disconnects`, `closed-route-warning`,
`planned-route-is-pending`, `official-reference-in-playable-catalog`,
`legacy-schema-version`, `reference-catalog-role`.

## 7. Benchmark

```sh
node src/benchmark.mjs --repeats 5            # writes reports/benchmark.{json,md}
node src/benchmark.mjs --only large --json
```

Every phase is measured repeatedly; the report keeps the samples, median, min, max, p50, p90 and
p95, and labels what is cached (`graphFindingsCold` vs `graphFindingsWarm`, schema compiled once,
a distinct node pair per shortest-path sample). Memory shows instant RSS/heap and the process
peak. Never edit those numbers by hand.
