# Estado de producción artística — NÉMESIS CUBA

**Lote:** 2 de la rama `art/visual-foundation-pack-2026-12-04` · **Fecha:** 2026-12-04 · **Total de recursos catalogados:** 483 (`assets/catalog/ASSET_CATALOG.json`; auditoría automática: 0 incidencias, `docs/art/QA_VISUAL_AUDIT.md`).

## 1. Lotes

| Lote | Contenido | Estado |
|---|---|---|
| 1 — Identidad | Logotipo (variantes + exportaciones + favicon.ico), maestros SVG, manual de identidad, material de marca completo | terminado; revisión del titular pendiente |
| 2 — Interfaz | 30 iconos de apps, 13 HUD, 11 estados, 12 edificios, kit 9-slice completo, teléfono, 3 mockups | terminado; revisión del titular pendiente |
| 3 — Personajes | Jugador 16×32 (idle+walk 4 dir), **acciones (interactuar/sentado/teléfono/trabajar/dormir/daño/cargar)**, **8 emotes**, **personalización por capas (4 pelos + 4 camisas + 2 pantalones alineados)**, 5 NPCs (3 + médico + chofer) | núcleo completo; pulido fino de zancada pendiente |
| 4 — Entorno | 10 tiles (7 + 3 variantes), palma, **mobiliario urbano (farola, banco, papelera, parada, arbusto)**, **5 vehículos (guagua, almendrón, moto, bici, triciclo) con hoja+atlas** | núcleo completo; autotiles 47-blob y transiciones pendientes |
| 5 (inicial) — Arquitectura | **Kit de fachadas modulares 16×16 (4 colores × pared/ventana-luz/apagada + portal, cornisa, tejado, base)**, **6 muebles de interiores (mesa, silla, cama, estante, refrigeradora, TV)** | arranque terminado; más colores/piezas e interiores completos pendientes |
| 6 — Pantallas/apps | 8 mockups: teléfono, HUD, Banco, **portal (1280×720), creación de personaje, Trabajo, Viajar, estado de error** — cobertura del doc 47 §17.1 completa en proposal | casi completo |
| 7 — Ambiente | **ciclo horario (5 overlays tileables + guía de integración)**, **lluvia (2 intensidades × 3 frames tileable + salpicadura + 2 charcos + relámpago)**, **glow de ventana** y prueba de composición 4 momentos del día + noche con lluvia; material promocional del lote 1 listo | núcleo completo |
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
2. Calzado y accesorios como capas; emotes adicionales si el diseño del teléfono los pide.
3. Autotiles 47-blob, bordes de transición suelo→suelo y 3–5 variantes por material.
4. Más piezas de fachada (esquinas, balcones con barandas, relojes de pared) y colores por provincia (paletas PROPOSAL).
5. Interiores completos: paredes recortadas, suelos por estancia y más muebles.
6. Clima: viento/niebla y sonidos de ambiente (los efectos visuales núcleo están entregados; audio fuera del alcance del agente de arte).
7. Mockups de las superficies restantes del doc 47.
8. Validación en Android real y navegador (integración por el agente técnico).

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
