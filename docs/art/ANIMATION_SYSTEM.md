# Sistema de animaciones

`tools/assets/src/animation.mjs` · formato `nemesis.animation-set/1`

## 1. Manifiesto

```json
{
  "format": "nemesis.animation-set/1",
  "animations": [
    {
      "id": "street-vendor-idle-south",
      "state": "idle",
      "direction": "south",
      "fps": 6,
      "loop": true,
      "anchor": [8, 32],
      "frames": [
        { "file": "idle_south_0.png", "size": [16, 32], "transparent": true },
        { "file": "idle_south_1.png", "size": [16, 32], "transparent": true }
      ]
    }
  ]
}
```

Reglas del contrato:

- `state`: `idle`, `walk`, `run`, `work`, `talk`, `sit`, `sleep`, `carry`,
  `dance`, `gesture`, `fall`, `enter`, `exit`.
- `direction`: `north`, `south`, `east`, `west` o `none` (omni).
- Cada fotograma declara **una** fuente: `file` **o** `atlas` + `frame`.
- `fps` entero entre 1 y 60. `anchor` obligatoria, en píxeles del lienzo.
- `durationMs` opcional por fotograma; se publica en el manifiesto Phaser.

## 2. Validaciones

| Código | Detecta |
| --- | --- |
| `EMPTY_ANIMATION`, `EMPTY_ANIMATION_SET` | Animación sin fotogramas |
| `DUPLICATE_ANIMATION_ID` | Id repetido en el conjunto |
| `FRAME_COUNT_MISMATCH` | Fotogramas declarados ≠ lista |
| `FRAME_SIZE_MISMATCH` | Tamaños distintos dentro de la animación |
| `ANCHOR_JUMP` | Ancla que cambia entre fotogramas |
| `TRANSPARENCY_MISMATCH` | Un fotograma no es transparente y otros sí |
| `AMBIGUOUS_FRAME` | `file` y `atlas` a la vez |
| `UNKNOWN_ATLAS` | Atlas no declarado |
| `UNKNOWN_TRANSITION_SOURCE` / `UNKNOWN_TRANSITION_TARGET` | Transición a un id inexistente |
| `INCOMPATIBLE_FPS`, `INCOMPATIBLE_LOOP`, `INCOMPATIBLE_DIRECTION_SET` | Transiciones que no pueden encadenarse |
| `FPS_TOO_HIGH`, `INVALID_FPS`, `INVALID_FRAME_SIZE` | Valores fuera de rango |

`blockingAnimationFindings` separa errores de avisos; solo los errores impiden
publicar.

## 3. Integración con Phaser

`toPhaserAnimations(set)` devuelve `{ key, frames, frameRate, repeat }`:

- `key` = `state-direction` (o `state` si es omni).
- `frames` usa `{ key: textureKeyForFile(file) }` o `{ key: atlas, frame }`.
- `repeat`: `-1` si `loop`, `0` si no.

El motor solo reproduce. **La animación no decide dónde está nadie**: la
posición autoritativa viene del servidor y el cliente interpola con
`ConfirmedMotion`. Cambiar fotograma no cambia el estado lógico.

## 4. Estado actual

- El piloto usa un atlas generado en runtime
  (`pilot:actor:<camiseta>`, 20×32, 3 fotogramas, 4 direcciones, ancla centro
  inferior). No se publica manifiesto de archivo porque no hay PNGs: hacerlo
  crearía una lista que se desincroniza del dibujo real.
- Los manifiestos llegan con el primer spritesheet de Krea.
- `assets/animations/README.md` describe dónde colocarlos.

## 5. Pruebas

```bash
npm run test:assets
```

Cubren conjuntos válidos, cada error y la conversión a Phaser.
