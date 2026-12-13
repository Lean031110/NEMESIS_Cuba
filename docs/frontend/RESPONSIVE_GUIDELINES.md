# Guía responsive — NÉMESIS CUBA

**Objetivo:** jugar y administrar la cuenta en móviles modestos y escritorio sin scroll horizontal, sin texto superpuesto y con controles táctiles reales.

---

## 1. Puntos de ruptura

| Rango | Nombre | Composición |
|---|---|---|
| 360–639 px | Móvil | Una columna; cabecera apilada; canvas 4:3; controles de 60 px |
| 640–899 px | Móvil grande / tablet vertical | Una columna centrada; tarjeta de acceso máx. 560 px |
| 900–1023 px | Tablet horizontal | Acceso a dos columnas; juego en una columna |
| 1024–1279 px | Escritorio | Juego + panel lateral de 360 px; panel sticky |
| ≥ 1280 px | Escritorio amplio | Shell de 1280 px centrado |

Los valores están en `styles.css`; los tokens en `ui/tokens.css`.

---

## 2. Reglas

- **Sin scroll horizontal.** `scrollWidth` debe igualar `innerWidth` en 360, 390, 768 y 1366 px.
- **Controles táctiles:** mínimo 44 × 44 px; 60 px en los controles del juego en móvil.
- **Textos:** no se trunca información crítica con `ellipsis`; se permite envolver.
- **Cifras:** monoespaciadas para evitar saltos de ancho.
- **Canvas:** mantiene proporción; en móvil 4:3, en escritorio 3:2.
- **Panel de estado:** en móvil va debajo del juego; en escritorio, a la derecha y sticky.
- **Perfil:** el formulario usa `repeat(auto-fit, minmax(14rem, 1fr))`; pasa de una a varias columnas sin overflow.
- **Inventario:** la cuadrícula usa `repeat(auto-fill, minmax(12rem, 1fr))`; los nombres largos se envuelven.
- **Correos y textos sin espacios:** usan `overflow-wrap: anywhere` dentro del formulario de acceso.
- **Imágenes/assets:** proporción preservada; no hay imágenes de mapa todavía.
- **Modales:** no existen aún; cuando se añadan, deben caber en 360 px y bloquear el scroll de fondo.

---

## 3. Verificación ejecutada

### Navegador real (Playwright)

| Viewport | Resultado | Evidencia |
|---|---|---|
| 360×640 | Sin overflow; formulario de perfil a una columna; inventario a ancho completo | E2E `360x640` |
| 390×844 | Sin overflow; correo largo envuelve sin ensanchar la tarjeta | E2E `390x844` |
| 768×1024 | Sin overflow; tarjeta máx. 560 px centrada; perfil en 2 columnas | E2E `768x1024` |
| 1280×720 | Juego + panel; perfil en 4 columnas; E2E completo | E2E `1280x720` |
| 1366×768 | Sin overflow; shell centrado; inventario en tarjetas | E2E `1366x768` |

La comprobación de overflow se hace en cada paso E2E y también al abrir la edición del perfil:

```js
document.documentElement.scrollWidth <= window.innerWidth + 1
```

### Capturas revisadas

- Registro y aviso de verificación en 360 y 390.
- Perfil, edición e inventario en 360, 390, 768, 1280 y 1366.
- Juego con HUD y panel de estado en 360 y 1280.
- Movimiento por teclado y táctil en 360, 768 y 1280.

### Corrección aplicada

El aviso de registro incluye un correo largo sin espacios. En 360 px, el `min-content` del `<strong>` ensanchaba la tarjeta y provocaba 428 px de `scrollWidth`. Se corrigió con `min-width: 0` en `.auth-panel`, `.auth-card` y `.auth-form`, y `overflow-wrap: anywhere` en los párrafos del formulario. El E2E ahora detecta cualquier regresión de este tipo.

---

## 4. Pendiente

- 320 px (iPhone SE 1.ª generación) no está en la matriz E2E.
- Zoom al 200 % y texto ampliado del sistema.
- Orientación horizontal en móvil pequeño.
- Safe areas de iOS (`env(safe-area-inset-*)`).
- Pruebas con teclado en todos los flujos (foco atrapado en modales futuros).

Estos puntos se abordarán en la fase de pulido (Etapa 7) con auditoría axe y pruebas de zoom.
