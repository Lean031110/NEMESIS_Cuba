# Contrato del portal público y la configuración inicial del personaje

**Estado:** implementado y verificado contra PostgreSQL 17.12
**Fecha:** 2026-12-10
**Código:** `services/api/src/portal.ts`, `services/api/src/onboarding.ts`,
`db/migrations/0018_public_portal.sql`

---

## 1. Principios

1. El portal es legible sin sesión; publicar exige identidad.
2. La UI no decide la verdad: estado, estadísticas, moderación y persistencia se
   resuelven en el servidor.
3. Los reportes son privados; las sugerencias son privadas hasta que el autor
   consiente su publicación.
4. Ninguna respuesta pública incluye correo, IP, tokens, identificadores de
   cuenta ni datos financieros.
5. La configuración del personaje es aditiva: no crea personajes nuevos ni
   cambia la regla de un personaje por cuenta.

---

## 2. Endpoints públicos de lectura

| Método | Ruta | Respuesta | Caché |
|---|---|---|---|
| `GET` | `/public/status` | Estado de API, base de datos, migraciones y kernel | `no-store` |
| `GET` | `/public/stats` | Agregados de cuentas, personajes, presencia, territorios y comunidad | `public, max-age=30` |
| `GET` | `/public/debates` | Página de debates publicados | `public, max-age=15` |
| `GET` | `/public/debates/:slug` | Debate, respuestas y reacción del espectador | `no-store` |
| `GET` | `/public/suggestions` | Sugerencias públicas | `public, max-age=15` |

### `PublicStatusView`

```json
{
  "status": "operational | degraded | maintenance | incident | unavailable | stale",
  "checkedAt": "ISO-8601",
  "note": "texto breve",
  "components": [
    { "id": "api | database | migrations | kernel", "name": "…", "status": "…", "detail": "…" }
  ]
}
```

Una respuesta HTTP 200 no implica disponibilidad completa: el estado global se
degrada si falla la base de datos, si las migraciones aplicadas no coinciden con
las esperadas o si el kernel no está `READY`.

### `PublicStatsView`

Agrega únicamente contadores:

- `accounts.registered`
- `characters.total`
- `players.active24h`, `players.active7d`, `players.onlineNow`
- `sessions.active`
- `territories.registered`, `firstLevel`, `playableScenes`, `inDevelopmentScenes`
- `community.threads`, `replies`
- `presenceRule`: texto explícito de la regla aplicada

`onlineNow` cuenta sesiones con actividad en los últimos 5 minutos. Una sesión
vigente pero inactiva no se considera presencia.

---

## 3. Escritura autenticada

Todas las escrituras exigen cookie de sesión `__Host-`, cabecera `x-csrf-token`,
`Origin` permitido y autorización por personaje.

| Método | Ruta | Límite | Efecto |
|---|---|---|---|
| `POST` | `/public/debates` | 5/hora por personaje | Crea un hilo `published` |
| `POST` | `/public/debates/:slug/replies` | 20/hora | Añade una respuesta |
| `POST` | `/public/debates/:slug/reactions` | 60/hora | Alterna reacción `support` |
| `POST` | `/public/suggestions` | 5/día | Crea una sugerencia privada o pública según consentimiento |
| `POST` | `/public/suggestions/:id/votes` | 60/hora | Alterna voto; el autor no puede votar su propuesta |
| `POST` | `/public/suggestions/:id/consent` | — | Cambia `consentPublic` del autor |
| `POST` | `/public/reports` | 5/hora | Crea un reporte privado con código de seguimiento |
| `GET` | `/public/reports/mine` | — | Lista los reportes del personaje |
| `GET` | `/public/suggestions/mine` | — | Lista las sugerencias propias |

Códigos de error estables: `invalid_request`, `invalid_query`, `invalid_consent`,
`unauthenticated`, `forbidden`, `rate_limited`, `debate_not_found`,
`suggestion_not_found`, `suggestion_not_public`, `suggestion_own_vote`.

---

## 4. Moderación

La moderación vive únicamente en la API administrativa:

- `POST /admin/debates/:slug/moderate` con sesión administrativa, permiso
  `moderation.write`, `Origin` válido y `x-admin-csrf-token`.
- Acciones: `hide`, `publish`, `restore`, `lock`, `unlock`, `pin`, `unpin`.
- La sesión de jugador y un `Authorization: Bearer` de despliegue no conceden
  permisos administrativos.
- La API pública no expone rutas `/public/admin/*`.

Los hilos ocultos dejan de aparecer en listados y devuelven `404` en detalle. No
se borran filas: se conserva la auditoría y el historial.

---

## 5. Configuración inicial del personaje

| Método | Ruta |
|---|---|
| `GET` | `/worlds/:worldId/players/me/onboarding` |
| `PUT` | `/worlds/:worldId/players/me/onboarding` |

### Cuerpo

```json
{
  "displayName": "Lean del Caribe",
  "origin": {
    "provinceId": "cu-la-habana",
    "municipalityId": "cu-la-habana-playa"
  },
  "appearance": {
    "skin": "skin-canela",
    "hairStyle": "hair-corto",
    "hairColor": "haircolor-negro",
    "outfit": "outfit-camiseta",
    "accessory": "accessory-ninguno"
  }
}
```

- `displayName` es opcional; si falta se conserva el nombre actual.
- `origin` y `appearance` son obligatorios en la primera confirmación.
- El servidor valida el municipio contra la provincia y la apariencia contra el
  catálogo cerrado.
- La primera confirmación responde `201`; repetir el mismo cuerpo responde `200`
  con `replayed: true`; un cuerpo distinto responde `409 onboarding_locked`.

### Persistencia

Migración aditiva `0018_public_portal.sql`:

- `character_onboarding`: una fila por personaje, origen, apariencia, versión y
  fecha de confirmación.
- Tablas de comunidad, sugerencias, reportes, reacciones y auditoría.
- Restricciones `CHECK` para categorías, estados y consentimiento.

No se modificaron migraciones históricas ni el modelo de identidad.

---

## 6. Privacidad

| Dato | Visibilidad |
|---|---|
| Correo | Solo el titular y el equipo autorizado |
| Nombre visible del personaje | Público en debates y sugerencias consentidas |
| Reportes | Privados; solo el autor ve su código de seguimiento |
| Sugerencias sin consentimiento | Privadas |
| IP | No se publica; solo se usa para límites |
| Tokens | Nunca se registran ni se devuelven |
| Estadísticas | Solo agregados |

---

## 7. Verificación

`tools/portal-lab/run.mjs` ejecuta 17 pruebas contra PostgreSQL real:
autorización, validación de origen y apariencia, idempotencia, bloqueo, CSRF,
publicación, respuestas, reacciones, consentimiento, reportes privados,
moderación administrativa, estado y estadísticas sin datos privados.
