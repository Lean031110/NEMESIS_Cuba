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
- **Imágenes/assets:** proporción preservada; no hay imágenes de mapa todavía.
- **Modales:** no existen aún; cuando se añadan, deben caber en 360 px y bloquear el scroll de fondo.

---

## 3. Verificación ejecutada

### Navegador real (Playwright)

| Viewport | Resultado | Evidencia |
|---|---|---|
| 360×640 | Sin overflow; botones 44 px; tarjeta 336 px | `login-360x640.png`, E2E `360x640` |
| 390×844 | Sin overflow; tarjeta 366 px | `login-390x844.png` |
| 768×1024 | Sin overflow; tarjeta máx. 560 px centrada | `login-768x1024.png`, E2E `768x1024` |
| 1366×768 | Dos columnas; panel lateral | `login-1366x768.png` |
| 1280×720 | Juego + panel; E2E completo | `artifacts/e2e/.../1280x720/` |

La comprobación de overflow se hizo con:

```js
document.documentElement.scrollWidth === window.innerWidth
```

### Capturas revisadas

- Entrada en 360, 390, 768 y 1366.
- Juego con HUD y panel de estado en 360 y 1280.
- Movimiento por teclado y táctil en 360, 768 y 1280.

---

## 4. Pendiente

- 320 px (iPhone SE 1.ª generación) no está en la matriz E2E.
- Zoom al 200 % y texto ampliado del sistema.
- Orientación horizontal en móvil pequeño.
- Safe areas de iOS (`env(safe-area-inset-*)`).
- Pruebas con teclado en todos los flujos (foco atrapado en modales futuros).

Estos puntos se abordarán en la fase de pulido (Etapa 7) con auditoría axe y pruebas de zoom.
