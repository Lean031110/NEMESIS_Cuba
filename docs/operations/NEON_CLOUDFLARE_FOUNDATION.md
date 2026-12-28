# Infraestructura base — Neon PostgreSQL y Cloudflare

> **HISTORICAL_SNAPSHOT del setup inicial.** El estado de conexión, proyecto, base, Workers, secrets y dominios descrito en este documento corresponde a la revisión original. No usarlo como prueba de que los servicios actuales estén conectados o desconectados; comprobar cuentas, workers y workflows vivos, y consultar `docs/status/CURRENT_STATUS.md`.


> **Actualización 2026-12-07:** el backend ya está implementado y probado contra
> PostgreSQL 17/18. Las migraciones llegan hasta `0006_ledger_integrity.sql`. La
> plantilla de Cloudflare está en `infrastructure/cloudflare/` y la guía en
> `docs/operations/CLOUDFLARE_DEPLOYMENT.md`. **No** se ha desplegado nada en esta
> sesión y no se verificaron las credenciales de Neon; el estado histórico de
> recursos de abajo no se reutiliza como prueba de conexión actual.


**Repositorio:** `Lean031110/NEMESIS_Cuba` (privado)  
**Rama de preparación:** `infra/neon-cloudflare-foundation`  
**Fecha de verificación:** 2026-12-04  
**Objetivo:** dejar los recursos y la documentación listos para integrar el primer vertical slice jugable, sin publicar el shell actual ni inventar el esquema de dominio.

## 0. Verificación del 2026-12-08 (proyecto nuevo)

Se creó y verificó un proyecto Neon independiente con la clave aportada por el
propietario:

- proyecto: `crimson-mode-01412023`
- rama: `main`
- base: `neondb`
- motor: PostgreSQL 17.12
- región: `aws-us-east-1`
- plan: Free

Evidencia reproducible:

- 6 migraciones aplicadas desde una base vacía (`0001`–`0006`);
- `npm run demo` con `NEMESIS_DEMO_DATABASE_URL` ejecutó registro, personaje,
  sesión, ajuste auditado, compra, diario balanceado, evento y reinicio del pool;
- la API Fastify arrancó contra Neon, `/ready` devolvió 200 con 6/6 migraciones;
- registro, verificación, login, `/auth/session`, wallet, compra idempotente y
  movimiento autoritativo se ejecutaron contra Neon;
- el Worker de Cloudflare enrutó `/api/*` a la API y devolvió 200 en
  `/api/health` y `/health/ready`;
- la consulta de postings devolvió suma 0 por moneda y cero diarios
  desbalanceados.

La contraseña de la base no se escribe en el repositorio. Vive solo en el
entorno del despliegue y en un archivo local con permisos 0600.

## 1. Neon PostgreSQL — recursos creados

| Recurso | Identificador / nombre | Estado |
|---|---|---|
| Organización | `org-divine-cloud-08158244` | Confirmada |
| Proyecto | `lingering-poetry-40900064` | Confirmado, plan Free |
| Región | `aws-us-east-2` | Confirmada |
| PostgreSQL | versión 18 | Listo |
| Rama principal | `production` (`br-fancy-silence-bev5azld`) | Lista |
| Base de datos del juego | `nemesis_cuba` | Creada |
| Rama de desarrollo | `development` (`br-little-surf-bea17qy1`) | Creada desde production |
| Base de desarrollo | `nemesis_cuba` | Confirmada |
| Rol de aplicación | `nemesis_app` | Creado en ambas ramas |
| Permisos del rol | `read_write`, limitado a `nemesis_cuba` / esquema `public` | Confirmados |
| Pooler | transaction mode | Habilitado en ambos endpoints |

El rol `nemesis_app` no es el propietario ni el rol administrador de Neon. Las migraciones deberán ejecutarse con un rol de migración/propietario separado cuando la Fase B lo defina; la aplicación no debe recibir privilegios para crear roles o bases de datos.

### Uso de ramas

- **Local/CI/preview:** rama Neon `development`, base `nemesis_cuba`.
- **Producción futura:** rama Neon `production`, base `nemesis_cuba`.
- No copiar datos reales a development.
- No cambiar la rama por defecto ni borrar ramas sin revisión.
- Las migraciones deben probarse primero en una rama temporal de Neon y después integrarse mediante archivos SQL versionados.

### Conexiones y secretos

Las URLs pooled y directas fueron generadas y comprobadas, pero **no se guardaron en el repositorio ni se imprimieron en documentación**. Las contraseñas son secretos.

- `DATABASE_URL`: conexión pooled para tráfico normal de la aplicación.
- `DATABASE_URL_DIRECT`: conexión directa para migraciones y tareas administrativas que requieran sesión.
- Guardar los valores reales únicamente en `.env` local (ignorado por Git) o en el gestor de secretos del entorno de ejecución.
- Nunca poner valores reales en `.env.example`, commits, PR, logs, artefactos o código del frontend.
- No exponer ninguna URL de PostgreSQL en variables `VITE_*` ni en el bundle web.

El archivo `.env.example` contiene placeholders y los identificadores públicos no secretos del proyecto. La validación actual de `services/api/src/env.ts` todavía solo consume `NODE_ENV` y `PORT`; la conexión PostgreSQL se implementará en la fase backend que incorpore el driver y el módulo de persistencia.

### Esquema de juego

La base de datos está creada, pero se deja sin tablas de dominio deliberadamente. El registro `db/migrations/README.md` establece que la primera migración de dominio pertenece a la Fase B. No inventar tablas de jugadores, saldos, personajes, mercado o inventario antes de revisar los contratos canónicos y el registro de parámetros. La primera migración deberá tener pruebas de integración, rollback documentado y estrategia expand/contract.

## 2. Cloudflare — cuenta verificada, GitHub pendiente

La cuenta Cloudflare autenticada corresponde al propietario. El identificador de cuenta detectado es `4dad7308937496365a99b7bb6706860b`.

Se comprobó que no hay proyectos Pages existentes. Se intentó registrar el repositorio privado mediante la API oficial de Workers Builds, pero Cloudflare devolvió HTTP 404 con el mensaje:

> This project is disconnected from your Git account.

Esto significa que la cuenta Cloudflare todavía no tiene autorizada/conectada la GitHub App para acceder a `Lean031110/NEMESIS_Cuba`. La conexión **no está completada** y no se afirma que exista un Worker, build, preview o URL pública.

### Acción requerida del propietario

1. Abrir Cloudflare Dashboard → **Workers & Pages** → **Builds** / **Connect Git repository**.
2. Instalar y autorizar la GitHub App de Cloudflare en GitHub.
3. Conceder acceso solo al repositorio privado `Lean031110/NEMESIS_Cuba` (mínimo privilegio), no a todos los repositorios.
4. Volver a conectar el repositorio desde Cloudflare.
5. Confirmar que Cloudflare ve la rama y el repositorio antes de crear el Worker Build.

No basta con que la cuenta Cloudflare y el conector GitHub de ChatGPT estén autenticados: la GitHub App de Cloudflare es una autorización independiente.

## 3. Despliegue previsto

La decisión del proyecto es **Cloudflare Workers Builds + Workers Static Assets + Worker Previews** para el frontend web. El backend persistente Node.js/Fastify, el scheduler y WebSocket se despliegan por separado; Neon aloja PostgreSQL.

El frontend actual de `apps/web` es un shell de Fase A, no la primera versión jugable. Por eso:

- No se creó ni publicó un Worker con el shell placeholder.
- No se activó una rama productiva de despliegue.
- No se conectaron dominios públicos.
- No se configuraron secretos de runtime en Cloudflare.
- No se expuso la base de datos al cliente web.
- No se desplegó el backend ni se activaron cuentas reales.

Cuando exista el primer vertical slice y el propietario apruebe su publicación, configurar Workers Builds con:
- Repositorio: `Lean031110/NEMESIS_Cuba`.
- Raíz: `/` (monorepo).
- Node: 22.
- Build frontend: `npm run build` desde la raíz (compila las dependencias internas antes de `@nemesis/web`).
- Assets: `apps/web/dist`.
- Previews: ramas/PR no productivas, con datos sintéticos.
- Producción: una rama de release protegida, no `main` automáticamente sin aprobación.
- No publicar `apps/admin` hasta tener autenticación fuerte, MFA, RBAC y revisión de seguridad.

La configuración exacta de Wrangler/Worker y sus pruebas se añadirá junto con el primer despliegue, cuando el código y el output real estén listos. No crear una configuración de despliegue que pueda publicar accidentalmente el placeholder actual.

## 4. CI y permisos

La rama de preparación no puede escribir workflows de GitHub Actions si la GitHub App del agente no tiene el permiso `Workflows`. No se añadieron workflows por fuera de ese permiso. La CI deberá comprobar instalación reproducible, formato, lint, typecheck, tests, build y, cuando exista persistencia, migraciones e integración PostgreSQL.

## 5. Verificación realizada

- [x] Proyecto Neon y organización correctos.
- [x] Región y plan identificados.
- [x] Base `nemesis_cuba` creada en `production`.
- [x] Rama `development` creada desde `production`.
- [x] Base `nemesis_cuba` confirmada en ambas ramas.
- [x] Rol de aplicación limitado creado en ambas ramas.
- [x] Pooler transaction habilitado en ambos endpoints.
- [x] Connection strings generadas sin exponerlas.
- [x] Cuenta Cloudflare autenticada.
- [x] Repositorio privado identificado.
- [ ] GitHub App de Cloudflare autorizada para el repositorio.
- [ ] Worker Build conectado y Preview comprobada.
- [ ] Wrangler config/build/deploy probados con el primer vertical slice.
- [ ] Backend Fastify conectado a Neon desde un entorno de ejecución seguro.
- [ ] Migraciones de dominio implementadas y probadas.

**Estado global:** Neon está provisionado y preparado. Cloudflare está autenticado, pero su integración con GitHub está bloqueada hasta que el propietario autorice la GitHub App. La app todavía no está conectada a la base de datos desde código; esa integración corresponde a la fase backend y se hará sin exponer secretos.
