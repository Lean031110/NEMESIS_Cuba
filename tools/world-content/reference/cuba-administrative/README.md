# Cuba — administrative territorial reference

A read-only reference catalog of the Cuban political-administrative division. **It is not a
map, not a playable catalog and not a scene set.**

- Bundle: `cuba-administrative.json` (`nemesis.world-bundle/2`, `schemaVersion: 2`)
- `catalogRole: "reference"`, `dataProvenance: "official-reference"`
- 184 locations: 1 country, **15 provinces**, **167 municipalities**, **1 special municipality**
- Connects: 15 first-level territories; **168 municipalities counting the special one**
- Content SHA-256: see `../../reports/catalog.sha256`

## Regenerate and check

```sh
node reference/cuba-administrative/build-reference.mjs          # rewrite the JSON
node reference/cuba-administrative/build-reference.mjs --check  # fail on drift
```

`source.mjs` holds the transcribed table; `build-reference.mjs` derives ids, codes, parents,
sources and confidence, and prints the counters. Tests assert 15 / 1 / 168, unique codes and ids,
existing parents, one parent per municipality, accents, absence of geometry, IJV not being a
province, and hash/export determinism.

## Model

| Type | Count | Parent |
|---|---:|---|
| `country` | 1 | — (`cu`) |
| `province` | 15 | `cu` |
| `municipality` | 167 | its province |
| `special-municipality` | 1 | `cu` (Isla de la Juventud, code 4001) |

- Ids are stable slugs derived from the official name with accents folded
  (`Camagüey → cu-camaguey`, `Songo–La Maya → cu-santiago-de-cuba-songo-la-maya`), never derived
  from the administrative code.
- `administrativeCode`: 2 digits for a province (`30`), 4 for a municipality (`3001`). The
  country has no numeric code; it carries `metadata.isoAlpha2: "CU"`.
- Every record stores `metadata`: `sourceId`, `sourceAccessDate`, `confidence`, `playable: false`,
  `geometry: "none"`, and `nameNote` when the PDF text extraction differs from the official
  spelling.
- Nothing is marked playable, `worldId`/`sceneId`/`position`/`bounds` are `null` everywhere, and
  there are no scenes, routes or assets.

## Source

ONEI, *Cuba. División Político-Administrativa* (DPA),
<https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF>, consulted **2026-12-08**, together with Ley
No. 110 de 2010 (Gaceta Oficial 023/2010), which states 15 provinces and 168 municipalities
including the special municipality. Full evidence, limits and the three spelling notes are in
`docs/world-content/CUBAN_GEOGRAPHY_SOURCES.md` §1.2 and §7.

## Known limitations

- One official source for the complete list; not contrasted municipality by municipality against
  the Gaceta Oficial.
- No geometry, boundaries, neighbourhoods, *consejos populares*, population or area.
- A legal change would make this pack outdated: edit `source.mjs`, regenerate, review the
  counters. Do not patch the JSON by hand.
