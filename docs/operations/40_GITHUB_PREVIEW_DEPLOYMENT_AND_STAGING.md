# 40 — GitHub, CI y web de pruebas automática

> **HISTORICAL_SNAPSHOT — primera revisión 2026-12-03.** Las afirmaciones sobre repositorio privado, PR #1, ausencia de workflows, Pages y ausencia de Preview URL pertenecen a esa fecha. No son el estado actual. La ruta elegida después es NC-072: Cloudflare Workers Builds + Workers Static Assets + Worker Previews; GitHub Actions mantiene CI. Consultar `docs/status/CURRENT_STATUS.md`, los workflows reales y la configuración actual del proveedor antes de ejecutar este runbook.

**Última revisión:** 2026-12-03 (America/Havana).  
**Repositorio de producción:** privado, `Lean031110/NEMESIS_Cuba`.  
**Estado verificado:** PR #1 abierta como Draft; Cloudflare no conectado; no hay Preview URL ni workflow GitHub Actions en el repositorio.

## 1. Fuente de verdad y estado actual

- El repositorio de producción es `Lean031110/NEMESIS_Cuba`; el repositorio padre `Lean031110/NEMESIS_MCA` queda como expediente histórico/prototipo y no es el destino de producción.
- La rama de Fase A es `feature/phase-a-foundation`; PR #1 apunta a `main`.
- En la comprobación del 2026-12-03, la rama tenía 14 commits por delante de `main`, sin commits por detrás. La PR estaba abierta, Draft y mergeable, pero no fusionada.
- El HEAD consultado antes de las correcciones de auditoría era `74c1094734b992171d0f7d395c94cc0bfd6bd882`; consultar GitHub para el HEAD actual, pues la rama puede avanzar.
- El monorepo usa npm workspaces. El frontend del jugador está en `apps/web`; la administración está separada en `apps/admin`.
- El shell de jugador y el shell administrativo son placeholders de Fase A. No hay mundo Phaser integrado, autenticación, DB conectada, multijugador ni backend de juego funcional.
- No hay `.github/workflows/ci.yml`, runs de CI ni Preview URL confirmadas. El status combinado consultado para el HEAD inicial devolvió una lista vacía.
- El lockfile no está comprometido y Docker Compose no ha sido probado. Estas condiciones impiden declarar Fase A como completamente verificada.

## 2. Decisión: Cloudflare Workers Builds para previews del frontend

La opción recomendada es **Cloudflare Workers Builds + Workers Static Assets + Worker Previews**. La integración oficial conecta GitHub y dispara builds al recibir pushes. Con previews habilitadas, cada rama distinta de la rama de producción genera un Worker Preview; un nuevo push a la misma rama actualiza esa preview. Para una PR de GitHub, Cloudflare puede comentar el resultado del build y la URL de preview. Esto se valida en la PR real, no se presupone por haber conectado la app.

Flujo esperado:

1. El agente sube un commit a `feature/phase-a-foundation`.
2. Cloudflare instala dependencias y compila el workspace web.
3. Workers Builds publica una preview aislada para esa rama.
4. Cloudflare devuelve el estado y la URL en la PR.
5. Un nuevo commit vuelve a compilar y actualiza la URL de la misma rama.
6. La preview sirve solo el frontend y datos demo/sintéticos; no debe conectarse a producción.

**No equivale a alojar el MMO completo gratis.** API persistente, PostgreSQL, worker de simulación, WebSocket, backups, observabilidad, correo, almacenamiento y tráfico real se calculan por separado.

Fuentes oficiales comprobadas el 2026-12-03:
- GitHub integration: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/
- Build branches y Preview Builds: https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/
- Crear/conectar Worker a Git: https://developers.cloudflare.com/workers/ci-cd/builds/
- Límites y precios de Builds: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- Static Assets y configuración SPA: https://developers.cloudflare.com/workers/static-assets/
- GitHub Actions billing: https://docs.github.com/en/actions/concepts/billing-and-usage
- Disponibilidad de GitHub Pages según plan: https://docs.github.com/en/pages/getting-started-with-github-pages

## 3. Coste de prueba y límites gratuitos

La documentación oficial de Cloudflare consultada el 2026-12-03 muestra para Workers Builds Free:

- 3.000 minutos de build al mes.
- 1 build concurrente por cuenta.
- 20 minutos de timeout por build.
- Entorno de build con 2 vCPU, 8 GB RAM y 20 GB de disco.
- Retención de build y logs durante 90 días.

La cuota corresponde a **compilar y generar previews**, no al runtime del juego. Los límites y precios pueden cambiar; volver a consultar la tabla antes de aumentar frecuencia o usuarios.

GitHub Actions: los repositorios privados tienen cómputo incluido dependiendo del plan de la cuenta y del tipo de runner. El plan del propietario no se ha verificado aquí; consultar Billing and licensing → Actions antes de activar cargas pesadas. La documentación y la página de precios pueden cambiar.

**GitHub Pages no es la ruta recomendada para este repositorio privado:** GitHub Free ofrece Pages para repositorios públicos; los planes Pro/Team/Enterprise tienen opciones para repositorios privados. La web publicada es pública en el modelo Pages habitual, por lo que no debe utilizarse para exponer previews administrativas, documentación privada o un panel sin autenticación.

## 4. Ajustes concretos del monorepo

La estructura actual determina los comandos; no reutilizar instrucciones del prototipo antiguo `app/`.

| Ajuste | Valor esperado |
|---|---|
| Repositorio | `Lean031110/NEMESIS_Cuba` |
| Directorio raíz del proyecto | raíz del monorepo (`/`) |
| Workspace del jugador | `@nemesis/web` |
| Build del jugador | `npm run build` (raíz: dependencias internas y `@nemesis/web`) |
| Salida Vite | `apps/web/dist` |
| Configuración Cloudflare | Wrangler config versionada y validada en la raíz |
| Static Assets | directorio `apps/web/dist`, con fallback SPA comprobado |
| Preview command | `npx wrangler preview` |
| Instalación actual | `npm install --no-audit --no-fund` hasta que exista lockfile |
| Instalación objetivo | `npm ci` después de generar y comprometer `package-lock.json` |
| Versión Node | Node 22, fijada por `.nvmrc` |
| API de preview | no conectada; fixtures locales explícitamente marcados como demo |

El comando de build de raíz `npm run build` compila todos los workspaces; no es necesario para una preview que solo pretende presentar `apps/web`. La configuración exacta de Wrangler, el nombre del Worker, la compatibilidad de Vite y el comando de preview deben implementarse y probarse en una rama, no improvisarse en el Dashboard.

### Aislamiento de producción

No configurar `main` como rama de despliegue productivo mientras el propietario no apruebe que cada merge publique una versión accesible. Cuando llegue el momento, usar una rama de release protegida como rama de producción de Cloudflare; las ramas de trabajo y PR permanecen como previews. Hasta entonces, no configurar un comando de despliegue productivo ni asociar dominios públicos.

### Aplicación administrativa

`apps/admin` no debe publicarse públicamente sin autenticación fuerte, MFA, RBAC y revisión de seguridad. Para pruebas visuales antes de completar ese sistema, mantenerla local o proteger la preview mediante Cloudflare Access. Nunca publicar una URL abierta del Dashboard solo porque el código aún no contiene datos reales.

## 5. Configuración desde Cloudflare (cuando se habilite)

El propietario deberá:

1. Abrir Cloudflare Dashboard → Workers & Pages → Create application → GitHub.
2. Autorizar la GitHub App únicamente para el repositorio privado `Lean031110/NEMESIS_Cuba`, no para todos los repositorios si no hace falta.
3. Crear el Worker de preview del cliente web y comprobar que el nombre coincida con el de la configuración Wrangler versionada.
4. Configurar raíz del monorepo, Node 22, instalación, build de `@nemesis/web`, salida estática y Preview command.
5. Habilitar Preview Builds para ramas no productivas.
6. Elegir una rama de release protegida como production branch antes de activar despliegues productivos. No usar `main` como producción por defecto sin una decisión explícita de publicación.
7. No cargar secretos ni credenciales reales en variables de preview. Utilizar fixtures o API de staging con datos sintéticos.
8. Crear/actualizar PR #1 y comprobar build, check/comentario y Preview URL.
9. Subir un segundo commit a la misma rama y verificar que se actualiza la misma Preview URL.
10. Abrir la preview desde Android y escritorio; verificar rutas SPA, recursos, caché, consola, navegación y fallback.
11. Mantener `apps/admin` sin publicar o protegido con Cloudflare Access hasta que pase su gate de seguridad.

La GitHub App puede recibir acceso a repositorios privados solo después de la autorización del propietario. No se afirma que Cloudflare esté conectado ni que exista una preview mientras no aparezca la ejecución y URL verificables.

## 6. GitHub Actions: CI separada del despliegue

GitHub Actions verifica el código; Cloudflare Workers Builds crea previews del frontend. No se deben confundir ambas funciones.

Workflow requerido por PR y pushes de ramas de desarrollo:

1. Checkout.
2. Configurar Node 22 mediante `.nvmrc`.
3. Instalar dependencias de forma reproducible (`npm ci` cuando exista lockfile).
4. Prettier check.
5. ESLint.
6. TypeScript typecheck de todos los workspaces.
7. Pruebas unitarias/contratos.
8. Build de los workspaces.
9. Cuando haya DB: PostgreSQL de prueba, migraciones, integración y pruebas de recuperación.
10. Cuando haya UI: E2E, accesibilidad y pruebas de seguridad.

Estado observado el 2026-12-03: la integración GitHub del agente recibió 403 al escribir `.github/workflows/` porque no dispone del permiso específico Workflows. La plantilla se conserva en `docs/operations/CI_SETUP.md`; no hay workflow activo todavía. No conceder permisos adicionales hasta decidirlo: el propietario puede crear el archivo manualmente o actualizar el permiso de la GitHub App solo para este repositorio.

## 7. Entornos y datos

| Entorno | Uso | Datos permitidos |
|---|---|---|
| Local | desarrollo individual | fixtures sintéticos |
| PR Preview | revisión de una rama | fixtures sintéticos, sin PII |
| Staging | integración API/DB/worker | datos ficticios aislados |
| Producción | juego activo | datos reales del juego |

No copiar usuarios, emails, chats, saldos, pagos, incidentes ni tokens de producción a staging. Cada entorno debe usar sus propios secretos, DB, buckets y límites.

## 8. Requisitos para marcar preview como VERIFIED

- Build de la PR termina en PASS.
- Cloudflare comenta una Preview URL y un estado real en la PR.
- Segundo push actualiza la preview de la misma rama.
- La URL no expone admin ni datos privados.
- `apps/web` compila desde el root del monorepo con la configuración documentada.
- Navegación SPA y assets funcionan en Android y escritorio.
- No aparecen secretos en el bundle, logs del navegador ni variables públicas.
- Desconexión del backend produce UI de modo demo/degradado clara; nunca simula transacciones confirmadas.
- Rollback de preview está probado.
- El resultado, SHA, URL y fecha se registran en el checklist 42.

## 9. Estado al 2026-12-03

| Elemento | Estado |
|---|---|
| Repositorio privado | VERIFIED |
| PR #1 Draft y rama feature/phase-a-foundation | VERIFIED |
| Código frontend shell | IMPLEMENTED (placeholder, no juego) |
| Cloudflare GitHub App conectada | NOT CONFIGURED |
| Worker Preview y URL | NOT TESTED / inexistente |
| GitHub Actions workflow | BLOCKED (permiso Workflows; plantilla disponible) |
| Lockfile y npm ci | BLOCKED |
| Node 22 validado en CI | NOT TESTED |
| Docker Compose | NOT TESTED |
| Backend MMO / DB funcional | NOT IMPLEMENTED |

La configuración de staging solo puede avanzar después de la configuración Wrangler/lockfile y autorización Cloudflare. El backend de producción nunca se aloja en una preview estática.
