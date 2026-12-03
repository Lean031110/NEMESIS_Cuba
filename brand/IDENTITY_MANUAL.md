# Manual de identidad — NÉMESIS CUBA

**Versión:** 1.0 (2026-12-04) · **Rama:** `art/visual-foundation-pack-2026-12-04`
**Estado:** los recursos están listos para integración (`IMPLEMENTATION_READY`); la aprobación visual final corresponde al titular (`REVIEW_REQUIRED` → `APPROVED`).

Este manual amplía `brand/BRAND.md` (versión 2026-12-03) sin contradecirlo: conserva el concepto, la paleta y las reglas ya documentadas del logotipo original, y completa el sistema con las variantes, exportaciones y normas de aplicación que estaban pendientes.

---

## 1. Concepto visual

NÉMESIS CUBA se identifica con la vida cotidiana caribeña al atardecer: el sol que no se detiene, el mar del malecón, la arcada colonial que da sombra al barrio y la palma que crece en cualquier patio.

El símbolo resume cuatro elementos:

- **Sol caribeño** — el mundo y su ciclo diario; el núcleo del juego es un mundo persistente.
- **Mar** — el horizonte siempre presente en cualquier ciudad costera; también la moneda ficticia como acento, nunca como promesa financiera.
- **Arcada colonial** — lo urbano, lo compartido, el barrio habitable.
- **Palma** — la vida cotidiana que crece por encima de todo.

El círculo con aro dorado representa «el mundo que no se detiene»: ciclo diario, continuidad del mundo persistente. El oro es acento, nunca símbolo monetario real.

## 2. Arquitectura de la marca

| Pieza | Descripción | Maestro | Exportaciones |
|---|---|---|---|
| Isotipo | Círculo 32×32: aro dorado, sol, mar con reflejo, arcada y palma en silueta | `brand/logos/masters/nemesis-cuba-isotipo.svg` | 16/32/48/64/128/256/512 px |
| Logotipo horizontal | Isotipo + NÉMESIS (crema) + línea dorada + ribbon CUBA (coral) | `nemesis-cuba-logo-horizontal.svg` | 244–1464 px |
| Horizontal sobre claro | NÉMESIS en deep para fondos claros | `-claro.svg` | 244/488 px |
| Monocromos | deep, crema, negro y blanco | `-mono-*.svg` | 488 px |
| Compacto | Palabra con ribbon, sin isotipo | `nemesis-cuba-logo-compacto.svg` | 164/328 px |
| Lockup vertical | Isotipo sobre palabra, para pantallas de carga | `nemesis-cuba-lockup-vertical.svg` | 164/328 px |
| App icon | Cuadrado achaflanado deep con el emblema ampliado | `nemesis-cuba-app-icon.svg` | 192/512 + maskable 512 |
| Favicon | Emblema simplificado 16 px | `nemesis-cuba-favicon.svg` | `favicon.ico` (16/32/48) |

Todas las exportaciones PNG están en `brand/logos/exports/`. Los maestros SVG son «pixel-art vectorial»: rectángulos por píxel (`shape-rendering: crispEdges`), editables y reescalables con nitidez.

## 3. Logotipo legado

El logotipo original de 2026-12-03 se conserva intacto en `brand/logos/nemesis-cuba-logo-800.png`. El sistema actual recoge su concepto (sol, arcada, palma, aro dorado, palabra en píxeles 5×7, CUBA en coral) y sus ocho colores de marca; las diferencias son de completitud (variantes, tamaños, favicon, iconos de app), no de identidad. El original no se ha modificado ni sustituido.

## 4. Paleta

Tokens legibles por máquina en `brand/palettes/palette-tokens.json`.

| Token | Hex | Uso |
|---|---|---|
| deep | `#0d2f38` | Fondo principal, contornos de la marca |
| teal | `#12606b` | Superficie, interior de la marca |
| sea | `#1f7f8a` | Mar, acento informativo |
| gold | `#e3b04b` | Aro, énfasis, datos monetarios ficticios |
| sun | `#f2c14e` | Sol, advertencia ámbar |
| cream | `#f6ead2` | Texto principal, arcada |
| coral | `#d1603f` | Acción primaria, «CUBA», error |
| ink | `#08181d` | Sombras, texto sobre claro |

Reglas: no introducir neones ni colores ajenos; el contraste del texto es prioritario; el oro se reserva para cifras y acentos. Las extensiones de escena (ocre, añil, terracota, rosa colonial, verdes de vegetación, índigo nocturno) están definidas en `docs/art/VISUAL_STYLE_GUIDE.md` bajo las mismas reglas del documento 24 §3.

## 5. Tipografía

- **Logotipo:** letra propia de píxeles 5×7 («Némesis Pixel»), dibujada con rectángulos; no usa ninguna fuente externa. El acento de la É se dibuja como píxel, alineado con la caja tipográfica.
- **Interfaz (doc 47 §2.3):** sans-serif del sistema (`Segoe UI`, `system-ui`) para texto; monoespaciada (`Courier New`) para cifras, horas y códigos contables.
- **Licencias:** no se distribuye ninguna fuente de terceros con la marca. Si en el futuro se incorpora una tipografía con licencia, debe registrarse en `docs/21` y `docs/24` antes de usarse.

## 6. Jerarquía y espaciado

- **Área de respeto:** la altura de la «N» del logotipo alrededor de todas las piezas. Sobre fondos con textura, duplicarla.
- **Tamaño mínimo del horizontal:** 244 px de ancho en pantalla; por debajo, usar el compacto (164 px) o el isotipo.
- **Isotipo mínimo:** 16 px (favicon); en usos de interfaz no bajar de 24 px.
- **Jerarquía de marca en pantallas del juego:** lockup vertical (pantallas de carga) → horizontal (portal, cabeceras) → compacto (espacios reducidos) → isotipo (avatares, favicon, marcador).

## 7. Versiones y aplicaciones

- **Sobre fondo oscuro (deep/ink):** versión estándar (NÉMESIS crema).
- **Sobre fondo claro (crema/blanco):** versión `-claro` (NÉMESIS deep) o monocromo deep.
- **Sobre fotografía o escena:** colocar sobre franja deep (mínimo 1 px de separación del área de respeto) o usar la versión con contorno; nunca directamente sobre zonas con poco contraste.
- **App:** icono achaflanado 192/512 px; maskable 512 con zona segura.
- **Carga:** lockup vertical centrado sobre los fondos `assets/marketing/pantalla-carga-*`.
- **Promoción:** banner horizontal, imagen OG, cuadrada y story ver `assets/marketing/` (hoja de contacto en `assets/previews/brand-material-sheet.png`).

## 8. Usos incorrectos

- Deformar, rotar, recortar o cambiar proporciones.
- Recolorear fuera de la paleta de marca o aplicar degradados ajenos.
- Añadir sombras suaves (blur) o contornos no previstos.
- Usar el sol o el aro dorado como símbolo financiero o como promesa de ganancia.
- Componer «NÉMESIS CUBA» con una tipografía distinta y presentarlo como logotipo.
- Sugerir respaldo oficial del Estado cubano, de un banco real o de una entidad financiera real (la moneda del juego es ficticia y no tiene valor externo).
- Colocar el logotipo sobre fondos con contraste insuficiente (ver `docs/art/QA_VISUAL_AUDIT.md`).

## 9. Reproducibilidad

Todo el sistema se genera por código desde los maestros; cualquier ajuste futuro se hace en los SVG (píxeles como rectángulos) o en los generadores del pipeline artístico y se reexporta, manteniendo el versionado del catálogo (`assets/catalog/ASSET_CATALOG.json`).
