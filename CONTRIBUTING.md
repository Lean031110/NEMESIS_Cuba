# CONTRIBUTING — NÉMESIS CUBA

Flujo obligatorio de contribución (AGENT_GUIDE §2 y §6; prompt §13):

1. **Nunca trabajar directamente en `main` salvo autorización explícita del propietario.** Crea una rama `feature/<alcance>` desde `main`.
2. **Commits pequeños, descriptivos y verificables.** Sin force-push, sin reescribir historia.
3. **Abre un PR** con descripción de: alcance, requisitos cubiertos (IDs de `docs/implementation/52`), archivos, decisiones, pruebas ejecutadas con resultado exacto, riesgos y estados VERIFIED/NOT TESTED/BLOCKED.
4. **CI en verde obligatorio**: formato, lint, typecheck, pruebas, build y control de diseño. Una PR con fallos conocidos no se marca lista.
5. **Sin fusión ni despliegue sin revisión del titular.** El agente no auto-aprueba.
6. **Sin secretos ni datos reales** en código, tests, logs o issues. Entorno local con `.env` (ignorado) y valores sintéticos.
7. **Cada cifra de juego** que afecte economía/tiempo/capacidad pasa por el registro de parámetros (doc 44); nada se hardcodea.
8. **Decisiones técnicas relevantes** se registran en `docs/DECISION_LOG.md` con ID NC-NNN.
9. **Documentación por módulo** según el contrato del doc 45; el manual del jugador del doc 34 se actualiza junto al código.
10. **Honestidad de estados:** `SPECIFIED` no es `IMPLEMENTED`, `IMPLEMENTED` no es `VERIFIED` (doc 42). No se declara VERIFIED sin pruebas reproducibles enlazadas.

## Sistema de diseño obligatorio

- Lee `AGENTS.md` y `docs/design/DESIGN_SYSTEM.md` antes de crear o modificar interfaces.
- La única fuente de tokens es `packages/design-system/tokens.css`; los estilos globales están en `packages/design-system/base.css`.
- Reutiliza `PageLayout`, `Section`, `Card`, `Button`, `Badge` y `Field` desde `packages/design-system`.
- Prohibido inventar paletas, estilos globales, botones/tarjetas equivalentes o colores/medidas visuales literales en CSS/JSX.
- Una capacidad nueva se añade al paquete compartido y se documenta; no se copia en cada aplicación.
- Ejecuta `npm run design:check`; CI bloquea colores literales en las aplicaciones.
- Excepciones técnicas para Phaser/assets deben mantenerse fuera de los estilos de UI y justificarse explícitamente.

Entorno local: ver `docs/operations/INSTALL.md`.
