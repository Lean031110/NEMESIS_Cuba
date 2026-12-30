# Instrucciones obligatorias para agentes — NÉMESIS CUBA

Antes de modificar la experiencia de `/juego`, el HUD, el shell del mundo o las aplicaciones del jugador, lee `docs/ux/UX-001_FULLSCREEN_WORLD_HUD_AND_PHONE_EXPERIENCE.md`, `docs/ux/47_GAME_INTERFACE_AND_VISUAL_SPECIFICATION.md` y `docs/18_PHONE_PWA_NOTIFICATIONS_ANNOUNCEMENTS.md`. UX-001 rige la jerarquía mundo/HUD/centro de aplicaciones, pantalla completa, orientación y composición del teléfono; los otros documentos mantienen autoridad sobre el sistema de diseño, los componentes, el catálogo de apps, accesibilidad y notificaciones. No marques SPECIFIED como implementado sin pruebas del SHA exacto.

`AGENTS.md` es la puerta de entrada y la autoridad canónica de instrucciones del repositorio. Lee después `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`, `docs/status/CURRENT_STATUS.md` y `docs/README.md`; `AGENT_GUIDE.md` desarrolla el método de ingeniería y no puede contradecir este archivo ni las decisiones vigentes. `CLAUDE.md` es solo un redirect a este documento, no una fuente duplicada. Si encuentras conflicto, prevalecen la decisión más reciente del propietario registrada en `docs/DECISION_LOG.md`, la fuente canónica del dominio y el estado demostrado por código/pruebas de `main`.

## Sistema de diseño: autoridad única

La única fuente de verdad visual del producto es `packages/design-system/`:

- `tokens.css`: colores, tipografía, espaciado, radios, sombras, bordes, capas y medidas.
- `base.css`: normalización y estilos globales compartidos.
- `components.tsx` / `index.ts`: componentes React reutilizables.
- `docs/design/DESIGN_SYSTEM.md`: contrato visual, uso y criterios de aceptación.

### Reglas no negociables

1. Antes de crear o modificar una interfaz, lee `docs/design/DESIGN_SYSTEM.md`.
2. Reutiliza los componentes existentes de `packages/design-system`; no recrees botones, tarjetas, campos, badges, encabezados, contenedores ni secciones.
3. Importa el sistema global compartido en cada aplicación. No crees otra paleta, reset, tipografía o escala de espaciado por aplicación.
4. Todos los colores, tamaños, radios, sombras, tipografías y espacios de UI deben venir de variables de `tokens.css`. Prohibidos los valores visuales arbitrarios en CSS, atributos `style` y estilos inline.
5. No crees variantes visuales locales para una misma función. Si un componente no cubre un caso real, extiende el componente compartido de forma compatible y documenta el cambio.
6. No inventes estilos por página, agente, provincia, municipio, dispositivo o módulo. Las diferencias funcionales se expresan con composición, variantes semánticas aprobadas y datos; no con diseños independientes.
7. La composición de prefabs, fachadas, viviendas y activos compartidos se rige por VIS-001 (`docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md`); la proyección y producción de pixel art del mundo se rige por VIS-002 (`docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md`). No mezcles tokens de UI con paletas internas del renderer. VIS-002 reemplaza la cámara 3/4 histórica, pero no cambia coordenadas lógicas, pathfinding, colisiones ni movimiento autoritativo.
8. No cambies la paleta ni los tokens sin actualizar la documentación, pruebas y todas las superficies consumidoras.
9. No elimines ni debilites el control automático de consistencia visual para hacer pasar una PR.
10. Ejecuta `npm run design:check` antes de entregar cualquier cambio de interfaz. CI lo ejecuta obligatoriamente.

### Excepciones acotadas

Los valores numéricos de color requeridos por el motor de juego, shaders, generación de assets o datos de simulación no son estilos de interfaz. Deben vivir en el módulo técnico correspondiente, estar justificados y no usarse para pintar controles React. Las excepciones deben ser explícitas y verificables; nunca se permiten exclusiones globales de carpetas de UI.

### Orden de trabajo

No desarrolles páginas nuevas hasta comprobar que los componentes y patrones compartidos cubren el caso. Si falta algo, propone primero una extensión al sistema compartido; no construyas una alternativa local. Toda nueva pantalla debe componerse con el mismo layout y componentes, manteniendo identidad visual y comportamiento responsive/accesible.

## Marca e identidad

- El emblema oficial aprobado es una **palma centrada con el sol detrás, sin letras ni monograma NC**. No lo sustituyas por otro concepto. Guía: `docs/design/BRAND_IDENTITY_GUIDELINES.md`.
- El PNG `brand/logos/nemesis-cuba-logo-800.png` de `main` es histórico y no representa la marca aprobada; su sustitución está pendiente en la PR #144. No copies binarios nuevos sin procedencia y licencia.
- Variantes y propuestas son conceptos, no marca oficial. No crees logotipos por provincia, módulo, evento o agente.

## Comandos de referencia

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run design:check
npm run test:design-system
npm run test:migrations
npm run test:portal
npm run test:admin
npm run test:admin-ui
npm run test:e2e
npm run docs:check
```

Los laboratorios usan PostgreSQL 17 embebido. Si falla `libpq.so.5`:

```bash
LD_LIBRARY_PATH=$PWD/tools/runtime-hardening-pg17/node_modules/@embedded-postgres/linux-x64/native/lib npm run test:e2e
```

El E2E sirve `apps/web/dist`, así que hay que ejecutar `npm run build -w @nemesis/web`
antes de probar cambios de UI.

## Arquitectura que no se debe romper

- El servidor es la autoridad. El cliente no calcula saldos, movimiento,
  permisos ni estados de publicación.
- Las cookies de sesión son `HttpOnly`; el CSRF va en una cookie legible y se
  envía por cabecera. No usar `localStorage` para sesiones.
- La administración (`/admin`) tiene tabla, cookie y MFA propios. Sus rutas,
  permisos y funciones pendientes están en
  `docs/architecture/ADMIN_OPERATIONS.md`. No reutiliza
  la sesión de jugador ni el `ADMIN_TOKEN` de economía/mundo.
- Las migraciones históricas no se reescriben. Añadir una migración nueva.
- El portal público no importa Phaser ni el mundo jugable; el motor se carga
  solo en `/juego`.
- El contenido editorial se sirve desde PostgreSQL mediante
  `/public/content/:kind`. El HTML llega saneado del servidor.

## Rutas y superficies

- Público: `/`, `/el-juego`, `/mundo`, `/novedades`, `/noticias`,
  `/anuncios`, `/anuncios/:slug`, `/eventos`, `/eventos/:slug`, `/comunidad`,
  `/comunidad/debates`, `/comunidad/debates/:slug`, `/sugerencias`,
  `/reportar`, `/estado`, `/ayuda`, `/tutoriales`, `/documentacion`,
  `/preguntas-frecuentes`, `/reglas`.
- Autenticación: `/entrar`, `/registro`, `/verificar-correo`, `/recuperar`,
  `/restablecer`.
- Onboarding: `/crear-personaje` configura el personaje existente; no crea uno
  nuevo.
- Juego: `/juego`, `/personaje`.
- Administración: `/admin` (no enlazada desde el portal público).

## Contenido y datos

- `npm run content:seed` siembra noticias, anuncios y versiones desde
  `apps/web/src/content/*` de forma idempotente. Requiere `DATABASE_URL`.
- `npm run admin:create -- <usuario> <rol>` crea el primer administrador y
  muestra el secreto TOTP una sola vez. Requiere `ADMIN_SECRET_KEY`.
- `EMAIL_VERIFICATION_REQUIRED=false` permite registro sin correo; es una
  decisión explícita. Con verificación activa y correo deshabilitado, el
  registro responde `email_unavailable`.

## Pruebas

- `tools/portal-lab/run.mjs`: portal, onboarding, comunidad, reportes,
  sugerencias, estado y estadísticas.
- `tools/admin-lab/run.mjs`: MFA, CSRF, CMS, publicación, auditoría,
  moderación de chat, canales, jugadores y seguridad administrativa.
- `tools/admin-lab/ui.mjs`: panel `/admin` en navegador real con axe, teclado y
  capturas en los cinco tamaños. Requiere `npm run build -w @nemesis/web`.
- `tools/e2e/run.mjs`: Playwright en 360×640, 390×844, 768×1024, 1280×720 y
  1366×768. Incluye axe (WCAG 2.2 AA), desbordamiento horizontal y consola.
- `artifacts/` está ignorado por git; las capturas se citan desde la última
  ejecución.

## Entorno de pruebas Free

- Arquitectura y límites: `docs/operations/TEST_ENVIRONMENT.md`.
- Pasos operativos: `docs/operations/FREE_TIER_RUNBOOK.md`.
- Borde Cloudflare: `docs/operations/CLOUDFLARE_DEPLOYMENT.md`.
- El Worker exige `NEMESIS_EDGE_SECRET` compartido con la API. Sin él, la API
  responde `403` fuera de `/health`, `/health/live` y `/ready`.
- `MIGRATION_DATABASE_URL` es obligatoria en staging/producción; el migrador no
  usa la conexión pooled.
- Render Free no puede enviar SMTP: usar `MAIL_TRANSPORT=brevo_api`.
- La cuenta sintética se prepara con `tools/test-env/create-test-account.mjs`,
  que exige `ALLOW_TEST_ACCOUNT=yes` y confirmación explícita del host.
- `npm run test:edge` valida el Worker sin desplegarlo.
- `npm run test:e2e:remote` se omite sin `E2E_BASE_URL` y usa
  `E2E_USERNAME`/`E2E_PASSWORD` cuando existen.

## Política obligatoria de assets y derechos

La licencia normativa para los assets originales creados para NÉMESIS CUBA es `LicenseRef-Nemesis-Cuba-Assets-1.0`. Antes de producir, importar, modificar o integrar arte, lee:

- `ASSET_LICENSE.md`
- `LICENSES/NEMESIS-CUBA-ASSET-LICENSE-1.0.md`
- `tools/world-content/content/assets/registry.json`
- `tools/assets-gallery/manifest.json`

Reglas obligatorias para todos los agentes y colaboradores:

1. Todo asset original nuevo creado para el proyecto debe usar `LicenseRef-Nemesis-Cuba-Assets-1.0`. La licencia permite uso y distribución comercial únicamente integrado en el videojuego oficial NÉMESIS CUBA, sus clientes web/móviles/APK, actualizaciones, servicios y materiales promocionales oficiales. No permite redistribución independiente, extracción para reutilización ni uso en otros proyectos.
2. Produce los assets originales mediante el pipeline del proyecto cuando corresponda. El generador `tools/asset-production/produce.mjs` debe escribir la licencia en el JSON de atlas, manifiesto y registro canónico. No dupliques ni inventes identificadores de licencia.
3. Cada archivo debe tener ficha de procedencia, autor/proveedor, método o herramienta, fecha, hash y evidencia suficiente de que el proyecto dispone de los derechos necesarios. Los assets no registrados no se consideran aprobados ni listos para integrar.
4. Los recursos procedentes de terceros conservan su licencia y atribución originales. Nunca cambies su licencia a la del proyecto ni declares propiedad de un recurso sin autorización. Comprueba compatibilidad con el uso comercial previsto antes de incorporarlo.
5. Para resultados de IA, registra proveedor/modelo, fecha, términos aplicables en esa fecha, prompts y referencias de entrada. No uses material de terceros como referencia de generación sin permiso. Si las condiciones no permiten comprobar el uso comercial o la procedencia, no integres el recurso.
6. Mantén los recursos nuevos en `draft`, `licenseStatus=owner-review-required`, `embeddedDistribution=true`, `standaloneRedistribution=false` y `distributionReady=false` hasta que el Titular revise y apruebe la evidencia del recurso. La aprobación (`status=approved`) exige `licenseStatus=rights-cleared`, `distributionReady=true`, `integrationStatus=integrated`, `validationStatus=validated`, `reviewedBy`, `reviewedAt` y `licenseEvidence` coherentes en manifiesto y registro. `approved` significa elegibilidad completa para distribución; los estados `prepared` y `partially-integrated` no se aprueban ni se distribuyen. La validación técnica no sustituye la evidencia de titularidad. No uses el campo obsoleto `license.redistribution`. La asignación de la licencia no equivale a una aprobación automática de titularidad.
7. No publiques packs de recursos fuente ni builds distribuibles con assets pendientes de aprobación. Las previews y pruebas internas (QA) deben distinguirse de la distribución oficial. El deploy público de staging (`deploy-cloudflare.yml`) y `npm run deploy:edge` ejecutan el gate de distribución; una preview local o de CI no es distribución pública.
8. Antes de cerrar una tarea de assets, ejecuta `node tools/assets-gallery/validate.mjs` y `node --test tools/assets-gallery/validate.test.mjs`; añade pruebas si modificas el generador, metadatos o registro. Nunca debilites el validador para hacer pasar una entrega.

## Tecnologías opcionales de navegación y efectos

Antes de incorporar o activar Recast Navigation JS, EffekseerForWeb u otra extensión gráfica/de navegación, lee `docs/architecture/OPTIONAL_GAME_TECHNOLOGY_INTEGRATIONS.md` y el inventario `docs/research/GITHUB_RESOURCES_2026-12-27.md`.

- Recast es opcional. No sustituye `findPath()` ni permite al navegador confirmar posición, ruta o llegada. El servidor sigue siendo la autoridad y la geometría debe estar validada.
- Effekseer es exclusivamente cosmético. Debe integrarse mediante un adaptador compatible con el renderer de Phaser 4, cargarse bajo demanda y tener fallback ligero.
- Ninguna de estas tecnologías entra en el bundle inicial ni se carga desde un CDN externo en tiempo de partida.
- No añadas dependencias ni archivos binarios sin fijar versión/commit, licencia, hash, actualización de lockfile, pruebas de navegador y benchmark en hardware modesto.
- No marques estas capacidades como implementadas hasta superar todos los gates del documento de integración.
