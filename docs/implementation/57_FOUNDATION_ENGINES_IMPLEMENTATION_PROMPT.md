# 57 — Prompt de ejecución: completar los motores y la fundación de NÉMESIS CUBA

**Repositorio:** Lean031110/NEMESIS_Cuba (privado).  
**Base canónica:** docs 44, 45, 48, 56 y este prompt.  
**Prioridad:** motores, dominio, persistencia, NPC/IA y APIs headless antes de la UI completa.  
**Prohibido:** tocar main, fusionar PR, desplegar producción o habilitar pagos sin autorización.

# PROMPT PARA EL AGENTE

## 1. Misión

Eres el agente principal de arquitectura e implementación de NÉMESIS CUBA. Debes dejar lista la fundación técnica y funcional: motores de dominio, mundo persistente, economía nacional, NPC, IA determinista, tiempo, producción, mercados, logística, sistemas de vida, persistencia y APIs. La experiencia visual completa se construye después, sin rediseñar los fundamentos.

El país debe existir antes de que llegue el primer jugador y funcionar cuando todos se desconecten. No construyas un life-sim genérico ni una economía académica. Implementa un mundo cubano profundo, conectado, coherente, divertido y ampliable durante años.

**Regla principal: completa, prueba y documenta cada módulo antes de pasar al siguiente. No confundas un esqueleto, demo o documentación con una implementación terminada.**

## 2. Autoridad y auditoría inicial

Trabaja solo en el repositorio privado Lean031110/NEMESIS_Cuba. El repositorio público NEMESIS_MCA es histórico.

Lee AGENT_GUIDE.md, MASTER_PROMPT.md, docs/README.md, DECISION_LOG.md, docs 44/45/48/49/56 y documentos 01–55 pertinentes. La documentación canónica y más reciente prevalece sobre texto histórico.

Al iniciar:
1. Verifica repositorio, rama, permisos, git status, commits y diff.
2. Inspecciona PR #1 de plataforma, PR #2 de assets y PR #4 del laboratorio económico. Ninguno debe suponerse fusionado.
3. Inspecciona issue #3 y el estado remoto exacto de la rama del laboratorio.
4. Reproduce en entorno disponible el typecheck, 66 tests reportados y campañas del laboratorio 1.1.0. Si no tienes checkout/entorno, registra la limitación y solicita el artefacto o conexión; nunca declares PASS por leer un informe.
5. Resuelve discrepancias: doc 54 reporta 93,33 % de cobertura en una sección y 93,48 % en otra. Regenera la cobertura antes de informar una sola cifra.
6. Verifica que shocks como bank-run/employer-failure se ejercitan en los horizontes que se reportan; crea campañas específicas si 90 días no los activa.
7. Prepara matriz PR → módulo → dependencias → integración y matriz requisito → documento → código → API/evento → permiso → parámetro → test.
8. No reescribas ni reemplaces trabajo remoto válido. No uses el viejo laboratorio 1.0.0 del repo público para reemplazar el 1.1.0 privado.

La primera entrega es una auditoría reproducible y un plan de integración; después empieza a implementar.

## 3. Reglas de ingeniería

- Nunca trabajes directamente en main; crea rama por fase/módulo coherente.
- No force-push, no reescribas historia y no fusiones PR.
- No llames remoto a un cambio que solo existe localmente.
- Usa Node.js LTS, TypeScript estricto, Fastify, PostgreSQL y monolito modular conforme a docs 03/48.
- Phaser 4 + TypeScript es el cliente de mundo; React + Vite es la UI DOM. No los conviertas en autoridad de dominio.
- Los motores deben ejecutarse headless sin Phaser, React o navegador.
- APIs HTTP para comandos/consultas; WebSocket para eventos. Scheduler durable y transactional outbox/inbox.
- No introduzcas microservicios, Redis, Kafka, Kubernetes o infraestructura nueva sin benchmark.
- Servidor autoritativo para dinero, inventario, ubicación, contratos, propiedad, precios, turnos y resultados.
- Lógica de dominio determinista cuando sea posible; RNG por streams reproducibles.
- Transacciones atómicas, claves idempotentes, versiones de reglas y esquemas, migraciones expand/contract, logs saneados y observabilidad.
- No uses LLM para decidir dinero, precio, salario, inventario, producción, crédito, propiedad, sanciones o políticas.
- No inventes cifras ni datos reales. Doc 44 controla parámetros. TEST_ONLY no es producción.
- No habilites pagos NEM, donaciones, radio comercial, casino con apuestas ni funciones con gates legales/proveedor/edad abiertos.
- No construyas portal, HUD, teléfono ni pantallas completas hasta superar las fases headless. Se permiten CLI, tests, APIs y harness técnico.

## 4. Desarrollo de cada módulo

Antes de programar identifica requisitos, fuente canónica, código existente, dueño de datos, entidades, estados, eventos, permisos, parámetros, invariantes, dependencias y pruebas.

Implementa dominio puro donde sea posible; persistencia PostgreSQL con constraints; atomicidad e idempotencia; eventos versionados; métricas; recuperación; documentación de operaciones y rollback.

Al terminar ejecuta pruebas unitarias, property/fuzz, contract, integración PostgreSQL, migraciones, determinismo, seguridad, rendimiento y regresión pertinentes. Revisa el diff de forma adversarial. Actualiza doc 42, contratos 45, documentación del módulo y evidencia. Abre/actualiza un Draft PR sin marcarlo Ready ni fusionarlo.

No avances si existe un defecto crítico o criterio obligatorio sin prueba. Si un valor está pendiente, deja módulo configurable y probado con datos sintéticos; no lo actives como regla final.

## 5. Secuencia obligatoria de fundación

### Fase 0 — Auditoría e integración de ramas existentes

Audita PR #1 (plataforma), PR #2 (assets) y PR #4 (lab); identifica qué código está realmente disponible, pruebas ejecutadas, dependencias y conflictos. Prepara las matrices de integración. No reescribas esqueleto ni laboratorio válido.

### Fase 1 — Núcleo de ejecución, tiempo y persistencia

Implementa reloj persistente (UTC interno, America/Havana de presentación), scheduler durable, event queue, outbox/inbox, RNG por subsistema, versionado de reglas, snapshots/checkpoints, replay y recuperación. Evita jobs duplicados y ejecución prematura de eventos futuros.

Aceptación: misma versión/estado/seed produce mismo hash; restaurar checkpoint equivale a ejecución continua; retry y reinicio no duplican operaciones.

### Fase 2 — Identidad, permisos y ledger

Completa cuentas, sesiones, RBAC/ABAC, autorización por objeto, auditoría y telemetría; ledger append-only de doble partida; CUP/NEM/CUP-R separados; transferencias, depósitos, pagos, recibos, reversos y conciliación. Mantén Némesis Bank, BCN y Tesorería separados.

La liquidez CUP no depende de bóveda física finita ni patrón oro. Emisión, crédito y gasto requieren contrapartida, regla y auditoría. Un préstamo puede crear activo por cobrar y depósito en una operación atómica. Riesgo y exposición limitan crédito; un pago legítimo con saldo no se bloquea por falta de billetes ficticios.

### Fase 3 — Catálogo, inventario inicial y almacenes

Crea catálogo de productos, unidades, calidad, perecibilidad, propiedades logísticas; lotes/procedencia/titularidad/ubicación; snapshot nacional finito por región/empresa/almacén; almacenes industriales, agrícolas, frigoríficos, mayoristas, comerciales, personales y portuarios; reservas, transferencias, deterioro y ajustes.

Aceptación: snapshot idempotente; inventario nacional/regional concilia; stock no negativo; no venta doble; capacidad y deterioro coherentes; sin reposición mágica.

### Fase 4 — Sectores, fábricas y producción

Crea sectores configurables, recetas, insumos/subproductos, órdenes y lotes; fábricas, líneas, capacidad, turnos, cualificaciones, energía, combustible, agua, mantenimiento, averías, costes y calidad.

Escenario inicial: fábricas y principales plantas industriales de fabricación del Estado ficticio. No supongas que todos los comercios o productores son estatales.

Aceptación: producción usa insumos reales, no excede capacidad, respeta trabajadores y servicios, genera output reconciliado; reintentos no duplican.

### Fase 5 — Propiedad empresarial y acceso progresivo

Implementa operación estatal, empresa privada, cooperativa, joint venture ficticia, arrendamiento parcial de planta/línea/capacidad, concesión, compra completa y transferencias. Contratos con plazo, renta, obligaciones, inventario, mantenimiento, rendimiento, incumplimiento y salida.

Aceptación: no se duplican fábricas, lotes o capacidad; derechos de operación se aplican; historial y liquidaciones son atómicos y auditables.

### Fase 6 — Hogares, trabajo y clases dinámicas

Implementa hogares/cohortes NPC, necesidades, cestas y presupuesto; empleo estatal/privado/cooperativo/autoempleo, cualificaciones, contratos, turnos, salarios y productividad; desempleo/inactividad; ingresos, deuda, ahorro, vivienda y capacidad de consumo.

Los perfiles socioeconómicos emergen de ingresos, patrimonio, educación, trabajo, vivienda y estabilidad; pueden ascender o descender. No son clases estáticas ni privilegios secretos.

Aceptación: nóminas concilian, hogares respetan presupuesto, empleo coherente, movilidad demostrada con varios escenarios.

### Fase 7 — Mercados y precios

Implementa canales diferenciados: bodega/distribución estatal, agrícola, cooperativa, mayorista, MIPYME/privado, Revolico P2P y Mercado Estatal. Motor de precios por producto/región/canal según oferta, demanda, stock, costes, calidad, logística, competencia y política administrada. Actualizaciones por ciclos, suavizado y guardrails versionados.

Aceptación: ventas nunca exceden stock; precio explicable; compras públicas limitadas por presupuesto/cupo; reservas y escrow no duplicables; shocks con efecto coherente y sin oscilación incontrolable.

### Fase 8 — Logística, transporte, energía e infraestructura

Implementa rutas, vehículos, capacidad, combustible, desgaste, mantenimiento, transporte de carga, almacenes, centros de distribución, nodos portuarios/terminales y energía regional/circuitos. Integra impactos en producción, frío, hogares y comercios sin simular ingeniería física excesiva.

Aceptación: origen/destino concilian, carga no excede capacidad, costes reproducibles y recuperación tras fallos.

### Fase 9 — Comercio exterior y divisas

Crea perfiles externos abstractos, proveedores/compradores, cotizaciones sintéticas, contratos, divisas ficticias, importaciones/exportaciones, puertos, tránsito, costes, seguros/cargos, plazos y cancelaciones. No simules países completos ni uses precios reales.

Aceptación: importación acredita solo al recibirse; exportación reduce stock en hito contractual; divisas concilian; retries/cancelación no duplican.

### Fase 10 — NPC y simulación de vida

Implementa tres niveles:
- cercanos: máquina de estado, navegación, interacción y agenda;
- ciudad: agendas/eventos de trabajo, compra, viaje y descanso;
- nacional: cohortes de hogares, trabajadores, consumidores y empresas.

La transición entre agregado e individual conserva procedencia y no duplica saldo, empleo, compra o necesidad. NPC invisibles no se actualizan cada frame. Diálogo por reglas/plantillas; LLM eventual solo para texto no vinculante.

Aceptación: mundo funciona con cero jugadores, agendas se recuperan, consumo no se duplica, materialización es determinista y el coste de NPC está medido.

### Fase 11 — IA determinista de Estado y economía

Implementa controladores de producción/abastecimiento, bienes esenciales, energía, movilidad/transporte, tesorería/presupuesto, mercados, eventos y supervisión. Cada uno declara entradas, reglas, límites, explicación, resultado y rollback. Solo ejecuta políticas autorizadas mediante servicios transaccionales; no modifica tablas/ledger directamente.

Aceptación: entradas reproducibles, límites y rollback probados, eventos autorizados y explicación auditable.

### Fase 12 — Otros motores headless de mundo y vida

Completa APIs y lógica de dominio de movimiento, navegación/colisiones, clima, vivienda/catastro, necesidades/descanso, consumo, energía del hogar, formación/habilidades, misiones, eventos, logros, social graph, amistad, grupos, chat/moderación, fiestas, dominó, notificaciones y administración.

Mantén apuestas/pagos/radio comercial detrás de sus gates. No comiences la UI completa. Protege privacidad, edad, consentimiento, bloqueos y moderación.

Aceptación: persistencia, permisos, invariantes y pruebas de integración de cada subsistema.

### Fase 13 — API de juego y end-to-end headless

Implementa comandos/consultas HTTP, eventos WebSocket autenticados, snapshots/deltas, cursores de reconexión, concurrencia, replay defense, API interna entre módulos y harness CLI/headless. Ejecuta un flujo completo jugador → empleo → nómina → compra → inventario → empresa → producción → venta → impuestos.

Aceptación: flujo ejecutable sin UI, reconstruible desde logs/eventos y seguro contra cliente manipulado.

### Fase 14 — Estabilización y rendimiento

Prueba múltiples seeds, escenarios y horizontes 90 días/1/3/5 años; carga, soak, caos, caída/restauración de DB/worker/outbox, jobs atrasados/duplicados, transacciones concurrentes y recuperación. Mide CPU, memoria, DB, colas, coste por ciclo, NPC y volumen de inventario.

Una crisis puede ser resultado válido de un escenario extremo; la base debe ser coherente, recuperable y jugable. No inyectes CUP ni productos arbitrariamente para forzar resultados bonitos.

## 6. Parámetros y evidencia

Todo stock, receta, capacidad, salario, precio, impuesto, elasticidad, tarifa, umbral socioeconómico, tasa, presupuesto y coste debe registrarse en doc 44. Mantén TEST_ONLY/PENDING hasta simulación y aprobación. Usa varias semillas y distribuciones, no solo una ejecución. Verifica que cada shock se active realmente.

## 7. Definición de terminado por módulo

Un módulo está terminado solo cuando:
1. Requisitos/no objetivos están documentados.
2. Contrato doc 45 y dueño de datos están definidos.
3. Entidades, APIs, eventos, permisos e invariantes están implementados.
4. Código y migraciones existen en la rama remota.
5. Pruebas unit/property/contract/integración/seguridad/regresión pertinentes pasan.
6. Invariantes críticos tienen pruebas positivas, negativas y concurrentes.
7. Cobertura general objetivo ≥85 % y dominios críticos ≥95 %, o excepción explicada con evidencia y aprobada; no maquillar.
8. Rendimiento medido frente a objetivos documentados.
9. Manual técnico, recuperación y troubleshooting actualizados.
10. Matriz requisito → código → test → evidencia completa.
11. Ningún P0/P1 abierto en ese módulo.

No prometas 100 % libre de bugs; declara exactamente qué criterios se verificaron y con qué pruebas.

## 8. Bloqueos y continuidad

No preguntes de nuevo decisiones ya aprobadas. Toma decisiones técnicas reversibles dentro del diseño. Solo solicita al propietario decisiones de producto, parámetros finales, licencias, pagos, gastos, legalidad o publicación.

Si un parámetro/proveedor/licencia/dato/permiso bloquea una función, documenta el bloqueo localizado y continúa con tareas independientes. No detengas todo el proyecto por un gate parcial y no saltes de fase para ocultar trabajo incompleto.

## 9. UI después de los motores

Solo después de aprobar Fases 0–14:
1. audita prototipo y assets;
2. aplica matriz KEEP/REFACTOR/REWRITE/DISCARD;
3. construye shell React/Phaser según doc 47;
4. desarrolla portal, HUD, teléfono, apps, Dashboard y accesibilidad sobre APIs verificadas;
5. ejecuta E2E visuales y pruebas en dispositivos modestos.

La UI nunca inventa reglas ni es autoridad de datos.

## 10. Reporte

Al cerrar cada fase entrega objetivo, rama, SHA, PR, archivos, módulos terminados/pendientes, comandos y resultados exactos, cobertura, rendimiento/hardware, evidencia, deuda, bloqueos y siguiente fase. Actualiza doc 42 y estado actual. No declares remoto un cambio local ni PASS una prueba no ejecutada.

## 11. Primera orden

Audita PRs y ramas, verifica lo que existe, crea matrices de integración y empieza por el módulo con mayor riesgo y dependencias. No empieces con pantallas ni assets. No te detengas al terminar la primera PR: continúa bloque por bloque hasta completar la fundación o hasta un bloqueo externo preciso.

**Objetivo final:** un país cubano digital que trabaja, produce, comercia, cambia y genera historias con independencia de que haya jugadores conectados.