# Entregas de Krea

Coloca cada lote en su propia carpeta:

```
assets/incoming/krea/<lote>/
  delivery.json
  <imagen>.png
  LICENSE.txt
```

`delivery.json` debe cumplir `tools/assets/schemas/krea-delivery.schema.json`.
Copia válida de referencia: `delivery.example.json` en esta carpeta.

Después:

```bash
npm run assets:ingest:dry   # informe sin escribir
npm run assets:ingest       # importa y normaliza
```

El importador no aprueba nada: deja propuestas en `assets/reports/`. Ver
`docs/art/ASSET_PIPELINE.md` y `docs/art/LICENSES.md`.

Reglas mínimas de la entrega:

- PNG con transparencia real donde el tipo lo exija.
- Proyección 2D top-down oblicua 3/4.
- Id con espacio de nombres `nem.` en kebab-case.
- Autor, URL de origen y licencia declarados; si la licencia está pendiente, se
  dice explícitamente.
- Ancla y huella: si no las conoces, `null`. No se inventan.
