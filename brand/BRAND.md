# Identidad visual — NÉMESIS CUBA

**Estado:** primera versión del logotipo, original y generada por código. Aprobación final del propietario pendiente.
**Fecha:** 2026-12-03.

## 1. Archivos

| Archivo | Uso |
|---|---|
| `logos/nemesis-cuba-logo.svg` | Logotipo horizontal (marca + palabra). Vectorial, uso principal. |
| `logos/nemesis-cuba-logo.png` | Exportación PNG a 1600 px de ancho. |
| `logos/nemesis-cuba-logo-800.png` | Exportación PNG a 800 px. |
| `logos/nemesis-cuba-icon.svg` | Marca cuadrada sin palabra, para avatares y pantallas. |
| `logos/nemesis-cuba-icon-512.png` / `-192.png` | Iconos PWA/tienda. |
| `logos/favicon.svg` | Favicon. |
| `generate-logo.mjs` | Generador reproducible del logotipo (geometría + tipografía de píxeles propia). |

Copias servidas por el prototipo: `app/public/logo.svg`, `app/public/icon.svg`, `app/public/favicon.svg`.

## 2. Concepto

La marca resume la fantasía del juego sin copiar referencias:

- **Sol caribeño** sobre el mar: el mundo y el paso del día.
- **Arcada colonial**: la ciudad habitable, el portal, el barrio.
- **Palma**: vegetación tropical y vida cotidiana.
- **Círculo con aro dorado**: el "mundo que no se detiene", ciclo diario y moneda ficticia como acento, nunca como promesa financiera.
- **Palabra en tipografía de píxeles 5×7 dibujada con rectángulos**: coherente con el estilo aprobado *Costumbrismo Pixel Caribeño* (NC-028) y legible a tamaño pequeño.

No se usan fuentes, iconos ni sprites de terceros. El logotipo es original y se genera desde `generate-logo.mjs`.

## 3. Paleta

| Token | Hex | Uso |
|---|---|---|
| deep | `#0d2f38` | Fondo principal, contorno de la marca |
| teal | `#12606b` | Interior de la marca, paneles |
| sea | `#1f7f8a` | Mar, acentos de información |
| gold | `#e3b04b` | Aro, separadores, énfasis |
| sun | `#f2c14e` | Sol y cifras destacadas |
| cream | `#f6ead2` | Texto principal y arcada |
| coral | `#d1603f` | "CUBA", llamadas a la acción |
| ink | `#08181d` | Sombras y texto sobre claro |

La paleta coincide con la dirección artística del documento 24 (turquesa, crema, coral, ocre, vegetación). Cualquier ampliación debe respetar contraste y no introducir neones ajenos al estilo.

## 4. Tipografía

- **Logotipo:** píxeles 5×7 propios, sin fuente externa.
- **Interfaz:** pila del sistema (`Segoe UI`, `system-ui`) para texto; `Courier New`/monoespaciada para cifras, horas y códigos contables.
- No se descargan fuentes de la web en el cliente del juego; si en el futuro se usa una tipografía con licencia, debe registrarse en `docs/21` y `docs/24`.

## 5. Reglas de uso

- Área de respeto mínima: la altura de la "N" del logotipo alrededor de la marca.
- Tamaño mínimo del logotipo horizontal: 240 px de ancho en pantalla; por debajo, usar la marca cuadrada.
- No deformar, rotar, añadir sombras, degradados ajenos, contornos ni recolorear fuera de la paleta.
- No colocar el logotipo sobre fondos con poco contraste; usar la versión sobre `deep` o sobre crema.
- La marca no debe sugerir respaldo oficial del Estado cubano, de un banco real ni de una entidad financiera. El juego es ficción y su moneda no tiene valor externo.

## 6. Licencia y derechos

El repositorio padre usa PolyForm Strict 1.0.0 para software y reserva derechos sobre la documentación. El logotipo se publica en esta rama como parte del proyecto, no como recurso de uso libre. Antes de explotación comercial o de un repositorio independiente debe decidirse la licencia definitiva (NC-002, NC-012 del registro de decisiones). No se ha copiado ningún activo de terceros.

## 7. Pendiente

- Revisión del propietario sobre concepto y proporciones.
- Variante monocroma para fondos claros y para impresión.
- Animated splash y pantalla de carga con la marca (F2/F3).
- Verificación de contraste y de legibilidad en pantallas de 320 px.

## 8. Sistema de identidad completo (2026-12-04)

La primera versión del logotipo se conserva intacta en
`logos/nemesis-cuba-logo-800.png`. El sistema completo ampliado vive en:

- `IDENTITY_MANUAL.md` — manual de identidad (concepto, paleta, jerarquía, versiones, usos incorrectos).
- `logos/masters/` — maestros SVG editables (isotipo, horizontales, monocromos, compacto, vertical, app icon, favicon).
- `logos/exports/` — exportaciones PNG en todos los tamaños + `favicon.ico`.
- `palettes/palette-tokens.json` — tokens de color de marca, UI y juego.

Los puntos de «Pendiente» de la sección 7 quedan cubiertos por este sistema:
variantes monocromas (claro/oscuro/negro/blanco), pantallas de carga con la
marca (lockup vertical + fondos) y verificación de legibilidad en pequeño
(auditoría en `docs/art/QA_VISUAL_AUDIT.md`). Falta la revisión final del
propietario (REVIEW_REQUIRED) y el splash animado (fase de implementación).


## 9. Emblema seleccionado por el propietario (2026-12-05)

El propietario ha seleccionado como emblema principal la propuesta de barrio:
una casa que enmarca fachadas y vida comunitaria, el sol naciente y un camino
compartido. Su significado está alineado con la fantasía del simulador: hogar,
barrio, vida cotidiana y un mundo que continúa evolucionando.

- Maestro vectorial: `logos/nemesis-cuba-emblem-selected.svg`.
- Favicon vectorial: `logos/favicon.svg` (copia exacta del maestro — alias
  intencional, ver §10 y `tools/art/audit_exceptions.json`).
- El SVG es escalable y debe ser la fuente para futuras exportaciones PNG,
  ICO, iconos PWA y piezas de marketing.
- Las propuestas anteriores se conservan en el sistema visual como material
  histórico/de referencia; no deben sobrescribir este emblema sin nueva
  aprobación del propietario.
- La paleta del nuevo emblema utiliza azul petróleo `#06384b`, marfil
  `#f7ecd7` y naranja cálido `#f07832`. La paleta general de interfaz
  existente no cambia automáticamente por esta selección.

La pasada de rasterización declarada pendiente en versiones anteriores de
esta sección YA SE EJECUTÓ (2026-12-05, America/Havana; ver §10): los
recursos están exportados y registrados, pero **esperan la revisión visual
del titular** — nada se considera aprobado hasta su veredicto. GitHub no
ofrece un icono de repositorio independiente configurable mediante el flujo
normal de archivos; el emblema del README es la representación visible en la
portada del repositorio. La imagen social/preview se configura por separado.

## 10. Pasada de rasterización del emblema (2026-12-05, America/Havana)

La pasada de assets dedicada declarada pendiente en §9 está **ejecutada**
(generador reproducible `tools/art/gen_emblema_exports.py`), con **27
registros añadidos al catálogo** — 25 exportaciones nuevas + los 2 SVG
maestros que ya existían y solo faltaban registrar (categorías
`brand/emblem` y `brand/emblem-master`). Estado REVIEW_REQUIRED: los
recursos están listos técnicamente pero **aún esperan la revisión visual del
titular** (0 APPROVED):

| Grupo | Archivos |
|---|---|
| Exportaciones del vector | `logos/exports/nemesis-cuba-emblem-{16,32,48,64,128,192,256,512,1024}.png` |
| Monocromas contraste | `nemesis-cuba-emblem-mono-marfil-{48,512}.png` (fondos oscuros) · `mono-petroleo-{48,512}.png` (fondos claros) |
| Iconos PWA | `nemesis-cuba-emblem-app-192.png` · `-app-512.png` (emblema 78%, esquinas 26%) · `-app-maskable-512.png` (zona segura 60%) |
| Favicon | `nemesis-cuba-emblem-favicon-{16…512}.png` (silueta dedicada 16×16: casa + sol + camino) + `nemesis-cuba-emblem-favicon.ico` multiresolución |
| Revisión | `assets/previews/hoja-emblema-seleccionado.png` (fondos, escala real sobre damero, variantes con mitad sólida/damero, usos) |

Retroalimentación de la revisión visual asistida para consideración del
propietario: en el maestro SVG el «camino» es el elemento menos legible (se
lee casi como skyline); cualquier retoque se hace sobre el SVG y se
regeneran las exportaciones con el mismo generador. Las propuestas anteriores
permanecen como material histórico (§9) y nada se marca APPROVED sin la
revisión humana del titular.

### Exportado ≠ integrado (estado real)

Los iconos PWA y el favicon están **exportados y registrados** en
`brand/logos/exports/`, pero la aplicación web **todavía no los usa**:
`apps/web/index.html` no enlaza favicon ni manifiesto PWA. La integración en
el runtime queda pendiente de la aprobación visual del emblema por el titular
(sin cambios de integración antes de su veredicto, por orden expresa).
