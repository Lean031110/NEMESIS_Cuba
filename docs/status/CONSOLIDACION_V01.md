<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:b13741500d7f30546e5f7dcd0013f5eb4ed9cefade6e057bddb7b7fd775c4a4b -->

# Consolidación v0.1 · 2026-12-20

## Actualización 2026-12-21 UTC · antes de publicar los cambios de #113

[Matriz completa de referencias y checks](inventario.json). El corte inicial de 59 ramas se conserva abajo. Ahora son 60 (incluida main) y 46 PR abiertas. La referencia añadida es #113; cambió #110. En el JSON, originalSha conserva el SHA del primer corte, sha el del segundo y candidate identifica el árbol de comparación. Las coincidencias son de contenido, no una autorización de cierre. integrationPR indica rescate parcial o propuesto, no fusión. #40 cerrada sin merge conserva la base de #41.

GitHub: [#110](https://github.com/Lean031110/NEMESIS_Cuba/pull/110) 50258ab, [P2](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/50677918424) y [E2E](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/50677918379) satisfactorios. [#113](https://github.com/Lean031110/NEMESIS_Cuba/pull/113) 1d948ba: [CI](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/50678107685), [runtime](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/50678107635) y [E2E](https://github.com/Lean031110/NEMESIS_Cuba/actions/runs/50678107598) satisfactorios. Esas ejecuciones no acreditan commits posteriores. Ambas en borrador. Sin merge. No considerar resueltos los hilos sin consultar su estado.

Orden: resolver #110 antes de reconciliar #113. #74 es base de #95, #96, #98, #100, #101 y #102; #105 de #107. No importar sus catálogos divergentes en 0032. La tabla original conserva sus dictámenes y cifras históricas.

<!-- /coderabbit-ai-generated:v1 -->

Base GitHub 092ff9b07ff0521f3ed957e8cce8c44132d99872. 59 ramas, 45 PR abiertas, sin decisión de revisión agregada en la consulta. La base sin PR es main como referencia. No cerrar una base con dependientes: #74 sostiene seis PR, #105 sostiene #107 y metabolismo sostiene #41. #104, #108 y #109 constan en el historial.

Comparación con main: commits exclusivos por lado; archivos cambiados desde el ancestro común / rutas con contenido final idéntico a main (incluidas bajas) / conflictos de git merge-tree. Fallos/total cuenta checks, incluidos omitidos; 0/0 no significa éxito. Ver detalle de archivos, SHA completos, dependencias, pruebas detectadas y enlaces de checks en el inventario JSON adjunto a la entrega. La comparación mecánica no prueba equivalencia semántica de squash. Dictamen provisional; no se ejecutó una suite separada por rama.

| Rama y SHA | PR | Base | Divergencia | Archivos | Fallos/total | Decisión |
|---|---|---|---|---|---|---|
| art/visual-foundation-pack-2026-12-04 · dd7a20eecf | — | main | +91 −299 | 978/42/42 | 0/0 | Bloqueada por derechos. |
| audit/assets-review-2026-12-11 · 4593b7346c | [#59](https://github.com/Lean031110/NEMESIS_Cuba/pull/59) | main | +6 −7 | 16/0/0 | 0/14 | Mantener inventario; sin conceder derechos de distribución. |
| coderabbit/coderabbit-review-config/6020da08 · 703291331e | [#68](https://github.com/Lean031110/NEMESIS_Cuba/pull/68) | main | +2 −6 | 1/0/0 | 0/16 | Conservar configuración hasta decidir con #94. |
| coderabbit/complete-portal-integration-validation/c23aed77 · eae9099976 | [#98](https://github.com/Lean031110/NEMESIS_Cuba/pull/98) | coderabbit/consolidacion-integral-main/49be9b23 | +178 −6 | 188/0/17 | 0/14 | QA solamente. No fusionar. |
| coderabbit/consolidacion-integral-main/49be9b23 · aa0dcb1b02 | [#74](https://github.com/Lean031110/NEMESIS_Cuba/pull/74) | main | +175 −6 | 188/0/17 | 0/18 | Bloqueada: árbol divergente de OMEGA, reconciliar SQL y workers. |
| coderabbit/review-game-and-moderation-prs/a25ae570 · d4709f1c71 | [#107](https://github.com/Lean031110/NEMESIS_Cuba/pull/107) | integration/omega-0030-49be9b23 | +11 −4 | 101/4/7 | 0/14 | Bloqueada sobre #105; separar staging, economía y cámara de prueba. |
| dependabot/github_actions/actions/checkout-7.0.1 · 01342bd4c7 | [#85](https://github.com/Lean031110/NEMESIS_Cuba/pull/85) | main | +1 −1 | 8/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/github_actions/actions/setup-node-7.2.0 · 6ad1a2f045 | [#86](https://github.com/Lean031110/NEMESIS_Cuba/pull/86) | main | +1 −1 | 8/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/github_actions/actions/upload-artifact-7.0.2 · 3fcf89b02d | [#87](https://github.com/Lean031110/NEMESIS_Cuba/pull/87) | main | +1 −1 | 5/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/npm_and_yarn/eslint-10.16.0 · 48015fe022 | [#90](https://github.com/Lean031110/NEMESIS_Cuba/pull/90) | main | +1 −3 | 2/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/npm_and_yarn/globals-17.15.0 · 69ea84258d | [#89](https://github.com/Lean031110/NEMESIS_Cuba/pull/89) | main | +1 −3 | 2/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/npm_and_yarn/jsdom-31.1.0 · c1cef8871a | [#84](https://github.com/Lean031110/NEMESIS_Cuba/pull/84) | main | +1 −3 | 2/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/npm_and_yarn/tools/economy-lab/types/node-26.6.12 · 7dea01b6bf | [#81](https://github.com/Lean031110/NEMESIS_Cuba/pull/81) | main | +1 −6 | 2/0/0 | 0/15 | Diferir prueba aislada: solo laboratorio. |
| dependabot/npm_and_yarn/tools/economy-lab/typescript-7.0.2 · 3ebb38bc7c | [#82](https://github.com/Lean031110/NEMESIS_Cuba/pull/82) | main | +1 −6 | 2/0/0 | 0/15 | Diferir prueba aislada: solo laboratorio. |
| dependabot/npm_and_yarn/vite-8.4.2 · ab7df475b6 | [#88](https://github.com/Lean031110/NEMESIS_Cuba/pull/88) | main | +1 −3 | 3/0/0 | 0/16 | Diferir prueba aislada: verificar compatibilidad Node 22 y CI. |
| dependabot/npm_and_yarn/vitest-4.1.11 · fcfd7da3a6 | [#91](https://github.com/Lean031110/NEMESIS_Cuba/pull/91) | main | +1 −3 | 17/0/0 | 0/16 | Diferir prueba aislada: elegir una versión de Vitest. |
| dependabot/npm_and_yarn/vitest-5.1.2 · 1315f104cc | [#83](https://github.com/Lean031110/NEMESIS_Cuba/pull/83) | main | +1 −3 | 17/0/0 | 0/16 | Diferir prueba aislada: elegir una versión de Vitest. |
| docs/cubita-reference-life-phone-loading · be406fa421 | — | main | +105 −1 | 75/75/0 | 0/0 | Candidata a archivo por igualdad de rutas; comprobar dependencias. |
| docs/daily-review-2026-12-06 · 682988c8f5 | [#13](https://github.com/Lean031110/NEMESIS_Cuba/pull/13) | main | +1 −295 | 1/0/1 | 0/0 | Archivar tras cotejar snapshot y dependencias. |
| docs/daily-review-2026-12-07 · 8ecc8c59ea | [#20](https://github.com/Lean031110/NEMESIS_Cuba/pull/20) | main | +1 −294 | 1/0/0 | 0/0 | Archivar tras cotejar snapshot y dependencias. |
| docs/national-economy-world-foundation · a51e317b3d | [#5](https://github.com/Lean031110/NEMESIS_Cuba/pull/5) | feature/economy-simulation-lab | +69 −299 | 128/53/49 | 0/0 | Contrastar visión nacional con OMEGA II antes de archivar. |
| docs/provincial-institutions-and-release-roadmap · c0f453b677 | — | main | +102 −299 | 147/52/78 | 0/0 | Conservar diferencias para revisión manual; no borrar. |
| docs/reconcile-main-head-2026-12-18 · d1893de431 | [#111](https://github.com/Lean031110/NEMESIS_Cuba/pull/111) | main | +4 −0 | 3/0/0 | 0/17 | Rescate: README raíz, índice y estado; la descripción de una línea omite dos archivos. |
| feat/asset-pack-integration-2026-12-12 · 37552b4767 | [#64](https://github.com/Lean031110/NEMESIS_Cuba/pull/64) | main | +6 −118 | 361/0/5 | 0/12 | Bloqueada por derechos. No importar recursos. |
| feat/econ-politicas-test-only-49be9b23 · aa38933462 | [#93](https://github.com/Lean031110/NEMESIS_Cuba/pull/93) | main | +3 −6 | 6/0/0 | 0/17 | Experimental TEST_ONLY; sin efectos productivos. |
| feat/global-connectivity-offline-ux · 9acb8cae9e | [#112](https://github.com/Lean031110/NEMESIS_Cuba/pull/112) | main | +1 −0 | 29/0/0 | 1/18 | Rescate: monitor, bloqueo y recarga de vistas económicas. CI de origen falla en navegador. |
| feat/kernel-delivery-schema · dcb45f9149 | [#26](https://github.com/Lean031110/NEMESIS_Cuba/pull/26) | feature/world-kernel-foundation | +84 −299 | 148/58/85 | 0/0 | Archivar propuesta: colisión 0003, conservar runtime_events. |
| feat/kernel-entregas-runtime-49be9b23 · ef0a90f7ac | [#80](https://github.com/Lean031110/NEMESIS_Cuba/pull/80) | main | +4 −6 | 5/0/0 | 0/17 | Experimental: falta consumidor operativo. No duplicar outbox. |
| feat/motor-geografico-sin-datos-49be9b23 · 547367d36b | [#79](https://github.com/Lean031110/NEMESIS_Cuba/pull/79) | main | +7 −6 | 26/0/0 | 0/17 | Rescate: motor sin datos en world-content. Falta conectar sus bundles al juego. |
| feat/movement-destination-camera · 0dd66b8eaf | — | main | +9 −50 | 16/0/9 | 0/0 | Histórica; conservar pruebas exclusivas y contrastar cámara con v2. |
| feat/movement-destination-camera-v2 · ee591ed154 | [#110](https://github.com/Lean031110/NEMESIS_Cuba/pull/110) | main | +7 −0 | 26/0/0 | 0/18 | Rescate: ruta 0031, cámara y pruebas. Pendiente dispositivo físico. |
| feat/national-geography-foundation · a2c7c4d84d | [#75](https://github.com/Lean031110/NEMESIS_Cuba/pull/75) | main | +3 −6 | 47/0/1 | 0/19 | Bloqueada: distribución ODbL y cobertura sin certificar. Sin importar piloto. |
| feat/npc-propuestas-49be9b23 · 033871e2e3 | [#92](https://github.com/Lean031110/NEMESIS_Cuba/pull/92) | main | +4 −6 | 4/0/0 | 0/17 | Experimental TEST_ONLY; sin efectos productivos. |
| feat/p1-api-migrations-worker · ce118080a8 | — | main | +106 −299 | 158/73/81 | 0/0 | Conservar diferencias para revisión manual; no borrar. |
| feature/economy-simulation-lab · 92695e219d | [#4](https://github.com/Lean031110/NEMESIS_Cuba/pull/4) | main | +2 −299 | 97/53/41 | 0/0 | Conservar laboratorio aislado y base de #5. |
| feature/metabolism-nutrition · b3a3e51508 | — | main | +5 −224 | 55/0/10 | 0/0 | Base de #41; no incorporar pausas ni numeración antigua. |
| feature/mission-windows-tutorial · 9b49f57f44 | [#41](https://github.com/Lean031110/NEMESIS_Cuba/pull/41) | feature/metabolism-nutrition | +6 −224 | 67/0/10 | 0/12 | Rescate: ventanas 0032, recibos, catálogo y API. No copiar 0026. |
| feature/phase-6-npc-ai · 7f4d21592e | — | main | +2 −221 | 27/0/3 | 0/0 | Conservar diferencias para revisión manual; no borrar. |
| feature/ui-002-notification-queue-management · 0da9d924d8 | [#14](https://github.com/Lean031110/NEMESIS_Cuba/pull/14) | feature/web-visual-notifications | +50 −299 | 97/49/42 | 0/18 | Conservar para contraste de cola; un único NotificationProvider en App.tsx. |
| feature/web-visual-notifications · df38430824 | — | main | +44 −299 | 94/44/45 | 0/0 | Conservar diferencias para revisión manual; no borrar. |
| feature/world-content-registry · e2b5ee83e0 | [#37](https://github.com/Lean031110/NEMESIS_Cuba/pull/37) | main | +2 −276 | 70/24/5 | 0/12 | Conservar como referencia del registro v2 existente; evitar dos registros. |
| feature/world-kernel-foundation · c617e13d05 | — | main | +84 −299 | 151/56/87 | 0/0 | Conservar diferencias para revisión manual; no borrar. |
| fix/acceso-movil-49be9b23 · ff810bf31a | [#99](https://github.com/Lean031110/NEMESIS_Cuba/pull/99) | main | +2 −6 | 3/2/0 | 0/17 | Formulario y layout idénticos a main. Revisar diferencia documental. |
| fix/relevo-ticks-49be9b23 · 5ace6f51c0 | [#100](https://github.com/Lean031110/NEMESIS_Cuba/pull/100) | coderabbit/consolidacion-integral-main/49be9b23 | +176 −6 | 188/0/17 | 0/14 | Bloqueada: conciliar claves ocupadas y catálogo 0027. |
| fix/telefono-accesible-49be9b23 · 4e4e896180 | [#102](https://github.com/Lean031110/NEMESIS_Cuba/pull/102) | coderabbit/consolidacion-integral-main/49be9b23 | +176 −6 | 190/1/17 | 0/14 | Contraste ya idéntico; región de misiones y foco presentes en main. |
| fix/worker-cobertura-utc-49be9b23 · 743f68b831 | [#96](https://github.com/Lean031110/NEMESIS_Cuba/pull/96) | coderabbit/consolidacion-integral-main/49be9b23 | +175 −6 | 184/0/17 | 0/14 | Bloqueada: probar períodos ausentes, no solo trabajos existentes. |
| fix/worker-reintento-tick-49be9b23 · 0483739251 | [#95](https://github.com/Lean031110/NEMESIS_Cuba/pull/95) | coderabbit/consolidacion-integral-main/49be9b23 | +173 −6 | 183/0/17 | 0/14 | Bloqueada: reintento en memoria no prueba recuperación tras caída. |
| freebuff/da16c4b7011b6c548b26bcc8 · 959d37f491 | — | main | +1 −4 | 28/0/4 | 0/0 | Rescate conceptual del máximo temporal con ancla de 0007. Su 0031 colisiona. |
| integrate/40-metabolism · 809b587a47 | [#65](https://github.com/Lean031110/NEMESIS_Cuba/pull/65) | main | +125 −7 | 134/0/6 | 0/29 | Parcial vía #41: alimentación. Descartar compensación de tiempo. Instituciones pendientes. |
| integrate/engineering-close-2026-12-17 · 9ed7115761 | — | main | +4 −4 | 20/13/4 | 0/0 | Cotejar remanentes con squash #104 y #109. No operar staging. |
| integrate/staging-reconciliation-2026-12-18 · 0b37ce3f6f | — | main | +9 −2 | 19/16/1 | 0/0 | Cotejar remanentes con squash #104 y #109. No operar staging. |
| integration/legacy-branches-salvage · fc936841cf | — | main | +2 −3 | 422/422/0 | 0/0 | Candidata a archivo por igualdad de rutas; comprobar dependencias. |
| integration/omega-0030-49be9b23 · 97d7c3e7e7 | [#105](https://github.com/Lean031110/NEMESIS_Cuba/pull/105) | main | +8 −4 | 88/4/6 | 0/18 | Bloqueada: árbol divergente de OMEGA, reconciliar SQL y workers. |
| main · 092ff9b07f | — | main | +0 −0 | 0/0/0 | 0/0 | Base |
| maintenance/audit-2026-12-10 · c8ef5db132 | [#52](https://github.com/Lean031110/NEMESIS_Cuba/pull/52) | main | +2 −197 | 8/0/3 | 0/12 | Archivar tras cotejar snapshot y dependencias. |
| maintenance/docs-truth-2026-12-10 · 5365705a1a | [#53](https://github.com/Lean031110/NEMESIS_Cuba/pull/53) | maintenance/audit-2026-12-10 | +10 −197 | 52/0/36 | 0/12 | Archivar tras cotejar snapshot y dependencias. |
| maintenance/m4b-governance-2026-12-10 · f6a66a2732 | [#55](https://github.com/Lean031110/NEMESIS_Cuba/pull/55) | main | +7 −6 | 7/0/0 | 0/18 | Revisar propietarios y permisos de workflows por separado. |
| qa/ensayo-conjunto-49be9b23 · a1ae5ffa46 | [#101](https://github.com/Lean031110/NEMESIS_Cuba/pull/101) | coderabbit/consolidacion-integral-main/49be9b23 | +179 −6 | 192/3/17 | 0/14 | QA solamente. No fusionar. |
| test/revision-es-49be9b23 · c49e90dc26 | [#94](https://github.com/Lean031110/NEMESIS_Cuba/pull/94) | coderabbit/coderabbit-review-config/6020da08 | +6 −6 | 2/0/0 | 0/15 | QA solamente. No fusionar. |
