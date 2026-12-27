# Validación de recursos

## 1. Comandos

```bash
npm run assets:check        # manifiestos, licencias, deriva y animaciones
npm run test:assets         # pruebas del pipeline
npx vitest run src/game/assets   # desde apps/web
```

El paso de CI «Recursos gráficos sin deriva» ejecuta los dos primeros. No se
puede fusionar una entrega que los rompa.

## 2. Análisis de imagen (`analyze.mjs`)

| Código | Severidad | Significado |
| --- | --- | --- |
| `INVALID_PNG_DATA` | error | Firma/CRC inválidos o truncado |
| `INTERLACED_PNG` | error | PNG entrelazado: no soportado por el pipeline |
| `NON_RGBA_SOURCE` | aviso | Sin canal alfa (se normaliza) |
| `EMPTY_IMAGE` | error | Totalmente transparente u opaca uniforme |
| `UNIFORM_IMAGE` | aviso | Un solo color con alfa variable |
| `DEGENERATE_CONTENT` | aviso | Contenido casi nulo |
| `MISSING_TRANSPARENCY` | error | El tipo exige alfa y no lo tiene |
| `OPAQUE_BACKGROUND` | error | Fondo opaco que debería ser transparente |
| `EXCESS_MARGIN` | aviso | Margen transparente excesivo (recortable) |
| `SPRITE_TOUCHES_EDGE` | aviso | Contenido pegado al borde (exento en `terrain`) |
| `NOT_TILE_ALIGNED` | aviso | Dimensiones no múltiplas de 16 |
| `SEMI_TRANSPARENT_PIXELS` | aviso | Alfa intermedio (pixel art duro) |
| `OVERSIZED_IMAGE` | aviso | Fuera del tamaño de trabajo |
| `EXCESSIVE_PALETTE` | aviso | Más colores de los previstos |
| `OFF_PALETTE` | aviso | Desviación de la paleta provisional |

`EMPTY_IMAGE` solo se emite cuando la imagen es **opaca y uniforme** o
totalmente transparente: un tile de terreno uniforme con alfa no es un error.
`SPRITE_TOUCHES_EDGE` no se aplica a `terrain`, donde tocar el borde es
correcto.

## 3. Contrato (`contract.mjs`)

Valida formato, id con espacio de nombres `nem.`, categoría, origen, estado,
licencia, autor, dimensiones declaradas, ancla dentro del lienzo, huella,
variantes y referencias de animación. Si falta un dato técnico, el campo puede
ser `null` y el informe lo lista como pendiente; **no se rellena a ojo**.

## 4. Registro y arte (`registry.mjs`)

| Código | Significado |
| --- | --- |
| `UNREGISTERED_ASSET` | El arte referencia un id que no está en el registro canónico |
| `FILE_MISSING` | Ruta declarada inexistente |
| `FILE_HASH_MISMATCH` | SHA-256 distinto del archivo |
| `DUPLICATE_ASSET_ID` | Id repetido |
| `INVALID_ASSET_ID` | No es kebab-case con prefijo válido |
| `ANCHOR_MISSING` / `ANCHOR_PENDING` / `ANCHOR_AMBIGUOUS` | Ancla ausente, pendiente o doble |
| `PLACEHOLDER_APPROVED` | Placeholder de código marcado como aprobado |
| `APPROVED_WITHOUT_LICENSE` | Aprobado con licencia no verificada o sin archivo de licencia |
| `APPROVED_WITHOUT_REDISTRIBUTION` | Aprobado con licencia que no permite redistribución |
| `APPROVED_WITHOUT_FILE` | Aprobado sin archivo de imagen en la cola |
| `APPROVED_BUT_REGISTRY_DRAFT` | Aprobado en la cola pero el registro canónico no está `approved` |
| `REJECTED_BUT_INTEGRATED` | Rechazado que llega al motor |
| `UNKNOWN_ANIMATION_REF` | Animación que no existe |
| `LICENSE_PENDING` | Entrada aprobada cuya licencia sigue pendiente |
| `UNAPPROVED_PROJECTION` | Proyección distinta de `top_down_oblique_3_4` |
| `UNKNOWN_DEPENDENCY` | Dependencia a un recurso inexistente |

La **deriva** de `asset-library.json` la informa `assets:check` comparando el
archivo con el resultado del generador: si falta o difiere, error con la orden
`npm run assets:sync`.

## 5. Duplicados (`ingest.mjs`)

Dos capas: SHA-256 exacto y dHash perceptual con distancia de Hamming. El mismo
contenido con otro nombre se detecta como `DUPLICATE_EXACT`; una variante visual
casi igual se marca `DUPLICATE_SIMILAR` con su distancia, para que una persona
decida si es una variante legítima.

## 6. Qué no se automatiza

- Aprobar arte. La cola la mueve una persona.
- Verificar una licencia. El pipeline propone; no certifica.
- Decidir que una desviación de paleta es un error artístico.
- Borrar recursos existentes.
