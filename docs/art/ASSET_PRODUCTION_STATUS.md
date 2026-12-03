# Estado de producción artística — NÉMESIS CUBA

**Lote:** 2 de la rama `art/visual-foundation-pack-2026-12-04` · **Fecha:** 2026-12-04 · **Total de recursos catalogados:** 483 (`assets/catalog/ASSET_CATALOG.json`; auditoría automática: 0 incidencias, `docs/art/QA_VISUAL_AUDIT.md`).

## 1. Lotes

| Lote | Contenido | Estado |
|---|---|---|
| 1 — Identidad | Logotipo (variantes + exportaciones + favicon.ico), maestros SVG, manual de identidad, material de marca completo | terminado; revisión del titular pendiente |
| 2 — Interfaz | 30 iconos de apps, 13 HUD, 11 estados, 12 edificios, kit 9-slice completo, teléfono, 3 mockups | terminado; revisión del titular pendiente |
| 3 — Personajes | Jugador 16×32 (idle+walk 4 dir), acciones (7 poses + carga en movimiento), 8 emotes, **capas completas: 4 pelos + 4 camisas + 2 pantalones + 2 calzados + gorra + mochila**, 5 NPCs | completo; sólo queda pulido fino de zancada |
| 4 — Entorno | 10 tiles + variantes, palma, mobiliario urbano, 5 vehículos con hoja+atlas, **autotiles 16-blob de 3 transiciones (césped→patio, césped→adoquín, agua→césped con espuma) con JSON de mapeo máscara→pieza** | completo |
| 5 — Arquitectura | Kit de fachadas: **6 colores (4 + ocre + verde colonial) × pared/ventana-luz/apagada + portal, cornisa, tejado, base, esquina, tejado-esquina a cuatro aguas y balcón**; **interiores: pared, esquina, puerta, ventana + 9 muebles (6 + sofá, mesita, estufa)** | completo (viento/niebla incluidos) |
| 6 — Pantallas/apps | **12 mockups**: teléfono, HUD, Banco, portal (1280×720), creación de personaje, Trabajo, Viajar, estado de error, **mapa, inventario, mensajes y Némesis Social** — cobertura del doc 47 §17.1 completa en proposal | completo |
| 7 — Ambiente | **ciclo horario (5 overlays tileables + guía)**, **lluvia (2 intensidades + salpicadura + charcos + relámpago)**, **glow de ventana**, **niebla tileable (2 densidades)** y **viento (hoja 4 frames)**; pruebas de composición | completo |
| 8 — Auditoría/entrega | catálogo + QA automático + hojas de contacto + PR #2 | terminado |

## 2. Recursos listos para integración (resumen por familia)

- **Marca (40):** logotipos con todas las variantes, maestros SVG, favicon.ico, tokens de paleta.
- **UI (328):** 66 iconos × 4 tamaños + componentes 9-slice + teléfono + mockups + hojas de contacto.
- **Sprites (56):** jugador (base + pelo/camisa/pantalón por capas + acciones + emotes), 5 NPCs, 5 vehículos, 5 atlas Phaser.
- **Tilesets (47):** 10 suelos + palma + 5 mobiliario urbano + 16 fachadas modulares + 6 muebles de interiores.
- **Marketing (11):** portada, OG, banners, story, cargas, bienvenida.
- **Clima (25):** overlays de ciclo horario ×2 resoluciones, lluvia por intensidad con atlas, salpicadura, charcos, relámpago, glow de ventana y guía de integración.

## 3. Pendientes (siguientes lotes)

1. Pulido fino de la zancada lateral y transición idle→walk.
2. Emotes adicionales si el diseño del teléfono los pide; variantes de accesorio (sombrero, bastón) según diseño de juego.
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
