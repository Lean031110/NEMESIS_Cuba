# Assets originales — NÉMESIS CUBA

Assets del juego (sprites, tilesets, audio, tipografías) con licencia
registrada. Reglas:

- Arte original del proyecto o con licencia comercial compatible y atribución registrada.
- Cada asset se registra en `THIRD_PARTY_NOTICES.md` (raíz) con licencia, origen y fecha.
- Prohibido usar assets de terceros sin licencia verificada (AGENT_GUIDE §5).
- La marca (logotipo) vive en `brand/`, no aquí.

Estado de Fase A: vacío deliberadamente. El pipeline artístico (doc 24) se
activa tras la fundación de ingeniería.

## Estructura actual (rama de arte, 2026-12-04)

```text
assets/
  catalog/    ASSET_CATALOG.json (registro completo por recurso)
  ui/         icons/ (apps, hud, estado, edificio + masters), components/,
              phone/, mockups/
  sprites/    player/ y npc-*/ (sheet PNG + atlas JSON Phaser 4)
  tilesets/   terrain/ (tiles + sheet + atlas), props/
  marketing/  portadas, banners, OG, story, pantallas de carga/bienvenida
  previews/   hojas de contacto y pruebas de composición (QA)
```

Estado: recursos originales listos para integración; su trazabilidad,
dimensiones y auditoría están en `docs/art/QA_VISUAL_AUDIT.md` y en
`docs/art/ASSET_PRODUCTION_STATUS.md`. La marca sigue viviendo en `brand/`.
