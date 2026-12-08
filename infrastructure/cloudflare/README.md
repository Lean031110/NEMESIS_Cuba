# Cloudflare — preparación de despliegue

**Estado:** configuración de referencia; **no desplegada** por falta de token y
de la GitHub App de Cloudflare autorizada. No se declara URL ni preview.

## Decisión

- **Frontend:** Workers Static Assets desde `apps/web/dist`.
- **Backend:** contenedor/VM con Fastify y acceso TCP a PostgreSQL. El Worker
  actúa como puerta de entrada (`/api/*`, `/health/*`) y sirve assets.
- **Base de datos:** PostgreSQL gestionado (Neon u otro). El Worker no abre
  conexiones SQL; el backend usa `DATABASE_URL` y `DATABASE_URL_DIRECT` para
  migraciones.

No se usa Hyperdrive en el Worker porque el backend no corre dentro del Worker.
Si en el futuro se migra el backend a Workers, se evaluará Hyperdrive con
`node-postgres` y se probará la compatibilidad de Fastify antes de cambiar.

## Archivos

- `wrangler.toml.example`: plantilla sin secretos.
- `src/index.ts`: gateway mínimo, sin lógica de negocio.

## Pasos pendientes

1. Autorizar la GitHub App de Cloudflare para `Lean031110/NEMESIS_Cuba`.
2. Crear el Worker `nemesis-cuba-edge` en staging.
3. Configurar `BACKEND_ORIGIN` con la URL real del backend.
4. `wrangler secret put` para los secretos; nunca en el repositorio.
5. Publicar un preview y verificar `/health/live` y `/health/ready`.
6. Solo después, promover a producción con aprobación del propietario.

## Verificación posterior

```bash
curl -fsS https://<preview>/health/live
curl -fsS https://<preview>/health/ready
```

Un `503 backend_not_configured` significa que falta `BACKEND_ORIGIN`; no es un
despliegue exitoso.
