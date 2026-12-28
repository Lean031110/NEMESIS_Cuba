# Arquitectura y simulación

Fuentes canónicas: `../03_TECHNICAL_ARCHITECTURE.md`, `../08_MODULES_AND_ZERO_DOWNTIME.md`, `../12_DOMAIN_MODEL.md`, `../26_ENGINE_WORLD_SIMULATION_AI_NPC_WEATHER.md`, `../27_GAME_ENGINE_EVALUATION_2026-12-02.md`, `../32_SERVER_AI_NPC_AND_PERFORMANCE_MODEL_2026-12-02.md` y `45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md`.

El cliente dibuja y manda intenciones; el servidor conserva la autoridad y el procesamiento del mundo. La IA estatal es determinista/auditable; NPC cercanos se detallan y población fuera de cámara se simula por eventos/agregados. Motor de producción seleccionado: **Phaser 4 + TypeScript** (NC-068; docs 27 y 48), con benchmark de aceptación pendiente en Android modesto y navegador móvil.

**Estado al 2026-12-28:** el reloj continuo y el movimiento por destino están implementados (`0031`/`0032`); VIS-002 (isométrico 2.5D) está aprobado pero no implementado; AI-001 es una propuesta. Véase [DOMAIN_IMPLEMENTATION_MAP](../status/DOMAIN_IMPLEMENTATION_MAP.md).

**Nota de restauración (2026-12-03):** este README se restauró al migrar el expediente y se corrigió la mención histórica a Godot como «candidato preferido», supersedida por NC-068 (Phaser 4). La forma original está en la rama de origen del repositorio padre.
