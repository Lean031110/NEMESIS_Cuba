# 40 — GitHub, CI y web de pruebas automática

**Última comprobación:** 2026-12-02 (America/Havana).  
**Estado:** proveedor seleccionado para previews; integración todavía no configurada.  
**Aplicación disponible:** prototipo React + TypeScript + Vite en el directorio app/; no es backend MMO.

## 1. Estado real del repositorio

- Repositorio actual: Lean031110/NEMESIS_MCA, público; rama de trabajo game/nemesis-cuba-foundation-2026-12-02; PR #12 Draft, sin fusionar.
- En esta rama existe aplicación Vite compilable de prototipo local, con React, TypeScript, Canvas y Vitest.
- No hay evidencia de Cloudflare conectado, preview URL publicada, backend MMO, PostgreSQL, scheduler persistente ni WebSocket.
- GitHub Actions no devolvió ejecuciones pull_request para el HEAD consultado en la auditoría; no afirmar CI verde.
- Por NC-067, la producción se migra a un repositorio privado independiente antes de añadir backend, cuentas reales, multijugador o pagos. No conectar el repositorio público padre al hosting.

## 2. Decisión vigente: Cloudflare Workers Builds + Static Assets

Para una aplicación web nueva conectada a Git se selecciona **Cloudflare Workers Builds** como primera opción. La documentación actual de Cloudflare recomienda Workers Builds para nuevas aplicaciones Git-connected; integra GitHub, builds automáticos, checks y previews por rama/PR. React/Vite puede servirse mediante Workers Static Assets o el Cloudflare Vite plugin.

La arquitectura prevista:
- React/Vite/Phaser compila el cliente a archivos estáticos.
- Workers Static Assets entrega HTML, JS, CSS, imágenes y archivos del cliente desde la red edge de Cloudflare.
- Cada branch/PR permitido crea un Preview aislado con URL propia.
- El siguiente push a esa rama actualiza el Preview de la misma rama.
- La rama main se reserva para producción futura, pero no debe desplegar producción hasta aprobación del propietario.
- El backend autoritativo, PostgreSQL, worker de simulación y scheduler no se ejecutan dentro de la preview estática; se alojan por separado.

Fuentes oficiales consultadas el 2026-12-02:
- Workers Builds / Git integration: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/
- GitHub integration: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/
- Build branches: https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/
- Worker Previews: https://developers.cloudflare.com/workers/previews/
- Static Assets: https://developers.cloudflare.com/workers/static-assets/
- Vite plugin static assets: https://developers.cloudflare.com/workers/vite-plugin/reference/static-assets/
- Limits and pricing: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/

## 3. Plan Free de Workers Builds

La tabla oficial consultada el 2026-10-28 registra:
- 3.000 minutos de build al mes en Free.
- 1 build concurrente.
- Timeout de 20 minutos por build.
- 2 vCPU, 8 GB RAM y 20 GB de disco para el entorno de build.
- Retención de build y logs durante 90 días.

Esto cubre el pipeline de compilación y previews pequeñas. No significa que el MMO completo, API persistente, base de datos, almacenamiento, streaming de audio o tráfico de usuarios sean gratis e ilimitados. El coste runtime y del backend se calcula aparte.

## 4. Configuración del proyecto nuevo

Requiere que el propietario cree el repositorio privado independiente Lean031110/NEMESIS_CUBA y autorice Cloudflare GitHub App solo para ese repositorio.

1. Abrir Cloudflare Dashboard → Workers & Pages → Create application → conectar GitHub.
2. Seleccionar el repositorio privado del juego.
3. Configurar el directorio raíz de la app web según el monorepo real. La estructura de destino es apps/web; no asumir que se conservará la ruta app/ del prototipo.
4. Configurar instalación reproducible con lockfile y ejecutar npm ci.
5. Build command típico: npm run build.
6. Configurar el Worker para servir la carpeta de salida dist/ mediante Workers Static Assets o el Cloudflare Vite plugin.
7. Asegurar fallback de SPA para rutas del cliente.
8. Añadir un preview command que ejecute npx wrangler preview.
9. Usar Wrangler 4.135.0 o posterior para Worker Previews; fijar la versión en package.json/lockfile.
10. Definir main como production branch, pero no autorizar el deploy de producción hasta que exista aprobación expresa.
11. Activar Preview Builds para branches de trabajo/PR.
12. Configurar variables y bindings exclusivos de preview. Nunca reutilizar credenciales, buckets o bases de producción.
13. Cada preview debe apuntar a API/DB de staging con datos sintéticos. Si backend todavía no existe, la interfaz puede usar fixtures declarados como demo; no fingir sincronización de servidor.
14. Crear un PR de prueba; comprobar build, comentario/check en GitHub y Preview URL.
15. Subir un segundo commit al mismo PR; confirmar que el Preview URL de la rama muestra la versión más reciente.
16. Verificar SPA routes, recursos, caché, headers de seguridad y funcionamiento desde Android y PC.

Cloudflare requiere que el nombre del Worker del Dashboard coincida con el definido en su configuración Wrangler. El comando preview debe reportar la URL al sistema de builds. Las previews requieren configuración propia y no heredan automáticamente los secretos de producción.

## 5. Alternativa: Cloudflare Pages Git integration

Pages sigue siendo una opción válida para un frontend totalmente estático y muy sencillo. Su integración puede crear despliegues al hacer push, preview URLs para ramas y PRs del mismo repositorio y status checks.

La documentación consultada del plan Free registra 500 builds al mes, 1 concurrente y timeout de 20 minutos. Se deja como fallback si Workers Builds o el plugin Vite complican innecesariamente el despliegue estático.

Fuentes:
- https://developers.cloudflare.com/pages/configuration/git-integration/
- https://developers.cloudflare.com/pages/configuration/preview-deployments/
- https://developers.cloudflare.com/pages/platform/limits/

No conectar Pages y Workers a la vez para el mismo frontend sin una necesidad medida. Un único pipeline de preview reduce errores y trabajo duplicado.

## 6. GitHub Actions para CI

GitHub Actions es el control de calidad, independiente del proveedor de preview. En cada PR del repositorio privado ejecuta:
1. instalación reproducible;
2. formato/lint;
3. TypeScript strict typecheck;
4. unit tests;
5. contract/schema tests;
6. integration tests con PostgreSQL efímero;
7. migraciones desde base vacía y desde versión anterior;
8. análisis de dependencias, secretos y seguridad;
9. build de web, API y worker;
10. E2E Playwright de flujos críticos.

Los checks obligatorios impiden fusionar un PR rojo. No se despliega backend de producción automáticamente en cada push. Las previews usan datos sintéticos.

GitHub Actions ofrece cómputo gratuito para repositorios públicos y una cuota incluida en privados según plan y tipo de runner; medir el uso real en la cuenta. Fuente: https://docs.github.com/en/actions/concepts/billing-and-usage

## 7. Separación de entornos

| Entorno | Propósito | Datos |
|---|---|---|
| Local | Desarrollo | Fixtures sintéticos |
| Preview PR | Revisión de UI y cambios de rama | Datos ficticios/aislados |
| Staging | Integración API/DB/worker | Datos sintéticos |
| Producción | Juego en vivo | Datos reales de juego |

No copiar perfiles, correos, conversaciones, saldos ni compras reales a staging. Cada entorno tiene secretos, límites, bases de datos y recursos separados.

## 8. Backend y recursos multimedia

El backend del juego se aloja fuera del preview web: API Fastify persistente, PostgreSQL, scheduler durable y worker de simulación. Se empieza con monolito modular en un VPS/entorno de bajo coste elegido después de un benchmark de concurrencia y coste.

Assets ligeros pueden ir en el frontend/CDN. Radio y archivos largos se entregan desde almacenamiento/CDN como R2 solo después de medir límites, costes y licencias. El backend del simulador entrega metadatos y URLs/manifest de audio; no retransmite un stream distinto a cada jugador.

## 9. Criterios de aceptación

El staging se marca VERIFIED únicamente cuando:
- PR crea una preview URL accesible.
- Push posterior actualiza la misma preview de rama.
- GitHub muestra resultado de build/check.
- Build, pruebas y E2E pasan.
- Preview usa API y datos staging, nunca producción.
- No hay secretos dentro del bundle o logs del navegador.
- SPA routes, PWA shell y assets responden correctamente.
- Android y escritorio se prueban.
- Backend de staging tiene autenticación, CORS y rate limits.
- Rollback/restauración de preview se puede repetir.

Hasta demostrar todo eso el estado es SPECIFIED o IN_PROGRESS, no VERIFIED.

## 10. Estado de integración

No se ha conectado Cloudflare ni se ha creado un Preview URL en este repositorio. La integración exige acción del propietario en Cloudflare y autorización GitHub App para el nuevo repositorio privado. La investigación no significa que el proveedor esté configurado.
