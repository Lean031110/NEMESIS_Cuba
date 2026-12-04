# 50 — Auditoría final de preparación del repositorio — 2026-12-02

**Fecha de referencia:** 2026-12-02, America/Havana. Los commits pueden mostrar fecha UTC 2026-12-03.  
**Alcance:** repositorio NEMESIS_MCA, directorio games/nemesis-cuba, documentación numerada 01–50, guías de agentes, prototipo actual, checklist, interfaz y CI/deploy observables.  
**Resultado:** DOCUMENTACIÓN PREPARADA PARA INICIAR INGENIERÍA TRAS MIGRACIÓN A REPOSITORIO PRIVADO. NO ES APROBACIÓN DE PRODUCCIÓN.

## 1. Resumen ejecutivo

Se armonizaron las decisiones y documentos para iniciar el desarrollo real sin improvisación arquitectónica. Se eligió un único motor de mundo, un único stack de backend, una autoridad para la interfaz, un orden de implementación y un estándar de pruebas. Se corrigieron documentos que aún describían un repositorio sin aplicación, un motor sin decidir o una fase limitada a investigación.

La principal condición pendiente no es de diseño: es crear/autorizar el repositorio privado independiente. El código de producción no debe añadirse al repositorio público padre por su régimen PolyForm Strict. El PR #12 permanece Draft y no se fusiona.

## 2. Hallazgos documentales y correcciones

| ID | Hallazgo | Estado tras auditoría |
|---|---|---|
| DOC-01 | Índice y README contaban 44/47 documentos de forma distinta y no incluían 46–49 de forma consistente | Actualizado a inventario 01–50, incluido este informe |
| DOC-02 | Una fila de la tabla del índice contiene secuencias literales de salto de línea y rompe el registro | Detectado; corrección exacta se incluye en el último pase de verificación |
| DOC-03 | Documento 40 decía que no existía app Vite, aunque hay prototipo React/TypeScript en app/ | Reescrito con la ruta y estado reales |
| DOC-04 | Documento 26 y partes de 27 mantenían Godot primero y un benchmark de tres motores | Supersedido por NC-068: Phaser 4 para cliente web |
| DOC-05 | Arquitectura 03 todavía llamaba al stack candidato | Actualizado a Phaser 4, Fastify y PostgreSQL |
| DOC-06 | AGENT_GUIDE y MASTER_PROMPT conservaban una orden inicial de no programar | Añadida precedencia NC-067–073: producción solo en repo privado |
| DOC-07 | Guías antiguas describían el prototipo como potencial núcleo de servidor sin prueba de equivalencia | Documento 48 y prompt 49 declaran prototipo como referencia y exigen matriz KEEP/REFACTOR/REWRITE/DISCARD |
| DOC-08 | El informe de auditoría anterior decía cubrir 44 documentos y omitía 46–49 | Este informe y el índice actualizado pasan a ser la auditoría vigente |
| DOC-09 | La interfaz se distribuía en varios documentos y podía divergir | Documento 47 declarado fuente única de UI |
| DOC-10 | CI/preview se recomendaba sin reflejar app existente ni verificar ejecuciones | Documento 40 reescrito y estado real descrito a continuación |

Las decisiones NC-067–NC-073 quedan registradas en DECISION_LOG. No se borra el historial: las recomendaciones viejas quedan supersedidas, no reescritas como si nunca hubieran existido.

## 3. Decisiones de implementación cerradas

1. Repositorio de producción privado e independiente de NEMESIS_MCA.
2. Phaser 4 + TypeScript para el mundo 2D web.
3. React + TypeScript + Vite para portal, HUD DOM, teléfono, formularios y Dashboard.
4. Node.js LTS + TypeScript + Fastify + PostgreSQL; monolito modular.
5. HTTP para comandos/consultas; WebSocket autenticado para eventos y sincronización.
6. Scheduler durable y transactional outbox/inbox con PostgreSQL; no Redis/Kafka/microservicios al inicio.
7. Documento 47 como autoridad visual y funcional de UI.
8. Documento 48 como línea base técnica, reglas de dominio y orden obligatorio.
9. Documento 49 como instrucción operativa del agente.
10. Cloudflare Workers Builds + Static Assets + Worker Previews para previews estáticas después de migrar al repo privado; CI en GitHub Actions.

El motor está seleccionado. El benchmark Android/navegador sigue obligatorio como aceptación y puede reabrir la decisión solo si aporta evidencia objetiva.

## 4. Auditoría del código existente

El directorio app/ contiene un prototipo React, TypeScript, Vite y Canvas. Su alcance es una sola sesión local con datos ficticios. Se revisaron package.json y los módulos principales del prototipo.

### Hallazgos de prioridad alta antes de cualquier reutilización productiva

| Archivo | Hallazgo | Tratamiento |
|---|---|---|
| app/src/core/ledger.ts | El constructor carga snapshots sin validación completa; no garantiza IDs de transacción únicos; usa Number.isInteger y no Number.isSafeInteger; una clave idempotente repetida se rechaza en vez de devolver el recibo anterior; sin concurrencia/persistencia transaccional | Reescribir ledger de servidor, con pruebas de integridad, concurrencia y replay |
| app/src/core/persistence.ts | localStorage contiene el estado que el jugador puede editar; validación de forma/versionado limitada; no hay migración robusta ni autoridad backend | Mantener solo como guardado de demo; no migrar dinero/cuentas/contratos |
| app/src/core/sim.ts | GameWorld muta estado y calcula movimiento, reloj, nómina y viajes en el navegador; importes y tasas son constantes de prueba | Extraer reglas puras útiles; reimplementar comandos y resultado autoritativo en servidor |
| app/src/ui/WorldCanvas.tsx | requestAnimationFrame ejecuta tick(Date.now()) y move() sobre el estado de dominio local | Canvas es demo; sustituir por Phaser y comandos de servidor |
| app/src/core/geo.ts | Distrito 44×30 esquemático, coordenadas artificiales y catálogo reducido; no es geografía municipal validada | Reemplazar por datos versionados con fuente/licencia y mapa por chunks |
| app/src/core/__tests__/* | 11 pruebas unitarias documentadas sobre ledger local y simulación; no abarcan módulos online, permisos, migraciones, UI, abuso ni concurrencia | Conservar como test de referencia; crear cobertura trazable para requisitos de producción |
| app/src/ui/* | No hay evidencia de servidor, auth, PWA conectada, panel admin, redes sociales, energía, mercados o radio | Mantener el estado «no implementado» |

El prototipo utiliza dibujo Canvas geométrico y no un atlas artístico de producción. El tile art de 16×16 descrito en dirección artística es la resolución fuente de los sprites; el tamaño de celda Canvas 32 del prototipo es una unidad de dibujo/prueba, no una aprobación de atlas. El primer cliente Phaser debe fijar una escala coherente y usar nearest-neighbor.

No se declara que estas observaciones sean todos los errores posibles: es una revisión estática de los archivos accesibles en GitHub. Se debe ejecutar la suite y análisis estático en un checkout reproducible antes de aceptar cada cambio.

## 5. Pruebas y CI observados

- Documento 46 registra previamente 11 pruebas PASS y un build/typecheck correcto en su entorno.
- En esta auditoría no se pudo ejecutar de nuevo npm ci, typecheck, build o Vitest desde un checkout local del repositorio.
- La consulta GitHub Actions para el commit HEAD del PR antes de las actualizaciones devolvió cero ejecuciones asociadas al evento pull_request.
- El listado de archivos modificados del PR no mostró un workflow de NÉMESIS CUBA; no se encontró evidencia de CI verde para esta fase.
- Por tanto, el estado de esas pruebas en esta auditoría es NOT RE-RUN. No marcarlas como verificadas ahora.

Próximo paso CI: configurar workflow propio en el repositorio privado, ejecutar formato, lint, typecheck, unit, contract, integración PostgreSQL, migraciones, build y E2E. Exigir checks para PR.

## 6. Interfaz: evaluación

Documento 47 contiene 456 líneas y define portal, entrada, creación, estados de carga, HUD, escritorio/móvil, cámara, teléfono, orden y plantilla de apps, pantallas del prototipo, interacción con edificios, diálogos, notificaciones, errores, accesibilidad, rendimiento, monetización, flujos y criterios de aceptación.

**Dictamen:** suficientemente definida para comenzar a construir la UI. No existe evidencia de un Figma completo ni de capturas pixel-perfect; no se considera un bloqueo. Cada pantalla implementada debe añadir capturas reales, viewport/dispositivo, visual regression, estados loading/empty/error/offline/success y auditoría de accesibilidad.

No crear apps, botones ni operaciones fuera del catálogo y de sus permisos. «Próximamente» no debe ejecutar acciones.

## 7. Web automática de pruebas: verificación

La solución seleccionada es Cloudflare Workers Builds + Workers Static Assets + Worker Previews para el frontend estático. Cloudflare recomienda Workers Builds para nuevas aplicaciones Git-connected. La integración crea builds con push, checks/comentarios en GitHub y previews aisladas por branch/PR; el siguiente push actualiza la preview de esa rama. El plan Free consultado registra 3.000 minutos de build/mes, un build concurrente y timeout de 20 minutos.

**Estado observado:** no hay evidencia de que Workers Builds esté conectado ni de que exista una URL de preview. La integración requiere que el propietario autorice Cloudflare GitHub App para el nuevo repositorio privado. El backend persistente, PostgreSQL, scheduler y WebSocket van por separado. Se mantiene Pages como alternativa estática simple, no como primera opción para la app nueva.

GitHub Actions será CI independiente; no se sustituye por Workers Builds. GitHub Pages no se elige como hosting comercial del juego porque la política oficial excluye sitios que operen negocios, e-commerce o SaaS comerciales.

Fuentes oficiales:
- https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/
- https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
- https://developers.cloudflare.com/workers/previews/
- https://developers.cloudflare.com/workers/static-assets/
- https://docs.github.com/en/actions/concepts/billing-and-usage
- https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features#github-pages
- https://www.phaser.io/oss/docs
- https://phaser.io/download/license

## 8. Automatización diaria

Se comprobó que la tarea «Auditar NÉMESIS CUBA» existe y está activa, con horario flexible alrededor de las 19:00 de America/Havana y próxima ejecución prevista para 2026-12-03. La instrucción se actualiza para incluir documentos 46–50, revisar el prototipo y los workflows/PR actuales y mantener la auditoría documental separada del agente de programación. La automatización no puede ejecutar tareas que no hayan sido habilitadas ni sustituye una revisión técnica con evidencia.

## 9. Riesgos y gates que permanecen

| Gate | Estado | Qué lo cierra |
|---|---|---|
| Repositorio privado independiente | BLOCKED | Propietario crea/autoriza Lean031110/NEMESIS_CUBA |
| Licencia/avisos de distribución | BLOCKED | Decisión de titular y revisión de dependencias/assets |
| Backend y ledger autoritativo | NOT IMPLEMENTED | Código, migraciones y pruebas adversariales |
| Scheduler/outbox/reconnect | NOT IMPLEMENTED | Tests de caída, duplicación, replay y recovery |
| Rendimiento de Phaser | NOT TESTED | Android modesto + navegador móvil y métricas |
| Geografía municipal oficial/licenciada | PENDING SOURCE | Dataset, fuente, fecha, licencia y pruebas |
| Parámetros económicos | PENDING SIMULATION | Simulador de inflación y stress scenarios |
| NEM/Transfermóvil/donaciones | DISABLED | Proveedor/territorio/legalidad/reembolsos aprobados |
| Radio comercial | DISABLED | Derechos de composición/master/radio por territorio |
| Edad, chat, relaciones y moderación | PENDING LEGAL/OWNER | Política y salvaguardas verificadas |
| Hosting, coste y concurrencia | PENDING BENCHMARK | Load/soak, recuperación y cálculo de coste |
| CI y Cloudflare preview | NOT CONFIGURED | PR CI verde y URL preview actualizada por segundo commit |

Los gates bloquean solo la función afectada. Se puede avanzar con datos sintéticos y módulos independientes.

## 10. Orden de siguiente trabajo

1. Crear y autorizar el repositorio privado independiente.
2. Migrar corpus y avisos; proteger main; crear CI.
3. Crear monorepo con apps/web, apps/admin, services/api, services/worker, packages/domain, packages/contracts, db/migrations y tests.
4. Implementar auth/RBAC, auditoría y telemetría.
5. Implementar ledger, scheduler y outbox/inbox; probar concurrencia/replay.
6. Implementar API/WebSocket, sincronización y reconexión.
7. Implementar shell React/Phaser y un distrito pequeño.
8. Implementar mundo compartido, viviendas instanciadas y NPC.
9. Continuar por el orden completo del documento 48.

## 11. Veredicto final

La documentación ya no necesita otro ciclo de brainstorming para empezar la base de ingeniería. **Está lista para implementar la fundación técnica y los primeros vertical slices, una vez creado el repositorio privado independiente.** No está lista para activar toda la economía, recibir dinero, publicar radio comercial, operar multijugador real ni lanzar producción. Esos gates se cierran con código, simulaciones, contratos, pruebas y autorizaciones externas.

PR #12 debe continuar Draft y separado de main hasta revisar si el expediente documental debe trasladarse definitivamente al nuevo repositorio. No se han modificado main, merges ni despliegues.

## 12. Addendum de auditoría y nueva visión económica — 2026-12-04

La auditoría original conserva el estado observado en 2026-12-02. Desde entonces existe el repositorio privado Lean031110/NEMESIS_Cuba. El laboratorio económico 1.1.0 fue publicado en PR #4 (Draft); la Fase A permanece en PR #1 (Draft) y los assets visuales en PR #2 (Draft). Ninguno se considera fusionado solo por existir en remoto.

El propietario aprobó economía nacional conectada y fundación headless antes de UI. Docs 56/57 son las nuevas fuentes canónicas. Inventario finito, fábricas iniciales estatales, producción, almacenes, logística, hogares NPC, clases dinámicas, mercados diferenciados y comercio exterior abstracto forman parte de la fundación.

El laboratorio 1.1.0 es herramienta parcial TEST_ONLY, no runtime ni economía final. Doc 54 contiene una discrepancia de cobertura (93,33 % en §10 y 93,48 % en §13); regenerar antes de publicar una cifra reconciliada. Esta actualización documental no ejecutó los tests. No declarar el laboratorio ni la economía nacional VERIFIED por cifras reportadas.
