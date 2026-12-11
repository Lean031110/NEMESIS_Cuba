# Design System — NÉMESIS CUBA

**Dirección:** «Costumbrismo Pixel Caribeño» (doc 24) aplicado a una interfaz moderna.
**Implementación:** `apps/web/src/ui/tokens.css` y `apps/web/src/ui/ui.css`.
**Regla:** ningún componente declara colores, tamaños o espaciados literales; todo sale de un token.

---

## 1. Intención visual

La interfaz debe sentirse como un juego de simulación de vida cubano, no como un panel administrativo:

- Paleta cálida de atardecer (coral, oro) sobre superficies profundas azul-verdoso.
- Acentos turquesa para información y acciones secundarias.
- Tipografía de sistema legible; monoespaciada para cifras, coordenadas y reloj.
- Bordes redondeados, sombras suaves y superficies por capas.
- Animaciones cortas y respetuosas con `prefers-reduced-motion`.
- Nada de assets de otros juegos: la escena actual dibuja geometría propia.

No se copian gráficos, sprites ni interfaces protegidas. La inspiración es de dirección de arte, no de assets.

---

## 2. Tokens

### 2.1 Superficies

| Token | Valor | Uso |
|---|---|---|
| `--nc-bg` | `#08131a` | Fondo base |
| `--nc-bg-glow` | `#0c2029` | Resplandor radial superior |
| `--nc-surface` | `#10232d` | Tarjetas y paneles |
| `--nc-surface-raised` | `#17323e` | Tarjetas elevadas, botón secundario |
| `--nc-surface-sunken` | `#060f14` | Inputs, medidores, notas |
| `--nc-border` | `#23414d` | Bordes normales |
| `--nc-border-strong` | `#37616f` | Bordes de controles |

### 2.2 Texto

| Token | Valor | Uso |
|---|---|---|
| `--nc-text` | `#f3ead6` | Texto principal (crema) |
| `--nc-text-muted` | `#a9bdb8` | Texto secundario |
| `--nc-text-faint` | `#7f9691` | Ayudas y metadatos |
| `--nc-text-inverse` | `#1a0d08` | Texto sobre coral/oro |

### 2.3 Acentos semánticos

| Token | Valor | Uso |
|---|---|---|
| `--nc-primary` | `#e8764f` | Acción principal (coral) |
| `--nc-primary-strong` | `#f28b64` | Hover de acción principal |
| `--nc-secondary` | `#3fb8a8` | Información, enlaces, turquesa |
| `--nc-gold` | `#d9a441` | CUP, energía, moneda |
| `--nc-success` | `#5cc98a` | Estado saludable |
| `--nc-warning` | `#e0a23c` | Advertencia |
| `--nc-danger` | `#e05d5d` | Error, valor crítico |
| `--nc-focus` | `#8fe3d3` | Anillo de foco |

Los medidores usan **color + texto** (`65/100`), nunca solo color. Los estados de ánimo y la siesta se muestran con texto, no con iconos aislados.

### 2.4 Tipografía

| Token | Valor |
|---|---|
| `--nc-font-ui` | `system-ui, -apple-system, 'Segoe UI', 'Noto Sans', …` |
| `--nc-font-mono` | `ui-monospace, SFMono-Regular, Menlo, Consolas, …` |
| `--nc-text-xs` | `0.75rem` |
| `--nc-text-sm` | `0.875rem` |
| `--nc-text-md` | `1rem` |
| `--nc-text-lg` | `1.25rem` |
| `--nc-text-xl` | `1.75rem` |
| `--nc-text-2xl` | `2.5rem` |
| `--nc-leading-tight` | `1.2` |
| `--nc-leading` | `1.5` |
| `--nc-tracking-wide` | `0.06em` |

Cifras y reloj usan `--nc-font-mono` para evitar saltos de ancho.

### 2.5 Espaciado, radios, sombras y movimiento

- Escala de 4: `--nc-space-1` (4 px) … `--nc-space-12` (48 px).
- Radios: `sm` 6 px, `md` 10 px, `lg` 14 px, `xl` 20 px, `pill` 999 px.
- Sombras: `sm` para tarjetas, `md` para elevadas, `lg` para overlays futuros.
- Transiciones: `120ms` y `180ms`; se anulan con `prefers-reduced-motion`.
- Foco: `--nc-focus-ring` de 3 px alrededor del control.

### 2.6 Layout y tacto

| Token | Valor |
|---|---|
| `--nc-shell-max` | `1280px` |
| `--nc-touch` | `44px` |
| `--nc-touch-lg` | `48px` |

Todo control interactivo mide al menos 44 × 44 px. Los controles táctiles del juego miden 48 px y 60 px en móvil.

---

## 3. Componentes base

| Componente | Variantes / estados | Notas |
|---|---|---|
| `Button` | `primary`, `secondary`, `quiet`, `danger`; `md`/`sm`; `block`; `loading`; `disabled` | `type="button"` por defecto; `aria-busy` al cargar |
| `Card` | `surface`, `raised`; `flush`; header con título/subtítulo/acciones | `aria-labelledby` cuando recibe `labelledBy` |
| `Badge` | `neutral`, `info`, `gold`, `success`, `warning`, `danger` | Texto en mayúsculas; nunca sustituye una etiqueta |
| `Meter` | `energy`, `success`, `warning`, `danger`, `info` | `role="progressbar"`, valor limitado 0..max |
| `Field` | hint, error | Asocia `label`, `aria-describedby`, `aria-invalid` |
| `StatusBanner` | `info`, `success`, `warning`, `danger` | `role="alert"` en warning/danger; `status` en el resto |
| `EmptyState` | — | Título y texto; no inventa acciones |
| `Spinner` | etiqueta accesible | `role="status"` |
| `Icon` | 13 nombres | SVG inline, `currentColor`, decorativo por defecto |
| `Avatar` | `sm`, `md`, `lg` | Iniciales; `avatarKey` es una clave del contrato, no una URL |
| `Toggle` | checked / unchecked, disabled | `role="switch"` y `aria-checked`; etiqueta dentro del control |
| `ErrorBoundary` | — | Captura errores de render y ofrece recarga |

Las pestañas de «Mi personaje» usan un patrón accesible (`role="tablist"`, `role="tab"`, `aria-selected`, flechas/Home/End) sin crear todavía una primitiva genérica: solo hay un consumidor real.

### Reglas de uso

- Una pantalla no crea su propio botón, tarjeta o mensaje de error. Usa la primitiva.
- Si una pantalla necesita una variante, se añade al componente base y se documenta aquí.
- Las acciones destructivas usan `danger`; las principales, `primary`; las de navegación, `quiet`.
- Los formularios usan `Field`; el error se muestra en el campo y, si es global, en `StatusBanner`.

---

## 4. Composición responsive

| Rango | Comportamiento |
|---|---|
| < 640 px | Una columna; cabecera y sesión apiladas; canvas 4:3; controles táctiles de 60 px; pestañas de personaje a ancho completo. |
| 640–899 px | Una columna centrada; tarjeta de acceso máx. 560 px; contenido alineado arriba. |
| 900–1023 px | Acceso en dos columnas; juego aún en una columna; formulario de perfil en 2 columnas. |
| ≥ 1024 px | Juego con panel lateral de 360 px; panel `sticky`; perfil e inventario a ancho completo. |
| ≥ 1280 px | Shell limitado a 1280 px, centrado. |

No se permite desplazamiento horizontal. El E2E comprueba `scrollWidth <= innerWidth + 1` en 360, 390, 768, 1280 y 1366 px, incluida la edición de perfil.

---

## 5. Accesibilidad

- Enlace «Saltar al contenido».
- Foco visible con `:focus-visible`.
- Etiquetas reales en todos los campos.
- Medidores con `aria-valuenow`, `aria-valuemin`, `aria-valuemax` y `aria-valuetext`.
- Mensajes de error con `role="alert"`.
- `prefers-reduced-motion` respetado en transiciones, spinner y skeleton.
- El canvas de Phaser no es la única fuente de información: el HUD React y el panel muestran posición, estado y reloj en DOM.

Pendiente: auditoría automática con axe y revisión con lector de pantalla real.

---

## 6. Lo que no se debe hacer

- Introducir `#hex` o `px` sueltos en un componente.
- Crear un botón nuevo porque “este es distinto”.
- Usar color como único indicador de estado.
- Añadir animaciones decorativas costosas o bucles permanentes.
- Ocultar un error con un valor por defecto (“si falla, muestra 0”).
- Copiar un componente y cambiarle el nombre.
