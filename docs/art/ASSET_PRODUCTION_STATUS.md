# Estado de producción artística — NÉMESIS CUBA

**Lote:** 1 de la rama `art/visual-foundation-pack-2026-12-04` · **Fecha:** 2026-12-04 · **Total de recursos catalogados:** ver `assets/catalog/ASSET_CATALOG.json` (auditoría automática: 0 incidencias, `docs/art/QA_VISUAL_AUDIT.md`).

## 1. Lotes

| Lote | Contenido | Estado |
|---|---|---|
| 1 — Identidad | Logotipo (10 variantes, 30 exportaciones + favicon.ico), maestros SVG, manual de identidad, material de marca (portada, OG, banner, cuadrada, story, bienvenida, cargas) | terminado; revisión del titular pendiente |
| 2 — Interfaz | 30 iconos de apps (120 exportaciones), 13 HUD, 11 estados, 12 edificios, kit 9-slice completo, teléfono (carcasa/barras/fondo/bloqueo), 3 mockups, hojas de contacto | terminado; revisión del titular pendiente |
| 3 (inicial) — Personajes | Jugador 16×32 (idle+walk × 4 direcciones, atlas Phaser) + 3 bases NPC con palette-swap | starter terminado; personalización por capas, acciones y emotes pendientes |
| 4 (inicial) — Entorno | 7 tiles de suelo + palma prop + tilesheet/atlas + prueba de composición | starter terminado; autotiles, variantes y fachadas modulares pendientes |
| 5 — Edificios/interiores | iconos de edificio listos; módulos arquitectónicos e interiores pendientes | no iniciado |
| 6 — Pantallas/apps | mockups de referencia (teléfono, HUD, Banco); resto de superficies del doc 47 pendientes | parcial |
| 7 — Ambiente/promoción | clima/ciclo horario pendiente; material promocional básico del lote 1 listo | parcial |
| 8 — Auditoría/entrega | catálogo + QA automático + hojas de contacto + esta PR | terminado |

## 2. Recursos listos para integración (resumen por familia)

- **Marca:** logotipos horizontal/compacto/vertical/isotipo, variantes claro/oscuro/monocromas, app icon (192/512 + maskable), favicon.ico; maestros SVG editables.
- **UI:** 66 iconos (apps, HUD, estados, edificios) en 4 tamaños; componentes 9-slice; teléfono; tokens de color.
- **Sprites:** jugador + 3 NPC con atlas JSON (Phaser 4).
- **Tiles:** 7 suelos + palma + atlas.
- **Marketing:** portada 1920×1080 (con y sin logo), OG 1200×630, banner 1920×620, fondo de portal, cuadrada 1080, story 1080×1920, bienvenida 360×800, cargas 360×800 / 1280×720.

## 3. Pendientes (siguientes lotes)

1. Pulir zancada del ciclo de caminar y añadir acciones/emotes del doc 24 §5.
2. Personalización por capas (pelo, ropa, calzado, accesorios) y NPCs específicos (mayores, personal sanitario, transportistas…).
3. Autotiles 47-blob, transiciones y 3–5 variantes por material; fachadas modulares y edificios por provincia (paletas PROPOSAL).
4. Interiores, muebles y decoración intercambiable.
5. Clima y ciclo horario (lluvia por capas, noche por paleta, ventanas iluminadas).
6. Mockups de las superficies restantes del doc 47 y plantillas de las apps futuras.
7. Validación en Android real y navegador (doc 24 §9; queda fuera del alcance del agente de arte).

## 4. Reglas respetadas en este lote

- Rama independiente `art/visual-foundation-pack-2026-12-04` desde `feature/phase-a-foundation` (PR #1 sigue abierta); sin tocar `main`, código de backend, CI, Docker ni configuración.
- Sin recursos de terceros: todo generado por código propio; fuentes no distribuidas; sin sprites de otros juegos.
- Logotipo legado conservado sin modificación en su ruta original.
- Nada se marca `APPROVED` sin revisión humana; los listos están `IMPLEMENTATION_READY` y los mockups `REVIEW_REQUIRED`.
- La gema NEM y las apps futuras están etiquetadas; NEM/CUP-R no se presentan como activos (doc 47 §14).

## 5. Evidencias

- Auditoría automática: `docs/art/QA_VISUAL_AUDIT.md` (dimensiones, alfa, duplicados por hash, atlas).
- Hojas de contacto: `assets/previews/` (logotipo, iconos por familia, componentes, personajes, material de marca).
- Pruebas de composición: teléfono con iconos reales, HUD sobre escena, tiles + personaje + almendrón, clima implícito en escenas.
- Catálogo completo: `assets/catalog/ASSET_CATALOG.json`.
