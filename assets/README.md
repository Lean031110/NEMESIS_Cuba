# Assets originales — NÉMESIS CUBA

Assets del juego (sprites, tilesets, audio, tipografías) con licencia
registrada. Reglas:

- Arte original del proyecto o con licencia comercial compatible y atribución registrada.
- Cada asset se registra en `THIRD_PARTY_NOTICES.md` (raíz) con licencia, origen y fecha.
- Prohibido usar assets de terceros sin licencia verificada (AGENT_GUIDE §5).
- La marca (logotipo) vive en `brand/`, no aquí.

## Estructura

| Ruta | Contenido | Se versiona |
| --- | --- | --- |
| `incoming/krea/` | Entregas de Krea pendientes de revisión | Sí |
| `library/originals/` | Copia inmutable por SHA-256 | Sí |
| `library/normalized/` | Recorte y manifiesto de normalización | Sí |
| `library/thumbs/` | Miniaturas de revisión | Sí |
| `catalog/art-library.json` | Manifiesto de arte (ids, anclas, estado) | Sí |
| `animations/` | Manifiestos de animación | Sí |
| `reports/` | Informes y hojas de contacto | No (`npm run assets:ingest`) |

La licencia de cada recurso vive en el registro canónico
(`tools/world-content/content/assets/registry.json`), no en esta carpeta.

## Comandos

```bash
npm run assets:ingest:dry
npm run assets:ingest
npm run assets:check
npm run assets:sync
npm run assets:generate
npm run test:assets
```

Estado: el registro canónico tiene 41 recursos, todos en `draft` y sin
aprobación final. 29 son placeholders dibujados por código
(`code-drawn-placeholder`: 20 base y 9 conjuntos procedurales) y 12 son atlas
generados por `tools/asset-production` (`sprite-sheet`, con archivo y SHA-256).
Nada está aprobado como arte final.
Documentación: `docs/art/` (empieza por `ASSET_PIPELINE.md`).
