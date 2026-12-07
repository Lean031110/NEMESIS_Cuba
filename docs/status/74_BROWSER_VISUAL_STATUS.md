# 74 — Verificación visual del juego en navegador: estado y plan

**Fecha:** 2026-12-07
**Estado:** **NO REALIZADA.** No hay capturas ni ejecución real de la escena.

---

## 1. Qué se pidió y qué hay

| Comprobación pedida | Estado |
|---|---|
| React carga | No verificado en navegador (sí en build/tipos) |
| Phaser inicializa y crea la escena | No verificado en navegador |
| El canvas contiene una representación visual real | No verificado |
| Mapa visible / personaje aparece | No verificado |
| Interacción con teclado | No verificado (lógica del controlador sí probada en Node) |
| Controles táctiles | No verificado |
| El movimiento produce una petición real a la API | Sí en el laboratorio P2 contra PostgreSQL real (HTTP real, sin navegador) |
| El servidor devuelve la posición autoritativa | Sí (laboratorio P2, 15/15 en PG17 y PG18) |
| La interfaz muestra la posición confirmada | No verificado en navegador |
| La posición persiste tras recargar | Persistencia del servidor sí probada; recomposición del cliente no |
| Varios tamaños de pantalla y capturas de evidencia | No realizado |

## 2. Por qué no se hizo

El entorno del agente no tiene navegador con GPU ni un despliegue accesible, y el juego necesita la
pila completa (API + PostgreSQL + cliente servido por Vite) en la misma red del navegador. No se
sustituye por mocks de Phaser ni por inspección del DOM: eso no sería la prueba pedida, así que se
declara como no realizada en lugar de fingirla.

## 3. Plan verificable (para ejecutar en CI, autorización mediante)

Job `browser` en `.github/workflows/p2-movement.yml` (o workflow propio):

1. `services: postgres` con credenciales desechables; `npm ci`; `npm run build`.
2. `npm run migrate` sobre la base del servicio; arrancar la API con el resolver de identidad **de
   prueba** y un `player_id` fijo por test.
3. Servir `apps/web` con `vite preview --host 127.0.0.1` y proxy de `/movement` a la API.
4. `npx playwright install --with-deps chromium` y un spec que:
   - espera a que `canvas` exista y tiene píxeles no uniformes (muestreo de imagen, no sólo DOM);
   - pulsa `ArrowRight` y comprueba que la posición del HUD cambia y que hubo una petición real a
     `POST /movement` (registro de red) con respuesta 200;
   - simula un toque (`page.touchscreen.tap`) y repite la comprobación;
   - recarga la página y verifica que la posición confirmada es la persistida;
   - repite con 3 viewports (360×640, 768×1024, 1280×720) y guarda capturas como `artifact`.
5. Falla el job si cualquiera de esas aserciones no se cumple; sin `continue-on-error`.

Criterio de evidencia: capturas adjuntas al run y trazas de red con `POST /movement` 200. Sin eso,
el cliente Phaser permanece como «implementado y compilado», nunca «validado visualmente».
