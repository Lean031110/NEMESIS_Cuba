# Clima

`tools/assets/src/weather.mjs` · `apps/web/src/game/assets/environment.ts`

## 1. Tipos

`clear`, `cloudy`, `rain`, `storm`, `windy`, `fog`, `drought`, `snow`
(desactivado: Cuba no tiene nieve estacional).

Efectos por tipo (`WEATHER_EFFECTS`):

```js
{ rainDensity, fogAlpha, windSway, puddleChance, dust, tint: { color, alpha } }
```

Ajustados por el perfil de la región: costa, relieve, lluvia, viento, niebla,
humedad y riesgo de sequía. Un perfil costero ventoso no se comporta como uno de
montaña interior.

## 2. Perfiles regionales

16 perfiles en `environment.json` (15 provincias + Isla de la Juventud):

```json
{
  "id": "cu-la-habana",
  "name": "La Habana",
  "coastalExposure": "high",
  "relief": "plain",
  "rainfall": "medium",
  "wind": "medium",
  "fog": "medium",
  "humidity": "high",
  "droughtRisk": "medium",
  "climateZone": "tropical_wet_dry",
  "dataProvenance": "illustrative",
  "status": "pending_simulation"
}
```

`dataProvenance: illustrative` es deliberado: son parámetros de trabajo, no
datos meteorológicos oficiales. `WEATHER-001` debe sustituirlos por una fuente
citable antes de presentarlos como simulación.

## 3. Qué se pinta hoy

**Nada.** `weatherPresentation()` devuelve `enabled: false` con
`reason: 'PENDING_SIMULATION'` mientras el paquete generado esté pendiente. El
juego no muestra lluvia inventada: la compuerta es de datos, no una constante
escondida. Cuando `status` pase a `approved`, el interruptor cambia sin tocar
código.

Los `presets` se usan en pruebas y en la galería procedural, nunca como estado
del mundo.

## 4. Autoridad

- El clima **lógico** (si llueve, cuánto afecta a cosechas o rutas) pertenece al
  servidor y a doc 26. Este módulo no lo decide.
- El clima **visual** se aplicará como capas (partículas de lluvia, niebla,
  tinte) sobre el mundo, sin generar tilesets nuevos.
- El tiempo del mundo no se detiene durante una transición climática.

## 5. Pruebas

- `snow` no está soportado.
- Todos los tipos activos tienen efectos completos y acotados.
- Perfiles distintos producen efectos distintos (costa vs montaña).
- `weatherPresentation()` está desactivado con estado pendiente.
