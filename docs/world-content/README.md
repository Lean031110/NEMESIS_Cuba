# World Content Registry — documentation

The registry is the **content source of truth** for the 2D world of NÉMESIS CUBA: the
territorial hierarchy, the scenes, the route graph and the asset registry. It is a data
package with a validator, not a game system.

Read in this order:

1. **[ARCHITECTURE.md](ARCHITECTURE.md)** — how the package is built and how data flows
   from files to a validated, read-only service.
2. **[DATA_MODEL.md](DATA_MODEL.md)** — territorial levels from country to interior, stable
   ids, units and coordinates, publication states, asset review.
3. **[CONTRACTS.md](CONTRACTS.md)** — the public API, immutability guarantees, graph
   semantics and how to evolve the contract without breaking consumers.
4. **[VALIDATION_RULES.md](VALIDATION_RULES.md)** — every finding code, its severity and how
   to fix it.
5. **[AUTHORING_GUIDE.md](AUTHORING_GUIDE.md)** — recipes: new province, municipality,
   settlement, scene, route, asset; how to generate and review a catalog.
6. **[CUBAN_GEOGRAPHY_SOURCES.md](CUBAN_GEOGRAPHY_SOURCES.md)** — sources, dates, what is
   verified and what is not.
7. **[FUTURE_INTEGRATION.md](FUTURE_INTEGRATION.md)** — how Phaser and the backend consume the registry once integration is authorized.
8. **[CLIENT_INTEGRATION.md](CLIENT_INTEGRATION.md)** — how the web client already consumes it: static validated bundle, explorer, availability states and the pilot scene.

The national administrative reference itself is documented in
`tools/world-content/reference/cuba-administrative/README.md`.

## Non-negotiables

- **No playable catalog may contain official geometry.** The playable demo is synthetic and
  every record says so.
- **The reference pack is not a map.** It has names, codes and parents; no coordinates, no
  limits, no neighbourhoods, no scenes, and no location marked playable.
- **No agent approves art.** Assets stay `pending`/`unreviewed` until the owner reviews them.
- **The game modules own their behaviour.** The registry never calculates travel time, fuel,
  energy, prices or economy.
