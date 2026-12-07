# Registro diario de revisión

Formato obligatorio: fecha America/Havana; branch/HEAD/PR; evidencia revisada; cambios; fuentes; checklist; decisiones reabiertas; bloqueos; siguiente paso.

## 2026-12-02 — Auditoría ampliada

- Estado: documentación F0; sin código jugable.
- Se prepara nueva especificación 36–43 y un índice por dominios.
- Deploy automático: investigado; Cloudflare Pages recomendado pero aún no conectado.
- Radio: fase futura, pendiente licencias y catálogo.
- Banca avanzada: cuentas de ahorro y préstamos especificadas; intereses y cuotas requieren simulación.
- Evidencia de implementación: ninguna para los módulos nuevos.
- Próxima revisión: contrastar todas las fuentes antiguas, armonizar DECISION_LOG/README/AGENT_GUIDE, revisar checklist y confirmar los nuevos SHA.


## 2026-12-02 — Segunda auditoría cruzada

- Se armonizarán fuentes antiguas de roadmap, blueprint, backlog y auditoría con docs 36–43.
- Se incorpora política estricta CUP-R para evitar sustitución de gastos CUP esenciales y pay-to-win indirecto.
- Se revisa separación de Némesis Bank, BCN y Tesorería.
- Se documenta Cloudflare Pages como staging futuro, no conectado por falta de repositorio independiente y app construible.
- Radio queda como función futura sujeta a derechos musicales; backend del juego no retransmitirá streams individuales.
- La automatización diaria «Auditar NÉMESIS CUBA» está creada, activa y configurada en horario flexible alrededor de las 19:00 de America/Havana; primer ciclo previsto para 2026-12-03. Aún no ha ocurrido la primera ejecución.
- No hay código ejecutable ni pruebas de comportamiento para los nuevos módulos; el estado sigue F0/SPECIFIED.


## 2026-12-02 — Registro de parámetros y contratos

- Se añadieron docs 44–45 para impedir valores inventados y estandarizar contratos de módulos.
- Checklist F0 amplía gates para parámetros y contratos.
- Revisión diaria programada; todavía no ha ocurrido la primera ejecución automática.


## 2026-12-02 — Verificación web y despliegue

- Confirmada integración GitHub de Cloudflare Pages: push a ramas despliega; PRs y ramas custom obtienen previews y status checks.
- Límites oficiales Free al 28-11-2026: 500 builds/mes, uno simultáneo, 20 min, 20.000 archivos, 25 MiB por archivo; retención 30 días y últimos 100 siempre conservados.
- Confirmado que Pages sirve frontend estático; backend del MMO debe ir aparte. No hay repo independiente ni app construible ni conexión creada.
- GitHub Pages no es adecuado como hosting gratuito para SaaS comercial. Vercel Hobby restringe uso personal/no comercial y tiene cláusula de entrenamiento de contenido; no recomendado.
- Cloudflare R2 conserva tramo gratuito Standard, sin egress, pero cuotas de almacenamiento y operaciones; medir consumo.
- Radio: WIPO explica licencias de sincronización y master-use para música en videojuegos; derechos de radio/uso público también se revisan. No integrar música comercial antes de contratos.
- Docs 44–45 añaden registro de parámetros y estándar de contratos. Ninguna cifra PENDING se puede asumir.


## 2026-12-02 — Cierre de segunda auditoría y verificación de main

- Se armonizó docs 02 para eliminar la vieja afirmación de que NEM no podía convertirse; prevalece el modelo CUP libre/NEM/CUP-R con CUP-R limitado a catálogo no competitivo.
- Se distinguieron Némesis Bank comercial, BCN monetario y Tesorería fiscal; se añadieron SOCIAL-02 y AUDIO-01 al mapa de módulos.
- Se limpió la fila duplicada de banca en docs/README.md.
- GitHub PR #12: 73 commits, 65 archivos modificados, abierto Draft; head 3168fc34305fc41b030d635f84c11fdc469db671 antes de esta actualización de estado.
- SHA de main/base: 52137de99856070a1bff44a5a3d99c097c9d4d32; verificado idéntico. Sin merge.
- Automatización diaria activa para 2026-12-03 19:00 America/Havana. Todavía no ha ejecutado su primer ciclo.
- No hay juego ejecutable, pruebas de módulos, benchmark de motor ni despliegue staging.


## 2026-12-02 — Auditoría final de preparación y decisiones cerradas

- Se verificó que la automatización diaria «Auditar NÉMESIS CUBA» existe y está activa; se actualizó su prompt para revisar docs 46–50, estado actual, PR, workflows, evidencia y no interferir con el agente programador.
- Se añadieron docs/implementation/48 (línea base técnica), 49 (prompt completo del agente) y status/50 (auditoría final).
- Se cerraron NC-067–NC-073: repositorio privado independiente; Phaser 4; React/Vite; Fastify/PostgreSQL; doc47 como UI canónica; prototipo Canvas solo referencia; Cloudflare Workers Builds previews y GitHub Actions CI; estándar de pruebas.
- Se actualizaron docs 03, 26, 27, 40, 42, README e índices; se armonizan documentos históricos en este pase.
- Inspección estática del prototipo: el estado/tiempo/movimiento se muta en cliente; localStorage es editable; el ledger no ofrece retorno de recibo idempotente completo y valida snapshots de forma insuficiente; mapa esquemático.
- Los 11 tests PASS constan en el informe previo/doc46, pero no se reejecutaron independientemente en esta auditoría. No se ejecutaron npm ci/build/typecheck/Vitest en entorno local durante este turno.
- GitHub Actions no devolvió ejecuciones pull_request para el HEAD que se consultó antes de estos cambios. No se encontró CI de NÉMESIS CUBA activa; no hay URL de Cloudflare preview ni Pages conectado.
- Documento 47 se considera suficientemente especificado para iniciar UI; faltan capturas reales, regresión visual, accesibilidad y prueba en Android por pantalla.
- main permanece intacta; PR #12 Draft, sin merge ni deploy.
- Bloqueo principal: crear y autorizar el repositorio privado independiente. Parámetros y gates de economía, pagos, edad, radio, geografía y capacidad permanecen en doc44.

## 2026-12-03 — Auditoría del titular de Fase A en el repositorio privado

- Repo confirmado: `Lean031110/NEMESIS_Cuba`, privado; rama de PR `feature/phase-a-foundation`; PR #1 abierta como Draft, base `main`; main sin modificar. Snapshot previo a este registro: HEAD `5c3c45b7cf09ff64e9230a8eb37410eb4e3a6479`. Reconsultar GitHub para el SHA actual.
- La PR estaba mergeable según GitHub, pero no había workflow CI, checks, lockfile, Docker Compose probado, branch protection verificada ni preview Cloudflare. No se fusiona.
- Corregido `readEnv` para que `required:false` sin valor no produzca error; tres tests añadidos. `@types/node` alineado a major 22 en cuatro workspaces. Estado IMPLEMENTED / NOT VERIFIED hasta ejecutar la suite en Node 22.
- Docs 40 y 43 armonizados con repo y monorepo actuales; índice y README actualizados; doc 54 registra el dictamen, riesgos, gates y secuencia de continuación; doc 53 reabre la validación y checklist 42 refleja bloqueos reales. NC-080/081 registran mantener PR Draft y usar Workers Builds para previews aisladas.
- CI_SETUP actualizado a exigir `package-lock.json` y `npm ci` antes de activar el workflow. El agente sigue sin permiso Workflows (403) y no debe intentar saltárselo.
- Entorno de esta auditoría: Node 22.16.0/npm 10.9.2; `node_modules` ausente; Docker CLI ausente; acceso al registry npm falla con `EAI_AGAIN registry.npmjs.org`. Por ello format/lint/typecheck/tests/build/Compose = NOT TESTED después de las correcciones.
- Cloudflare oficial: Workers Builds soporta integración GitHub y previews para ramas no productivas; el siguiente push actualiza la misma Preview URL; Free documenta 3.000 minutos de build/mes, 1 build concurrente y 20 minutos por build. Es cuota de build, no hosting ilimitado del MMO. GitHub Pages Free no es adecuado para alojar este repositorio privado.
- Se actualizó la automatización diaria «Auditar NÉMESIS CUBA» para leer el repo privado, PR vigente, docs 42–54, CI, previews y evidencias; conserva horario flexible diario cercano a las 19:00 America/Havana y no puede fusionar/desplegar/cambiar main.
- Decisión: mantener PR #1 Draft. Próximo paso: generar lockfile real bajo Node 22/npm 10, ejecutar suite completa y activar CI con autorización Workflows del propietario; después probar Compose, proteger main y crear preview solo tras autorización Cloudflare.
- Fuentes verificadas: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/ ; https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/ ; https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ ; https://docs.github.com/en/pages/getting-started-with-github-pages ; https://docs.github.com/en/actions/concepts/billing-and-usage .


## 2026-12-03 19:50 — Auditoría diaria del repositorio de producción

- Identidad comprobada: Lean031110/NEMESIS_Cuba, privado, default branch main, permisos admin/push/pull visibles. El repositorio padre NEMESIS_MCA no se usó como destino.
- main = 272cd91ccf95e8cad92ebba2a82280d9d3abf01a. PR #1 abierta Draft, feature/phase-a-foundation → main, HEAD ece9791b82327b32c3918d83f8c4cbc86a9cc54d; comparación: 35 ahead, 0 behind. Sin merge.
- PR #2 también abierta Draft: art/visual-foundation-pack-2026-12-04 → feature/phase-a-foundation; base ece9791b82327b32c3918d83f8c4cbc86a9cc54d; HEAD 523f25fcd44deb4418d8fb876436beee8318a660; 28 commits ahead, 0 behind; comparación lista 300 archivos. Sin reviews ni review threads en PR #1/#2.
- CI: no existe .github/workflows/ci.yml en rama Fase A; runs pull_request para HEAD de PR #1 y #2 = 0; combined statuses = 0. No se observó ejecución de CI ni checks publicados. package-lock.json ausente; npm ci imposible. No se intentó escribir workflows ni ampliar permisos.
- Docker Compose: docker-compose.yml presente (PostgreSQL 17 + API), pero NOT TESTED; este turno no tuvo un checkout ejecutable/CLI Docker. No afirmar integración API↔PostgreSQL: la API actual es solo GET /health según docs 53/54.
- Cloudflare: no se encontró evidencia de Worker, Builds, preview, URL o deployment. No se conectó ni desplegó nada.
- Documentos canónicos revisados: README, AGENT_GUIDE, MASTER_PROMPT, docs/README, DECISION_LOG, 42, 44, 45, 47, 48, 49, 51, 52, 53, 54, 50, 40 y 43; CURRENT_STATUS, DAILY_REVIEW_LOG, SOURCES, package.json, .nvmrc, package-lock.json, workflow, docker-compose y CI_SETUP.
- Contradicciones históricas: AGENT_GUIDE y MASTER_PROMPT aún contienen rama y rutas de expediente/prototipo antiguos en sus secciones iniciales; deben interpretarse con precedencia NC-067–073 y docs 48/49. No se cambió el texto histórico en este pase para evitar reescritura masiva; conviene añadir una cabecera de supersesión coordinada en un pase documental dedicado.
- PR #2: JSON catalog y QA reportan 629 assets / 0 incidencias automáticas; PR body declara 612; ASSET_PRODUCTION_STATUS declara 483 y familias que suman 507; las familias QA suman 621. Hallazgo: reconciliar catálogo/contadores y volver a generar QA antes de aceptar. La inspección estética humana y Android real siguen pendientes; no se inspeccionaron PNG en esta ejecución.
- Node: la documentación oficial mantiene Node 22 en Maintenance LTS hasta 2027-04-30; Node 26 es Active LTS desde 2026-10-28. Propuesta: terminar Fase A con Node 22 como exige el baseline y planificar una migración probada a Node 26 antes del EOL; no cambiar configuración ahora.
- Fuentes consultadas: Node Release WG (calendario vivo), nodejs.org/releases (Node 22/26/27), Phaser 4 releases (4.2.1 visible), Cloudflare Builds limits (actualizado 2026-10-28), build branches (2026-11-08), Worker Previews (2026-11-30), GitHub integration (2026-11-10), Static Assets billing (2026-11-12), W3C WCAG 2.2 (2023-10-05) y OWASP Authorization Cheat Sheet. URLs añadidas a SOURCES.md con fecha de consulta.
- Sin cambios de código, parámetros económicos, cuentas, secretos, infraestructura, permisos, main, merges ni despliegues. Cambios documentales solamente en la rama autorizada feature/phase-a-foundation.
- Siguiente acción: titular/agente con entorno Node 22/npm 10 debe generar package-lock.json real y ejecutar npm ci + format/lint/typecheck/tests/build; el titular debe activar CI mediante workflow manual/permiso autorizado. En paralelo, responsable visual debe reconciliar cifras y preparar contacto sheet para revisión humana de PR #2.

## 2026-12-05 — Auditoría completa del lote visual + emblema + NPCs §7.2 (agente de arte)

> Corrección de fechado (pasada del 2026-12-05): esta entrada se fechó originalmente
> «2026-12-06» usando el reloj UTC+8 del agente; en America/Havana (zona del titular)
> ese trabajo ocurrió el **2026-12-05**. Reescrita también su cronología: los «27 recursos
> nuevos» eran **27 registros añadidos** (25 exportaciones nuevas + los 2 SVG maestros
> ya existentes, solo pendientes de registrar), y «0 incidencias» provenía de una
> herramienta que no implementaba todas las comprobaciones que afirmaba (corregido en
> la entrada siguiente).

- Pedido del titular: auditar todo lo hecho de la PR #2 y continuar con lo que falta. Auditoría completa en `docs/art/AUDIT_COMPLETO_2026-12-05.md` (hallazgos H1-H12, inventario por lotes, pendientes priorizados).
- Rama `art/visual-foundation-pack-2026-12-04` sincronizada con el remoto: 2 commits del titular incorporados (5428658 favicon SVG, f26ffe6 BRAND.md §9). El titular ELEGIÓ emblema: casa que enmarca fachadas y vida comunitaria, sol naciente y camino compartido (petróleo #06384b, marfil #f7ecd7, naranja #f07832). Pendiente §7.1 del informe de reconstrucción: RESUELTO.
- Hallazgo H1 corregido: los 2 SVG del emblema añadidos por el titular estaban sin registrar en catálogo (`archivo_sin_registrar`); registrados como BRD-EMBLEM-MASTER-001/002.
- Hallazgo H2 corregido: cifras desfasadas en docs (629/630/600) frente al catálogo JSON; `ASSET_CATALOG.md` regenerado desde el JSON con `tools/art/gen_catalog_md.py`.
- Pasada de rasterización del emblema (BRAND.md §9): `tools/art/gen_emblema_exports.py` → **27 registros añadidos** (25 exportaciones nuevas: PNG 16-1024, monocromas marfil/petróleo, PWA 192/512 + maskable, favicon dedicado + ICO multires, hoja de contacto; y los 2 SVG maestros ya existentes registrados). Revisión VLM: favicon 2 rondas, hoja de contacto rehecha tras detectar solapes.
- NPCs del plan §7.2: médico (bata blanca + gafas + canas) y chofer (guayabera + gorra con insignia + bigote) con `tools/art/gen_muestra_npcs.py`; motor por capas extendido en `nmart_humanoid.py`. 20 recursos; prueba anti-recolor de 5 personajes PASS tras corregir la 1ª ronda VLM.
- Cronología del catálogo en esa pasada: 793 registros (tras la sincronización) + 27 = 820 + 20 (NPCs) = **840**. Estados: 559 IMPLEMENTATION_READY, 277 REVIEW_REQUIRED, 4 CONCEPT, 0 APPROVED.
- Defectos latentes corregidos con la comprobación de magenta: 24 exportaciones de vehículos con colores fuera de paleta (`export()` sin `PALV`) y la escena del interior con composición invertida — ambas regeneradas; VLM PASS. Hoja maestra de muestras ampliada a 14 paneles con escala entera.
- Documentación actualizada: QA_VISUAL_AUDIT, ASSET_PRODUCTION_STATUS (Lote 9), BRAND.md §9-10, RECONSTRUCTION_REPORT §7.1-7.2, índice docs/art/README.
- Bloqueo global sin cambios: revisión humana del titular (hoja maestra + hoja del emblema) antes de escalar producción o sustituir la vieja biblioteca; PR #2 sigue Draft sin fusionar (correcto).
- Sin cambios de código de backend/CI/infraestructura, main intacto, sin recursos de terceros.

## 2026-12-05 (tarde) — Pasada correctiva tras la segunda revisión del titular (agente de arte)

- Pedido del titular: pasada correctiva y verificable sobre la misma rama
  `art/visual-foundation-pack-2026-12-04` (PR #2, Draft, base `feature/phase-a-foundation`),
  sin tocar main, sin fusionar, sin marcar lista para revisión y sin cambiar el SVG
  maestro elegido. Verificado al comenzar: PR #2 Draft con 40 commits, HEAD consultado en
  GitHub `57eb634` (fecha de consulta 2026-12-05, America/Havana; hora del entorno
  comprobada antes de fechar: Havana 16:00 CST).
- Hora/zona horaria del entorno verificada antes de refechar documentos: UTC 21:00,
  America/Havana 2026-12-05 16:00 (CST). La pasada anterior fechó «2026-12-06» con el
  reloj UTC+8 del agente; en la zona del titular era 2026-12-05. Documentos refechados.
- **Auditoría automática reescrita (H13):** `tools/art/audit_visual.py` v2 con las 10
  comprobaciones reales que el QA afirmaba (existencia y legibilidad; dimensiones
  declaradas vs reales; integridad de atlas con `meta.size`, límites de frames y cruce con
  `frame_dimensions`/`frame_count`; 400 KB; duplicados SHA-256; IDs/rutas únicos;
  `total_recursos`; magenta; alfa por FUNCIÓN de familia con incidencia para categorías
  sin política). Evidencia por archivo en `QA_VISUAL_AUDIT_DATA.json`: rutas RELATIVAS,
  sin marcas de tiempo (reproducible), sin la ruta absoluta de la máquina del agente.
- **Pruebas nuevas:** `tools/art/test_audit_visual.py` — todas PASS. Demuestran la
  detección de: archivo inexistente, dimensión incorrecta, archivo > 400 KB, ID duplicado,
  ruta duplicada, hash duplicado, atlas inconsistente, píxel magenta, frames de catálogo
  inconsistentes (regresión de lluvia) y alias desincronizado; control sano = 0 incidencias.
- **Dimensiones de lluvia (H15):** investigado el generador: las hojas físicas son
  1440×640 (4 frames de 360×640) y 64×16 (4 frames de 16×16); los valores 192×64/32×8
  provenían de la biblioteca vieja. Esquema v2 con `dimensions` (físico),
  `frame_dimensions`, `frame_count`, `logical_dimensions`; migración reproducible
  `tools/art/migrar_catalogo_v2.py`; también relámpago 720×640 (2 frames).
- **Versionado (H14):** `tools/art/catalog_io.py` como punto único de escritura; la
  versión del inventario se deriva del hash del contenido (independiente del orden de
  ejecución de los generadores); `esquema_version` separado. Idempotencia demostrada:
  2ª ejecución de cada generador no cambia registros ni versión.
- **Alias del favicon (H17):** `brand/logos/favicon.svg` == `nemesis-cuba-emblem-selected.svg`
  declarado como alias intencional justificado (`tools/art/audit_exceptions.json`,
  `alias_de` en el registro); la auditoría lo acepta como excepción verificada y vigila
  la sincronización.
- **Registro faltante (H16):** `assets/clima/lluvia/relampago-atlas.json` detectado sin
  registrar y registrado como CLM-REL-ATLAS. **Campos heredados falsos (H18):** 1192
  campos `checks`/`real_dimensions` eliminados del catálogo (la evidencia medida vive en
  el QA data).
- **Material de revisión:** `comp-test-diferenciacion-x4.png` (escala entera 4×
  nearest-neighbor, nombres de los 5 personajes y 3 poses, sobre damero; original
  conservado) y hoja del emblema regenerada con damero de transparencia en escala y
  variantes (mitad sólida = contraste / mitad damero = transparencia). Revisión visual
  asistida: hoja del emblema PASS (4 rondas iterativas), diferenciación PASS (2 rondas).
- **Documentación reconciliada (H19/H20):** docs/README.md (enlace de PR, rama y fecha;
  sin SHAs de HEAD), AUDIT_COMPLETO refechado a 2026-12-05 con cronología verificada
  (793 → +27 = 820 → +20 = 840 → pasada correctiva = 842) y renombrado a
  `_2026-12-05.md`, QA_VISUAL_AUDIT regenerado desde la evidencia real
  (`tools/art/gen_qa_audit_md.py`), ASSET_PRODUCTION_STATUS con cifras verificadas
  (560/278/4/0), BRAND.md §9-10 unificados (exportado, pendiente de revisión visual;
  exportado ≠ integrado), REVIEW_GUIDE priorizando el emblema elegido (casa, fachadas,
  sol naciente, camino compartido; observación del camino/skyline visible; variante
  opcional nunca sustitución), DAILY_REVIEW_LOG refechado.
- **Estado final verificable:** catálogo 842 registros = 842 rutas únicas = declarado;
  44 familias; estados 560 IMPLEMENTATION_READY (listo TÉCNICAMENTE, no aprobado) /
  278 REVIEW_REQUIRED / 4 CONCEPT / 0 APPROVED. Auditoría v2: PASS, 0 incidencias.
  Pruebas: PASS. Exportado ≠ integrado documentado (apps/web/index.html sin favicon
  ni manifiesto; sin cambios en el runtime por orden del titular).
- Generadores ejecutados dos veces desde estado limpio para demostrar idempotencia
  (emblema, NPCs, escenas); catálogo Markdown y QA regenerados; hojas verificadas.
- Bloqueos que requieren decisión del titular: veredicto por familia sobre las hojas de
  contacto; ratificar el alias del favicon; decidir sobre el «camino» del emblema
  (se lee como skyline); autorizar la integración PWA tras aprobar el emblema; decidir
  qué familias continúan (guagua, motorinas, motos, bicicletas, manzana suspendidas).
- Sin cambios de backend/infraestructura/pagos/economía/producción; main intacto;
  PR #2 sigue Draft; sin nuevas familias.

## 2026-12-05 (noche) — Tercera revisión del titular: auditoría completa y material de revisión (agente de arte)

- Pedido del titular: terminar un paquete artístico técnicamente fiable y fácil de revisar,
  corrigiendo los hallazgos de su tercera revisión de la PR #2 (HEAD observado 33a0eca) sobre
  la MISMA rama `art/visual-foundation-pack-2026-12-04`. Verificado al comenzar: hora del
  entorno UTC 23:55 = America/Havana 2026-12-05 18:55 (CST); fecha de la pasada: 2026-12-05.
- **Visibilidad del repositorio (hallazgo de contexto):** GitHub devuelve el repositorio como
  PUBLIC (antes documentado como privado), rama por defecto main, PR #2 abierta Draft sin
  fusionar. El titular no confirmó si el cambio a público es intencional: NO se ha hecho push
  de ningún commit nuevo; todo queda preparado localmente en la misma rama hasta su
  confirmación. Tampoco se cambió la visibilidad, ni main, ni el estado Draft.
- **Auditoría completada (H24/H28):** SHA-256 calculado sobre los bytes de TODOS los archivos
  registrados (PNG/GIF/ICO/SVG/JSON) — antes la rama .json no calculaba hash y quedaba fuera
  de la detección de duplicados, con «duplicados: ok» afirmado sin ejecutar la comprobación.
  Ahora «ok» solo cuando se ejecutó y pasó; «na» cuando no se ejecutó (archivo ausente).
  Nueva comprobación 11: `contenido_sha256` del catálogo == hash canónico de los registros
  actuales (detecta ediciones manuales sin `catalog_io.guardar`). Pruebas nuevas: dos JSON
  idénticos en rutas distintas → `contenido_duplicado`; registro editado a mano sin hash →
  `catalogo_contenido_sha256_incorrecto`; archivo ausente deja «na». Todas PASS.
- **`catalog_io` corregido (H25/H26/H27):** `guardar()` ya no descarta cambios de metadatos
  (total, esquema_version, significado_estados): escribe comparando la serialización completa,
  sin incrementar la revisión del inventario si solo cambian metadatos; `total_recursos` se
  corrige siempre en disco; `hoy_habana()` falla explícitamente sin zoneinfo (nunca UTC
  silencioso); terminología documentada: la versión es una REVISIÓN FECHADA, el hash es el
  DETECTOR. Cinco pruebas exigidas + extras en `tools/art/test_catalog_io.py`: todas PASS.
- **Hoja 4× de personajes remaquetada (H29):** columna de texto medida dinámicamente,
  descripciones en varias líneas, lienzo dimensionado por el texto (540×990) y verificación
  automática de límites con `textbbox` (nada cortado, nada invade el damero, sin solapes) +
  `tools/art/test_gen_muestra_npcs.py` (todas PASS) + VLM PASS. Documentado: composición de
  revisión, no sprite de producción; original 72×190 conservado.
- **Hoja maestra histórica retirada (H30):** punto de entrada de la revisión =
  `hoja-maestra-muestras.png` (14 paneles = las 10 muestras del ciclo A-J); la antigua
  `hoja-maestra-revision.png` («629 recursos · lotes 1-7») marcada HISTÓRICA OBSOLETA en
  guía, catálogo y auditoría.
- **Detalle del interior (H31):** `hoja-detalle-interior.png` con los 6 muebles pedidos
  (sofá, TV antigua, mecedora, refrigerador, cocina de gas, olla de presión) a escala entera
  4×/8× y 1×, posición exacta y presencia verificada automáticamente contra la escena (6/6
  al 100 %). Correcciones mínimas documentadas de mecedora, cocina (4 quemadores + horno),
  refrigerador (crema + tirador) y olla (válvula/tapa). VLM PASS tras rondas iterativas.
- **Variantes del camino del emblema (H32):** 2 propuestas OPCIONALES separadas en
  `assets/previews/variantes-camino/` (V1 camino central en perspectiva con línea discontinua;
  V2 camino serpenteante) + hoja comparativa con el maestro a 240/48/32/16 px. El maestro NO
  se toca: el generador verifica su SHA-256 y aborta si cambió; no se regeneran las
  exportaciones oficiales. Decisión: exclusiva del titular.
- **Revisión de vehículos (H33):** `hoja-revision-vehiculos.png` — almendrón y lada con
  variantes disponibles, dimensiones, única vista top-down 3/4, sombra al 70 % y metadatos
  (pivote/caja de colisión) leídos de los meta.json reales. Sin vehículos nuevos; familias
  suspendidas siguen suspendidas; VLM PASS.
- **Fechas corregidas con trazabilidad (§7):** comentarios «2026-12-06» de
  `gen_muestra_escenas.py` y `gen_muestra_vehiculos.py` corregidos a 2026-12-05 con nota de
  por qué se corrigieron (reloj del agente vs America/Havana); el registro histórico de la
  corrección de fechas anteriores se conserva.
- **Estado final verificable:** catálogo 844 registros = 844 rutas únicas = declarado · 44
  familias · estados 560 IMPLEMENTATION_READY / 280 REVIEW_REQUIRED / 4 CONCEPT / 0 APPROVED ·
  auditoría v2 ampliada PASS con 0 incidencias y `contenido_sha256` verificado · pruebas de
  auditoría, catálogo y maquetación todas PASS · QA y catálogo .md regenerados desde la
  evidencia real.
- **Desincronización heredada (H35):** al ejecutar la sucesión completa de generadores se
  detectó que 8 archivos de arquitectura comprometidos en HEAD (piezas de balcón,
  edificio cincuentas, comp-test de fachadas) no correspondían a la salida del propio
  generador comprometido (la losa del balcón conservaba colores antiguos). Regenerados;
  sincronización código↔salidas ahora verificada con idempotencia de árbol completo.
- Commits preparados localmente (SIN push, pendiente de la confirmación de visibilidad).
  Bloqueo global sin cambios: revisión humana del titular antes de escalar producción.

## 2026-12-06 (madrugada UTC = 2026-12-05 noche America/Havana) — Sesión de consolidación del titular: verificación independiente, V3 del camino y auditoría de seguridad (agente de arte)

- Pedido del titular: consolidar y verificar la tercera correctiva desde su estado exacto
  (4 commits locales sobre 33a0eca), auditar de forma INDEPENDIENTE en entorno limpio,
  corregir el informe, preparar la variante V3 del camino, comparaciones antes/después de
  H35, auditoría de seguridad por la visibilidad pública y paquete de entrega local. Sin
  push: la visibilidad sigue sin confirmar; nada se publica.
- **Conservación verificada:** los 4 commits (219b4d63 · c70f0d33 · 0a55851 · ce3c4d9)
  tienen la genealogía correcta (padre → hijo), la rama está +4/+0 sobre origin, el árbol
  limpio, sin cambios de backend/economía/pagos/infraestructura ni de main. Se creó el
  git bundle de los 4 commits (base 33a0eca → punta ce3c4d9) con SHA-256 y prueba de
  recuperación real (fetch del bundle == ce3c4d9).
- **Auditoría independiente (entorno limpio /tmp, clon nuevo):** 18 ejecuciones exit=0 —
  3 suites de pruebas (todas PASS con detección demostrada de defectos), auditoría v2.1
  (PASS, 0 incidencias, 844/44) y los 14 generadores; dos ejecuciones completas
  consecutivas producen un árbol byte-idéntico (hash 8674a33e…). Integridad canónica del
  catálogo verificada con código INDEPENDIENTE del repo: hash recalculado ==
  contenido_sha256 (7e9369f…), 844=844, ids/rutas únicos, 0 archivos físicos ausentes.
  El maestro SVG conserva su SHA (b2b29deb…). Manifiesto SHA-256 del árbol (1027
  archivos) generado. Hallazgo documentado: regenerar hoy la documentación QA actualiza
  su línea «Regenerado:» (comportamiento esperado por fecha, no defecto de idempotencia).
- **Reconciliación del informe:** el PDF de la tercera correctiva decía «once hallazgos
  (H24–H33)» — corregido a DIEZ (H24–H33), con H34 y H35 elevando el total a DOCE. La
  clasificación de archivos recalculada con Git (33a0eca..ce3c4d9): 38 = 9 nuevos + 29
  modificados → 4 scripts nuevos + 7 modificados · 3 PNG nuevos + 11 modificados ·
  2 SVG nuevos + 1 modificado · 2 JSON de datos · 8 .md. Los documentos del repo ya eran
  correctos (AUDIT_COMPLETO §10 tiene los 12 hallazgos; ninguna cifra errónea en docs).
  La distinción 842 publicados / 844 locales queda explícita (las 2 hojas de revisión).
- **V3 del camino (petición de esta sesión):** `variante-3-camino-doble-borde.svg` +
  `gen_variante_camino_v3.py` — cinta hacia el sol con DOS BORDES PARALELOS marfil
  por dentro (iteración VLM: los bordes petróleo se fundían con los edificios), boca
  ancha en el borde inferior (entrada al barrio), corte de horizonte plano (anti-cono),
  3 marcas centrales (anti-escalera). VLM: se lee como camino, perspectiva al sol
  correcta; bordes verificados píxel a píxel. Hoja comparativa NUEVA
  `hoja-comparativa-camino-v3.png` (maestro+V1+V2+V3 a 256/48/32/16, damero/marfil/
  petróleo, maquetación textbbox): primera versión tenía el subtítulo cortado y las
  etiquetas en escalera (VLM) — corregido y re-verificado. El maestro NO se toca (SHA
  verificado por el generador); no se regeneran exportaciones. Commit d8e1a42.
- **Revisión visual de materiales existentes:** hoja 4× de personajes PASS; detalle del
  interior PASS (cocina de gas algo ambigua — documentado, sin cambio estético arbitrario);
  hoja maestra: 14 paneles confirmados por conteo objetivo de píxeles (el VLM leyó 12 —
  percepción errónea documentada); fachadas PASS. **Defecto real encontrado y corregido**
  en `hoja-revision-vehiculos.png`: la tira 1× invadía 8 px el texto de sombra (solape
  demostrable geométricamente + VLM) — tira elevada 16 px, re-verificada con recorte
  ampliado (SEPARADA), evidencia QA regenerada y sincronizada (hash nuevo, PASS).
  Commit 4794c7a. Comparaciones antes/después de las 8 piezas de H35 medidas píxel a
  píxel (1,40–14,45 % de cambio) en el paquete de entrega.
- **Auditoría de seguridad (visibilidad pública):** escaneo del árbol con detect-secrets
  1.5.0 (3 hallazgos benignos: credenciales sintéticas documentadas de docker-compose
  local + 2 hashes SHA-256 por diseño) y del historial Git COMPLETO con escáner propio
  de patrones equivalentes a gitleaks sobre los 1704 blobs únicos de todos los commits:
  0 exposiciones reales. Prueba negativa del escáner: 11/11 detectores sintéticos
  hallados. `.env.example` es plantilla sintética; el paquete de entrega tampoco
  contiene secretos (24 archivos de texto escaneados). Sin valores secretos en ningún
  informe. El estado PUBLIC del repositorio sigue SIN confirmar: nada se publica.
- Entregable local completo (bundle de 4 commits + bundle total, lista de commits/
  archivos, manifiesto SHA-256, logs con códigos de salida, informe de auditoría
  independiente, PDF corregido, comparaciones H35, hoja V3 y hojas de contacto) — ver
  informe final de la sesión. Bloqueos sin cambios: sin push, sin cambios de
  visibilidad, PR #2 Draft, 0 APPROVED, familias nuevas suspendidas.
