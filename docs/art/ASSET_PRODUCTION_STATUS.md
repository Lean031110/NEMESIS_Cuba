# Estado de producción artística — NÉMESIS CUBA

**Lote:** 9 (emblema seleccionado + NPCs §7.2) de la rama `art/visual-foundation-pack-2026-12-04` · **Fecha:** 2026-12-06 · **Total de recursos catalogados:** 840 (única fuente de verdad: `assets/catalog/ASSET_CATALOG.json`; auditoría automática con 0 incidencias en `docs/art/QA_VISUAL_AUDIT.md`; auditoría completa en `docs/art/AUDIT_COMPLETO_2026-12-06.md`).

## 1. Lotes

| Lote | Contenido | Estado |
|---|---|---|
| 1 — Identidad | Logotipo (variantes + exportaciones + favicon.ico), maestros SVG, manual de identidad, material de marca completo | terminado; revisión del titular pendiente |
| 2 — Interfaz | 30 iconos de apps, 13 HUD, 11 estados, 12 edificios, kit 9-slice completo, teléfono, 3 mockups | terminado; revisión del titular pendiente |
| 3 — Personajes | Jugador 16×32 (idle+walk 4 dir), acciones (7 poses + carga en movimiento), 8 emotes, **capas completas: 4 pelos + 4 camisas + 2 pantalones + 2 calzados + gorra + mochila**, 5 NPCs | completo (zancada pulida; **sombrero y bastón** como capas; 14 emotes) |
| 4 — Entorno | 10 tiles + variantes, palma, mobiliario urbano, 5 vehículos con hoja+atlas, **autotiles 16-blob de 3 transiciones (césped→patio, césped→adoquín, agua→césped con espuma) con JSON de mapeo máscara→pieza** | completo |
| 5 — Arquitectura | Kit de fachadas: **6 colores (4 + ocre + verde colonial) × pared/ventana-luz/apagada + portal, cornisa, tejado, base, esquina, tejado-esquina a cuatro aguas y balcón**; **interiores: pared, esquina, puerta, ventana + 9 muebles (6 + sofá, mesita, estufa)** | completo (viento/niebla incluidos) |
| 6 — Pantallas/apps | **12 mockups**: teléfono, HUD, Banco, portal (1280×720), creación de personaje, Trabajo, Viajar, estado de error, **mapa, inventario, mensajes y Némesis Social** — cobertura del doc 47 §17.1 completa en proposal | completo |
| 7 — Ambiente | **ciclo horario (5 overlays tileables + guía)**, **lluvia (2 intensidades + salpicadura + charcos + relámpago)**, **glow de ventana**, **niebla tileable (2 densidades)** y **viento (hoja 4 frames)**; pruebas de composición | completo |
| 8 — Auditoría/entrega | catálogo + QA automático + hojas de contacto + PR #2 | terminado |
| 9 — Emblema + NPCs §7.2 | rasterización del emblema elegido por el titular (2026-12-05): PNG 16-1024, monocromas marfil/petróleo, PWA 192/512 + maskable, favicon dedicado + ICO, hoja de contacto (27 recursos en `brand/emblem*`); **NPCs médico y chofer** con siluetas propias (bata + gafas / gorra con insignia + guayabera), 20 recursos, prueba de diferenciación de 5 personajes | terminado (REVIEW_REQUIRED: revisión humana pendiente) |

## 2. Recursos listos para integración (resumen por familia)

Cifras reconciliadas con `assets/catalog/ASSET_CATALOG.json` (única fuente de verdad; respuesta a la auditoría del agente técnico 2026-12-03 y a la auditoría completa del 2026-12-06):

- **Marca (79):** logotipo legacy + sistema (28 exportaciones + 11 maestros SVG + 1 tokens de paleta + 1 legado), material de marketing (11) y **emblema seleccionado (27: 25 exportaciones + 2 maestros SVG)**.
- **Marketing (11):** portada, OG, banners, story, cargas, bienvenida (`brand/material`).
- **UI (333):** iconos (268: apps/HUD/estados/edificios), componentes 9-slice (41), teléfono (5), mockups (12), maestros, hojas de contacto y verificaciones.
- **Sprites (63):** jugador (base + 6 capas de ropa + 4 accesorios + acciones + carga), 14 emotes, 5 NPCs, 5 vehículos, atlas y pruebas.
- **Tilesets (121):** 10 suelos + variantes, autotiles 16-blob (3 transiciones), fachadas modulares (27 piezas), interiores (paredes + 16 muebles), mobiliario urbano, palma, hojas de contacto.
- **Clima (30):** ciclo horario (5 overlays + guía), lluvia (2 intensidades + salpicadura + charcos + relámpago), niebla (2 densidades), viento, glow de ventana, pruebas.
- **Muestras maestras de la reconstrucción (212):** identidad (3 conceptos), jugador con capas, **5 NPCs (vendedor, estudiante, médico, chofer)**, almendrón/Lada, arquitectura (45 piezas), escenas (calle + interior), teléfono + app, clima.
- **Atlas y metadatos (2):** verificaciones de atlas y guías de integración.
- **Total: 840.**

## 3. Pendientes (siguientes lotes)

1. Emotes adicionales si el diseño del teléfono los pide; variantes de accesorio (sombrero, bastón) según diseño de juego.
3. 3–5 variantes por material en los suelos restantes y más transiciones si el mapa las pide.
4. Sueldos/estancias específicas por tipo de edificio (bodega, cafetería, policlínico) tras las decisiones del agente técnico.
5. Audio y sonidos de ambiente (fuera del alcance del agente de arte).
6. Validación en Android real y navegador (integración por el agente técnico).

## 4. Reglas respetadas en este lote

- Rama independiente sobre `feature/phase-a-foundation` (PR #1 sigue abierta); sin tocar `main` ni código de backend/CI/infraestructura.
- Sin recursos de terceros: todo generado por código propio; sin fuentes distribuidas; sin sprites de otros juegos.
- Logotipo legado conservado intacto.
- Nada marcado `APPROVED`; los mockups y hojas de contacto quedan `REVIEW_REQUIRED`.
- Las apps futuras siguen etiquetadas y NEM/CUP-R no se presentan como activos.

## 5. Evidencias

- Auditoría automática: `docs/art/QA_VISUAL_AUDIT.md` (existencia, dimensiones, alfa, hash MD5, atlas).
- Hojas de contacto: `assets/previews/` (logotipo, iconos, componentes, personajes, fachadas, material).
- Pruebas de composición: teléfono con apps reales, HUD sobre escena, tiles+personaje+almendrón, **capas de personalización compuestas**, **calle con fachadas modulares + guagua + farola**.
- Catálogo completo: `assets/catalog/ASSET_CATALOG.json`.


## Reconstrucción (2026-12-04, orden del propietario)

**La versión anterior NO está aprobada.** La producción en masa queda SUSPENDIDA
hasta que las muestras maestras (`assets/samples/`, hoja maestra en
`hojas-contacto/hoja-maestra-muestras.png`) superen la revisión humana. Ver
`docs/art/RECONSTRUCTION_REPORT.md`. Estado global de la biblioteca vieja:
REVIEW_REQUIRED (base de comparación, no aprobada). Corregido en esta pasada:
autotiles (3 rutas), atlas del jugador (animaciones separadas), catálogo
(600 registros únicos), clima (overlays y relámpago reconstruidos con alfa real).
