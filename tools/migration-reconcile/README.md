# Ensayo de secuencia de migraciones

Ejecuta sobre PostgreSQL real el camino `main 0001–0032 → #139 0033/0034 →
#142 0035–0042`, sin renombrar archivos de producto.

```bash
npm run build -w @nemesis/runtime
npm run test:migration-reconcile
```

La carpeta `fixtures/pr139/` contiene copias exactas de las dos migraciones de
la PR #139 en el SHA indicado por `manifest.json`. Son datos de prueba; no se
cargan desde `db/migrations`.
