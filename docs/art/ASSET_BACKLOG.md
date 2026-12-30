# Backlog de activos gráficos

Prioridad: **P0** bloquea arte final · **P1** necesario para el mundo jugable ·
**P2** mejora.

## 1. Decisiones pendientes (no las resuelve este pipeline)

| Id | Tema | Estado | Qué falta |
| --- | --- | --- | --- |
| `VIS-001` | Reglas visuales por arquetipo de vivienda | `PARTIAL` | Cierre de la ficha por clase social |
| `LIGHT-001` | Dirección de luz y paleta nocturna | `PENDING` | Propietario y tabla aprobada |
| `WEATHER-001` | Clima cubano por provincia | `PENDING` | Fuente citable; hoy `illustrative` |
| `GEO-001` | Correspondencia barrio/provincia con el mundo real | `PENDING` | Documento de geografía jugable |

Mientras sigan abiertas, todo lo generado es **TEST_ONLY**. Los documentos
`docs/art/*` lo repiten a propósito.

## 2. Lotes

| Lote | Estado | Contenido |
| --- | --- | --- |
| 0 | Hecho | Auditoría del motor, inventario y contrato de entrega |
| 1 | Hecho | Importador, análisis PNG, normalización, miniaturas, duplicados |
| 2 | Hecho | Manifiestos, registro, esquemas, biblioteca derivada y CI |
| 3 | Hecho (placeholder) | Terreno: 8 materiales, 16 máscaras, transiciones |
| 4 | Hecho (placeholder) | Vegetación: 7 tipos con variantes deterministas |
| 5 | Hecho (placeholder) | Edificios modulares con reglas de compatibilidad |
| 6 | Hecho (placeholder) | Plan de ciudad, autotiles y validación de red |
| 7 | Hecho | Manifiestos de animación, validadores y mapeo a Phaser |
| 8 | Hecho | Tabla día/noche y tinte por capas conectado a la escena |
| 9 | Hecho (gated) | Estaciones y presets de clima; presentación desactivada |
| 10 | Parcial | Datos de arte, reloj y visibilidad por celdas en Phaser; falta carga de atlas |
| 11 | Parcial | Planificador de regiones y presupuesto con pruebas; visibilidad conectada; falta medir con arte real |

## 3. Próximos pasos concretos

1. **P0** Cerrar `LIGHT-001` y sustituir la tabla provisional por la aprobada.
2. **P0** Primera entrega real de Krea: 8 fichas (fachada, ventana, puerta,
   tejado, palmera, farola, banco, personaje) para calibrar contrato y anclas.
3. **P1** Cargador de atlas en `preload()` con una categoría real y pruebas de
   memoria.
4. **P1** Conectar la carga y descarga de texturas de `planRegions` cuando
   exista el primer atlas y medir el coste real de `textures.remove`. La
   visibilidad por celdas ya está conectada (`regionVisibility.ts`).
5. **P1** Sustituir `prefabs.ts` por sprites cuando existan atlas aprobados,
   manteniendo `footDepth` y las huellas de `@nemesis/domain`.
6. **P2** Variantes estacionales de paleta en vegetación.
7. **P2** LOD por tamaño de edificio y agrupación de farolas por zona.
8. **P2** Hoja de contacto navegable en HTML para revisión remota.

## 4. Estado de la biblioteca

- **0 recursos aprobados.** El catálogo tiene 41 entradas en `draft`: 29
  placeholders de código (`source: code-drawn`, `kind: code-drawn-placeholder`,
  sin archivo ni hash) y 12 atlas generados por `tools/asset-production`
  (`sprite-sheet`, con archivo y SHA-256).
- De los 29 placeholders, 23 figuran `integrated` porque los prefabs de
  `Graphics` ya los dibujan; 6 conjuntos procedurales están en
  `waiting_for_krea_art`. Los 12 atlas figuran `pending_review` en la biblioteca
  de arte: tener archivo no equivale a aprobación.
- `assets/incoming/krea/` solo contiene el contrato y un ejemplo: no hay arte de
  Krea. La biblioteca final **no está lista** y no se puede declarar aprobada.
- `assets/generated/` contiene los atlas producidos por código y su metadata;
  `docs/art/evidence/` contiene capturas de QA, no recursos del juego.

## 5. Deuda conocida

- `tools/assets` no es workspace npm: se invoca con `node` directo y no tiene
  `package-lock` propio. No se añadieron dependencias externas.
- La paleta es provisional y está marcada `TEST_ONLY` en el código.
- El tinte nocturno cubre etiquetas de interacción; si molesta en revisión, se
  moverá la capa por debajo de `interaction-points` y se revisará el contraste.
- No hay medición de fps con arte real; el presupuesto actual es teórico.
