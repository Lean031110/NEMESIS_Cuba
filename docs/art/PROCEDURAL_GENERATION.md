# Generación procedural

## 1. Principios

1. **Determinismo.** Toda salida depende de una semilla explícita. La misma
   semilla y la misma configuración producen los mismos bytes. `src/rng.mjs`
   implementa hash + PRNG sin estado global.
2. **Sin suavizado.** Solo vecino más cercano. No hay `blur`, `resize` bilineal
   ni filtros que destruyan el pixel art.
3. **Paleta única.** Los colores salen de `src/palette.mjs` (provisional,
   TEST_ONLY). Un generador no define hexadecimales sueltos.
4. **Reemplazable.** Lo generado es un placeholder etiquetado. Cuando Krea
   entregue el arte final, el registro cambia de `code-drawn` a `krea` sin tocar
   la configuración ni las anclas.
5. **Separado de la simulación.** Un generador produce imagen y metadatos
   visuales. No decide colisiones, salarios, rutas ni estados de publicación.

## 2. Módulos

| Módulo | Salida | Pruebas |
| --- | --- | --- |
| `src/rng.mjs` | Semillas, `fbm`, shuffles deterministas | `rng.test.mjs` |
| `src/png.mjs` | Decodificación/escritura PNG, recorte, escala entera, dHash | `png.test.mjs` |
| `src/palette.mjs` | Paleta provisional y comprobación de colores | `analyze.test.mjs` |
| `src/terrain.mjs` | Tiles de 8 materiales, variantes y transiciones | `terrain.test.mjs` |
| `src/vegetation.mjs` | Árboles, palmeras, arbustos, flores, césped, cultivos, ornamentales | `vegetation.test.mjs` |
| `src/building.mjs` | Edificios modulares con reglas de compatibilidad | `building.test.mjs` |
| `src/city.mjs` | Plan de ciudad, autotiles de calle y validación de red | `city.test.mjs` |
| `src/lighting.mjs` | Tabla día/noche y estado de tinte | `lighting.test.mjs` |
| `src/weather.mjs` | Perfiles climáticos y presets de clima | `weather.test.mjs` |

## 3. Semillas

Una semilla es texto o número. Los generadores la combinan con la configuración
(`mixSeed(seed, kind, variant)`) para que dos variantes nunca colisionen. Nunca
se usa `Math.random()` en código de generación: rompería la reproducibilidad de
los informes y de las capturas de QA.

## 4. Muestras

```bash
npm run assets:generate
open artifacts/assets/terrain/grass_0.png
open artifacts/assets/showcase/day.png
open artifacts/assets/showcase/night.png
open artifacts/assets/regions/sample-plan.json
```

| Salida | Contenido |
| --- | --- |
| `terrain/` | 8 materiales × variantes y transiciones con máscara |
| `vegetation/` | 7 tipos × 3 variantes con ancla centro inferior |
| `building/` | Edificios de muestra con piezas y hallazgos |
| `city/` | Planes de ciudad, vista previa y validación de red |
| `showcase/` | Composición mixta día/noche y lista de colocaciones |
| `regions/` | Plan de carga por celdas y presupuesto de memoria |

La carpeta `artifacts/` está ignorada por git: las muestras se regeneran y se
citan desde la última ejecución, igual que las capturas de E2E.

## 5. Límites actuales

- La vegetación procedural no pretende competir con el arte de Krea: sirve para
  composición, pruebas de escala y mapas de trabajo.
- La paleta es provisional; `LIGHT-001` y `VIS-001` siguen pendientes.
- Los generadores no escriben en `assets/library/`: esa ruta la controla el
  importador y la revisión humana.
