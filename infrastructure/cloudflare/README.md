# Cloudflare — entrada pública

**Estado:** configuración versionada y lista para CI. El despliegue real se
hace desde `.github/workflows/deploy-cloudflare.yml` con
`secrets.CLOUDFLARE_API_TOKEN`; no se guardan tokens en el repositorio.

## Decisión

- **Frontend:** Workers Static Assets desde `apps/web/dist`.
- **Backend:** Render (Fastify) con acceso TCP a Neon. El Worker es la única
  puerta pública: reenvía `/auth/*`, `/worlds/*`, `/public/*`, `/admin/*`,
  `/ws/*`, `/health*` y `/ready`.
- **Base de datos:** Neon PostgreSQL. El Worker no abre conexiones SQL.
- **Correo:** Brevo por HTTPS desde la API, porque Render Free bloquea SMTP.

## Archivos

- `wrangler.toml` (raíz): configuración única, sin secretos.
- `infrastructure/cloudflare/src/proxy.mjs`: proxy, sitemap y robots.
- `infrastructure/cloudflare/.dev.vars.example`: variables locales de ejemplo.

## Secreto compartido

`NEMESIS_EDGE_SECRET` debe ser idéntico en el Worker y en Render. La API
responde `403 forbidden` a cualquier ruta privada que no lo traiga, y
`503 edge_secret_not_configured` si el Worker no lo tiene configurado. Solo
`/health`, `/health/live` y `/ready` quedan abiertos para Render.

```bash
npx -y wrangler@4 secret put NEMESIS_EDGE_SECRET --config wrangler.toml
```

## Verificación

```bash
curl -fsS https://<worker>/health
curl -fsS https://<worker>/ready
curl -fsS https://<worker>/sitemap.xml
curl -s -o /dev/null -w '%{http_code}\n' https://<worker>/public/status
```

`/public/status` sin pasar por el Worker (llamando a Render directamente) debe
responder `403`. Un `503 backend_not_configured` significa que falta
`BACKEND_ORIGIN`; no es un despliegue exitoso.
