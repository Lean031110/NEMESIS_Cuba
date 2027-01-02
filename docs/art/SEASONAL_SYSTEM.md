# Estaciones

`tools/assets/src/weather.mjs`

## 1. Dos calendarios, no uno

Cuba no tiene cuatro estaciones térmicas. El sistema separa:

| Concepto | Valores | Uso |
| --- | --- | --- |
| Estación climática | `dry`, `wet` | Lluvia, humedad, polvo, sequía |
| Etiqueta de calendario | `winter`, `spring`, `summer`, `autumn` | Textos, rotaciones, UI |

- Estación húmeda: mayo–octubre (`wetMonths: [5,6,7,8,9,10]`).
- Estación seca: noviembre–abril (`dryMonths: [11,12,1,2,3,4]`).

Los rangos se publican en `environment.json` y el cliente los lee; no hay una
segunda copia en TypeScript.

## 2. Efecto sobre el arte

La estación no cambia el terreno base. Cambia, vía presets de clima:

- Densidad de charcos (`puddleChance`), polvo (`dust`) y niebla (`fogAlpha`).
- Tinte ambiental y balance de viento.

`vegetation.mjs` todavía no acepta una paleta estacional: dibuja con la paleta
provisional. Añadir esa variante es trabajo pendiente y debe hacerse como
paleta sobre el mismo dibujo, nunca como tileset nuevo (doc 24 §11).

## 3. Estado

`dataProvenance: illustrative` en los 16 perfiles. Las estaciones climáticas
están implementadas como dato y prueba; el pulido artístico depende de
`WEATHER-001`.

## 4. Pruebas

- `seasonAt` distingue estación climática y etiqueta de calendario.
- Los meses húmedos y secos son complementarios y cubren 12 meses.
- `climateSeasonForMonth` coincide con `seasonAt` en los 12 meses.
