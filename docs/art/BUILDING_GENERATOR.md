# Constructor modular de edificios

`tools/assets/src/building.mjs`

Construye un edificio combinando módulos de fachada con una perspectiva común
3/4. No dibuja arquitectura «libre»: aplica reglas de compatibilidad y rechaza
lo imposible en lugar de inventar una variante no aprobada.

## 1. Configuración

```json
{
  "building_type": "residential",
  "class": "FAMILY",
  "architecture": "cuban_colonial",
  "floors": 2,
  "roof": "red_tiles",
  "wall_palette": "cool_colonial",
  "balcony": true,
  "columns": true,
  "terrace": false,
  "stairs": false,
  "chimney": true,
  "door": "double",
  "windows": "colonial_shutters",
  "decor": ["plants", "laundry"]
}
```

Valores admitidos:

- `building_type`: `residential`, `commercial`, `institutional`.
- `class`: `ECONOMY`, `STANDARD`, `FAMILY`, `UPPER`, `LUXURY` (VIS-001).
- `architecture`: `cuban_colonial`, `cuban_modern`, `rural_bungalow`.
- `roof`: `red_tiles`, `flat_terrace`, `zinc_sheet`.
- `wall_palette`: `warm_cuban`, `cool_colonial`, `ocres`, `verdigris`.
- `door`: `wood`, `iron_gate`, `double`.
- `windows`: `colonial_shutters`, `modern`, `none`.
- `decor`: `plants`, `laundry`, `sign`, `awning`.

## 2. Reglas de compatibilidad

| Combinación | Resultado |
| --- | --- |
| `balcony` con `floors: 1` | Error `BALCONY_WITHOUT_UPPER_FLOOR` |
| `stairs` con `floors: 1` | Error `STAIRS_WITHOUT_UPPER_FLOOR` |
| `terrace` sin `flat_terrace` | Error `TERRACE_WITHOUT_FLAT_ROOF` |
| `chimney` con `flat_terrace` | Error `CHIMNEY_ON_FLAT_ROOF` |
| `columns` en `rural_bungalow` | Error `COLUMNS_ON_BUNGALOW` |
| `residential/ECONOMY` con 2 plantas | Error `ECONOMY_WITH_TWO_FLOORS` |
| `institutional` con balcón | Error `INSTITUTION_WITH_BALCONY` |
| Colonial de 2 plantas sin columnas | Aviso `COLONIAL_PORTAL_MISSING_COLUMNS` |
| Colonial con techo de zinc | Aviso `COLONIAL_WITH_ZINC_ROOF` |
| `UPPER`/`LUXURY` de una planta | Aviso `UPPER_HOUSE_WITH_ONE_FLOOR` |
| Comercio sin ventanas | Aviso `SHOP_WITHOUT_WINDOWS` |

Un error devuelve `{ ok: false, image: null, anchor: null }`. Nunca se genera
una imagen parcial para «seguir adelante».

## 3. Salida

```js
{
  config, findings, ok: true,
  image,                       // PNG en memoria
  anchor: [x, height],         // centro inferior, calculado
  tiles: { width, height },    // ocupación estimada en celdas de 16 px
  parts: ['facade', 'wall', 'roof', 'window', …],
  seed
}
```

`tiles` es una estimación del lienzo, no una huella autoritativa. La huella
real de colocación sigue en `@nemesis/domain` (`housing-visual.ts`).

## 4. Determinismo

La semilla se deriva de `mixSeed(seed, JSON.stringify(config))`. Cambiar la
paleta cambia el dibujo; cambiar solo mayúsculas de un campo inválido se rechaza
antes de dibujar. La misma configuración produce el mismo PNG.

## 5. Uso

```bash
npm run assets:generate   # cuatro edificios de muestra en artifacts/assets/building
```

Cuando llegue el arte de Krea, el constructor seguirá decidiendo **qué módulos**
componen el edificio y recibirá la fachada aprobada como módulo gráfico. La
configuración y las anclas no cambian.
