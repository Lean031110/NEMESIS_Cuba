# 65 — Auditoría de armonización del modelo provincial y roadmap de versiones

**Fecha:** 2026-12-05.  
**Rama de documentación:** `docs/provincial-institutions-and-release-roadmap`.  
**Estado:** revisión documental en curso; no es prueba de implementación productiva.

---

## 1. Objetivo

Registrar la armonización del modelo territorial e institucional aprobado en NC-098 y verificar que las fuentes de producto, economía, geografía, datos, gobierno, banca, Fase 2 y versiones utilizan la misma estructura.

La fuente de verdad es `docs/architecture/63_PROVINCIAL_GOVERNANCE_BANKING_AND_ECONOMY.md`. Los objetivos de producto por release están en `docs/planning/64_GAME_RELEASE_ROADMAP.md`.

## 2. Decisión armonizada

- Un Gobierno Central.
- 15 gobiernos provinciales y una administración territorial equivalente para Isla de la Juventud.
- Un Banco Central Némesis.
- 15 bancos provinciales y una institución bancaria territorial equivalente para Isla de la Juventud.
- Una Tesorería Nacional, 15 tesorerías provinciales y una tesorería territorial equivalente.
- Una moneda nacional CUP.
- Libros y balances bancarios/fiscales separados por institución y territorio.
- Estadísticas locales y consolidado nacional.
- Reglas territoriales configurables, versionadas y limitadas por reglas nacionales.
- Comercio, transferencias y liquidación interprovincial explícitos.

## 3. Archivos armonizados

| Documento | Cambio de armonización |
|---|---|
| `docs/02_SYSTEMS_AND_GAMEPLAY.md` | FIN-02/FIN-03/FIN-04 y GOV-01 distinguen red bancaria, BCN, tesorerías y gobierno multinivel |
| `docs/03_TECHNICAL_ARCHITECTURE.md` | Arquitectura institucional técnica; bancos provinciales, BCN y tesorerías por jurisdicción |
| `docs/04_ECONOMY_AND_STATE_AI.md` | Aclara 16 bancos territoriales, 16 tesorerías subnacionales, Gobierno Central único y BCN único |
| `docs/05_WORLD_MAP_AND_PROVINCES.md` | Define las 16 jurisdicciones subnacionales y servicios bancarios/administrativos territoriales |
| `docs/12_DOMAIN_MODEL.md` | Añade instituciones, libros, ámbito territorial, presupuestos y políticas versionadas |
| `docs/13_EXPANSION_MASTER_BLUEPRINT.md` | Incorpora el aislamiento lógico, las relaciones económicas y la dependencia del modelo territorial |
| `docs/35_INTEGRATED_DOCS_AUDIT_AND_RELEASE_GATES_2026-12-02.md` | Aclara que su descripción institucional anterior era abreviada y queda supersedida por NC-098 |
| `docs/29_MISSIONS_EVENTS_SURVEYS_AND_ELECTIONS_2026-12-02.md` | El gobierno provincial deja de ser opcional como institución; el método de selección de autoridades queda pendiente |
| `docs/economy/37_NEMESIS_BANK_SAVINGS_AND_PLAYER_LOANS.md` | Némesis Bank se define como red de 16 instituciones con libros separados |
| `docs/planning/PHASE2_IDENTITY_AND_LEDGER_PLAN.md` | El esquema conceptual de Fase 2 vincula institución, territorio y libro con restricciones compuestas |
| `docs/reviews/61_PHASE2_ACCOUNTING_AND_IDENTITY_REVIEW.md` | Se incorpora requisito de aislamiento multiinstitución y conciliación interbancaria |
| `docs/DECISION_LOG.md` | Registra NC-098 como arquitectura aprobada; implementación pendiente |
| `MASTER_PROMPT.md` | Actualiza el modelo económico nacional/provincial y obliga a leer docs 63/64/65 |
| `AGENT_GUIDE.md` | Añade instrucciones vinculantes para agentes antes de tocar economía y banca |
| `docs/09_ROADMAP_AND_ACCEPTANCE.md` | Distingue fases técnicas del objetivo de cada release y remite al doc 64 |
| `docs/implementation/48_IMPLEMENTATION_BASELINE_AND_DECISIONS_2026-12-02.md` | Actualiza el baseline técnico y ordena diseñar multiinstitución desde el ledger inicial |
| `docs/implementation/49_AGENT_IMPLEMENTATION_PROMPT.md` | Añade instrucciones para el agente sobre bancos, gobiernos y libros territoriales |
| `docs/README.md` | Registra las fuentes canónicas 63/64/65 y la precedencia |
| `MASTER_PROMPT.md` | Instruye al agente a seguir el modelo de provincias, bancos y libros segregados |

## 4. Contradicciones previas detectadas y resolución

| Hallazgo previo | Resolución |
|---|---|
| Némesis Bank se describía como una sola institución sin balances territoriales | Némesis Bank es una red de 16 instituciones territoriales, cada una con libro propio |
| El gobierno provincial se describía como coordinación futura y opcional | La institución existe como decisión; su activación jugable sigue faseada |
| Isla de la Juventud podía confundirse con una provincia | Se mantiene como municipio especial con instituciones equivalentes de tipo territorial |
| Tesorería aparecía como una sola entidad estatal | Se separa Tesorería Nacional de tesorerías provinciales/territorial |
| El plan de Fase 2 usaba `entity='bank'` sin territorio/libro | Se exige `institution_id`, `ledger_book_id` y `territory_id` |
| CUP podía interpretarse como una moneda independiente por región | CUP es una sola moneda nacional; lo separado son libros, balances, presupuestos y estadísticas |
| Las reglas locales podían afectar datos de otra región | Se exige scope, versionado, límites nacionales y efectos cruzados explícitos |
| “Todo separado” podía interpretarse como 16 bases de datos | Se mantiene una infraestructura PostgreSQL compartida con aislamiento lógico |

## 5. Principios técnicos que deben probarse antes de producción

1. Una institución provincial no puede consultar/escribir los libros de otra.
2. Una tesorería no puede usar cuentas de un banco ni viceversa.
3. Una transferencia interbancaria cuadra ambos libros y su liquidación en el BCN.
4. La suma nacional se reconstruye desde libros territoriales sin duplicar depósitos ni presupuesto.
5. Los agregados nacionales no exponen PII ni saldos de personas.
6. Cambiar una política provincial no muta otra provincia.
7. Un override nacional se aplica de forma versionada y explícita.
8. Cambios de regla no alteran operaciones históricas confirmadas.
9. El fallo de un módulo territorial no corrompe otros libros.
10. Las estadísticas por territorio y país son reproducibles para una misma versión de reglas.

## 5.1 Reconciliación de IDs NC

Los rangos NC-082 a NC-097 permanecen asignados conforme a la reconciliación documental de la rama `governance/nc-reconciliation`; no se renumeran ni se reutilizan. NC-098 es la siguiente decisión añadida y está registrada en `docs/DECISION_LOG.md`. Las lagunas en la lista de filas del DECISION_LOG de esta rama no implican que esos rangos estén disponibles.

## 6. Límites y pendientes

- El diseño está especificado; no hay instituciones bancarias o gobiernos provinciales productivos por el hecho de documentarlos.
- El método de selección de gobernadores y presidente nacional queda pendiente.
- Las competencias concretas, bandas tributarias, límites de liquidez, tasas y demás parámetros requieren aprobación y simulación.
- La estructura exacta de las cuentas de liquidación interbancaria debe diseñarse y probarse.
- La creación de 16 instituciones en datos maestros todavía no se ha implementado.
- La implementación del ledger multiinstitución queda bloqueada hasta aprobar el runtime y el plan de Fase 2.
- No se modifican bancos reales, cuentas reales ni servicios financieros reales.

## 7. Verificación de esta entrega

**Resultado de revisión documental:** los archivos enumerados en §3 se han actualizado en esta rama y sus textos se han vuelto a leer. Las referencias principales apuntan a docs 63 y 64; NC-098 aparece una sola vez como fila de decisión en `docs/DECISION_LOG.md`. Se realizó una búsqueda de frases obsoletas sobre un único banco y gobierno provincial opcional en los documentos centrales y operativos enumerados. La verificación cubre coherencia documental, no una prueba exhaustiva de cada archivo histórico del repositorio. No declara implementación ni pruebas de runtime.

No se modifican:
- `main`.
- La rama activa de hardening.
- La PR #6.
- Migraciones SQL ni código de runtime.

Se trabaja en rama documental independiente, derivada de `hardening/runtime-pg17-evidence`. La entrega debe revisarse mediante un Draft PR dirigido a esa rama; no se integra hasta que el agente de hardening finalice y el responsable revise el solapamiento. No toca `main` ni actualiza directamente la rama del otro agente.
