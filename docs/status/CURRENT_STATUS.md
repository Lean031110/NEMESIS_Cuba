# Estado actual de NÉMESIS CUBA

**Corte documental:** 2026-12-04, America/Havana.  
**Repositorio de producción:** Lean031110/NEMESIS_Cuba (privado).  
**Rama por defecto:** main.  
**Estado general:** documentación y diseño en evolución; fundación técnica en PRs Draft; no existe juego de producción desplegado.

## 1. Estado remoto verificado

| Elemento | Estado | Observación |
|---|---|---|
| Repositorio privado | VERIFIED | Lean031110/NEMESIS_Cuba; producción no va en el repositorio público padre |
| main | BASELINE | Fuente de referencia; esta actualización no la modifica |
| PR #1 — Phase A foundation | Draft / Open | feature/phase-a-foundation; no asumir integración |
| PR #2 — visual foundation | Draft / Open | art/visual-foundation-pack-2026-12-04; assets no equivalen a UI |
| PR #4 — Economic Simulation Lab 1.1.0 | Draft / Open | feature/economy-simulation-lab; código tools/economy-lab y docs 54/55; no es runtime productivo |
| Issue #3 | Open | Portabilidad/auditoría del laboratorio y brechas |
| PR #5 — visión económica y fundación headless | Draft / Open | docs/national-economy-world-foundation → feature/economy-simulation-lab; no apunta a main |
| PR del repositorio padre | Histórico | No copiar versión 1.0.0 para sustituir el 1.1.0 privado |

Esta actualización va en rama separada para no pisar el laboratorio ni la Fase A.

## 2. Lo que existe y lo que no existe

### Documentación
- Corpus 01–57; especificación económica 56 y prompt 57 están propuestos en PR #5 Draft.
- Fuentes canónicas: README, DECISION_LOG, docs 44/45/48/49/56/57.
- Diseño 2D, identidad cubana, stack y contratos documentados.

### Código y herramientas
- tools/economy-lab está en PR #4; package.json declara versión 1.1.0.
- Doc 54 reporta 66 pruebas PASS, typecheck y campañas experimentales; en esta revisión no se reejecutaron localmente.
- Doc 54 reporta 93,33 % y 93,48 % como cobertura global en secciones distintas; cifra pendiente de reconciliación.
- Fase A tiene trabajo en PR #1; los tests locales reportados no se consideran CI verde ni integración en main sin verificación.
- El prototipo local descrito en doc 46 es referencia, no servidor autoritativo.

No declarar integrados en main el backend MMO, auth de producción, PostgreSQL operativo, WebSocket, NPC persistentes, fábricas/cadena completas, almacenes productivos, economía NPC, mercados dinámicos, comercio exterior, IA estatal runtime ni UI Phaser final. Pagos reales, recargas NEM, casino con apuestas y radio comercial permanecen apagados.

## 3. Visión económica vigente

Doc 56 define un país que funciona con cero jugadores conectados. Los jugadores participan en producción, distribución, consumo, empleo, mercados, empresas y comercio exterior.

- Inventario inicial finito y procedencia de mercancías.
- Fábricas y principales instalaciones industriales de fabricación estatales al inicio.
- Arrendamiento de instalaciones/líneas/capacidad, concesiones, cooperativas, asociaciones y adquisición progresiva.
- Almacenes industriales, agrícolas, frigoríficos, mayoristas, comerciales, personales y portuarios.
- Hogares/cohortes NPC, empleo, salarios, consumo y perfiles socioeconómicos dinámicos.
- Mercados distintos con precios por oferta/demanda, stock, costes, calidad, canal y logística.
- Comercio exterior abstracto con contratos, puertos, importaciones, exportaciones y divisas ficticias.
- CUP flexible y auditable, sin patrón oro obligatorio ni bóveda física finita; NEM/CUP-R conserva restricciones.

Los parámetros cuantitativos siguen PENDING/TEST_ONLY en doc 44.

## 4. Orden de implementación vigente

Seguir docs 48 y 57: auditoría de PRs; núcleo de ejecución y persistencia; identidad/ledger; catálogo/inventario/almacenes; fábricas/producción/propiedad; hogares/trabajo/clases; mercados/precios; logística/energía; comercio exterior; NPC/IA determinista; mundo/vida; APIs end-to-end; carga/recuperación; UI completa después.

## 5. Gates abiertos

- Reconciliar cobertura del laboratorio y ampliar branch coverage/invariantes.
- Verificar que los escenarios activan los shocks anunciados; ampliar campañas multisemilla.
- Implementar o documentar checkpoint/restore versionado con replay idéntico.
- Definir snapshots iniciales, catálogos, recetas, capacidades, salarios, consumo, precios y costes con doc 44.
- Configurar CI real y proteger main; no inferir CI verde de un informe local.
- Cerrar licencia/avisos y cadena de licencias de código/assets.
- Revisar edad, privacidad, moderación y seguridad.
- Validar datos geográficos con fuente/licencia.
- Medir rendimiento en Android modesto, navegador móvil y backend bajo carga.
- Mantener pagos, donaciones, radio comercial y azar bloqueados hasta resolver gates legales/proveedor/derechos.

## 6. Evidencia y estados

Usar SPECIFIED, IMPLEMENTED, VERIFIED, BLOCKED, DEFERRED y APPROVED_FOR_RELEASE. Un documento o PR Draft no equivale a código integrado en main. Un test reportado no equivale a test reejecutado en esta revisión. Cada criterio necesita prueba trazable y evidencia.

## 7. Documentos clave
- docs/README.md — índice y precedencia.
- docs/DECISION_LOG.md — decisiones aprobadas.
- docs/economy/56_NATIONAL_ECONOMY_AND_WORLD_SIMULATION.md — economía nacional viva.
- docs/implementation/57_FOUNDATION_ENGINES_IMPLEMENTATION_PROMPT.md — prompt operativo.
- docs/implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md — arquitectura/orden.
- docs/implementation/49_AGENT_IMPLEMENTATION_PROMPT.md — reglas generales.
- docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md — cifras y gates.
- docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md — contrato de módulos.
- docs/economy/54_ECONOMIC_SIMULATION_LAB.md y 55 — laboratorio experimental/resultados.
