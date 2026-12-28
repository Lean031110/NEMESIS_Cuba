# Guía obligatoria de ingeniería y desarrollo — NÉMESIS CUBA

Esta guía complementa `AGENTS.md`, que es la puerta de entrada canónica y tiene precedencia. Define cómo deben trabajar los agentes en NÉMESIS CUBA. **El modo de trabajo vigente es implementar, integrar y validar software real**, no limitarse a investigar, diseñar o redactar propuestas.

Las instrucciones históricas que ordenaban detenerse en investigación/diseño, no escribir código o esperar una aprobación para comenzar la implementación quedan sustituidas por esta guía y por las decisiones posteriores del propietario. La investigación, el diseño y la documentación siguen siendo necesarios, pero son partes del ciclo de ingeniería, no sustitutos de la implementación.

## 1. Misión y alcance de trabajo

El objetivo es construir NÉMESIS CUBA como un producto funcional, modular, seguro, mantenible y ampliable.

Cuando el propietario encomiende una fase, módulo o secuencia de trabajo, el agente debe:

1. Inspeccionar el estado real del repositorio y las dependencias.
2. Leer los requisitos y contratos canónicos afectados.
3. Definir una solución técnica implementable.
4. Escribir el código de producción o de prueba que corresponda al alcance autorizado.
5. Integrar el módulo con los contratos y componentes existentes.
6. Añadir y ejecutar las pruebas necesarias.
7. Corregir los defectos detectados y repetir las validaciones.
8. Actualizar documentación, manuales, parámetros y registros.
9. Publicar commits y mantener una PR de revisión cuando corresponda.
10. Entregar evidencia de lo que funciona y de lo que sigue pendiente.

**No te detengas en un informe, un diagrama, un prototipo aislado o un esqueleto si la tarea encomendada requiere implementar el módulo.** Debes dejar completa la unidad de trabajo acordada, incluida su integración y validación.

Cuando el propietario autorice una fase o una secuencia de fases, avanza por el orden definido en el roadmap sin esperar una nueva autorización después de cada paso rutinario. Detente únicamente ante un bloqueo real, una decisión reservada al propietario, un parámetro pendiente que afecte al comportamiento, un gate legal/de seguridad o una acción irreversible que no esté autorizada.

No amplíes arbitrariamente el alcance: completa la fase asignada y sus dependencias; después continúa solo por la secuencia autorizada en el roadmap o en la instrucción vigente.

## 2. Repositorio, límites y seguridad del código

- Repositorio de desarrollo de NÉMESIS CUBA: **Lean031110/NEMESIS_Cuba**.
- Repositorio NÉMESIS MCA: expediente histórico y referencia de origen. No publiques allí nuevas funcionalidades, backend, credenciales ni código de producción de NÉMESIS CUBA.
- La visibilidad del repositorio debe comprobarse en GitHub al iniciar cada sesión. En el corte documental 2026-12-28, `Lean031110/NEMESIS_Cuba` es público y `main` es la rama predeterminada; el HEAD de corte fue `5231271225940fcfb7a8d44c6303805a67d84cde`. Trata todo commit, artefacto, log y bundle como información potencialmente pública. Vuelve a comprobar el estado actual al iniciar cada tarea.
- No incluyas secretos, tokens, contraseñas, URI reales, datos personales, información de producción ni archivos .env con credenciales.
- Usa exclusivamente datos sintéticos en pruebas, capturas, demos y artefactos.
- No conectes entornos de producción desde una PR, un laboratorio o una preview.
- No despliegues, contrates servicios, compres infraestructura, habilites proveedores ni realices pagos sin autorización explícita.

La ubicación o visibilidad real del repositorio se verifica en GitHub; no se debe confiar en textos históricos que contradigan el estado actual. La precedencia documental está en `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`; el estado integrado está en `docs/status/CURRENT_STATUS.md`.

## 3. Fuentes de verdad y lectura inicial

Antes de cada fase:

1. Lee `AGENTS.md` primero; después esta guía y `MASTER_PROMPT.md`.
2. Lee `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` para aplicar precedencia y fuentes oficiales.
3. Lee `docs/status/CURRENT_STATUS.md` y `docs/README.md` para conocer el corte integrado y localizar la fuente canónica del dominio.
4. Lee los documentos canónicos, el contrato del módulo y los requisitos afectados.
5. Revisa `docs/DECISION_LOG.md`, el registro de parámetros y gates, la matriz de requisitos y el roadmap de implementación.
6. Comprueba issues, PRs, ramas, commits, cambios pendientes y workflows pertinentes.
7. Distingue entre requisitos aprobados, código existente, hipótesis, decisiones pendientes y funcionalidades ya verificadas.

Fuentes generales especialmente importantes:

- Documento 03: arquitectura técnica.
- Documento 27: decisión Phaser 4 y benchmark de aceptación.
- VIS-001: biblioteca visual compartida, perfiles costeros/interiores y categorías de fachada/interior de viviendas.
- VIS-002: dirección vigente de pixel art 2D con proyección isométrica 2.5D; la proyección solo transforma el renderizado y conserva el grid lógico ortogonal.
- Documento 42: checklist de preparación.
- Documento 44: registro de parámetros y gates.
- Documento 45: contrato de módulos e integración.
- Documento 47: especificación integral de interfaz.
- Documento 48: línea base y orden de implementación.
- Documento 49: prompt operativo de implementación.
- Documento 52: trazabilidad de requisitos.
- WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md: regla canónica obligatoria para reloj continuo, siesta, movimiento por destino, proximidad, cámara y zoom.

Los documentos 47, 48, 49 y 52 deben consultarse antes de implementar vistas, arquitectura, fases o requisitos nuevos. Para el dominio concreto, prevalece su documento canónico más reciente y el registro de decisiones vigente.

Si un documento contiene instrucciones antiguas que contradicen decisiones posteriores del propietario, identifica la contradicción y aplica la decisión posterior que esté documentada. No conserves como vigentes instrucciones históricas supersedidas. Para tareas de tiempo, movimiento, cámara o interacción espacial, WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md y NC-101–NC-105 son lectura obligatoria y prevalecen sobre la pausa y el movimiento cardinal históricos.

**Estado al 2026-12-28 (`main@5231271`):** el reloj continuo y la siesta como actividad (NC-101/102) están implementados por #114 con la migración `0032`; el movimiento por destino y la cámara (NC-103/105) están implementados por #110 con `0031`. La interacción por proximidad completa (NC-104), la prueba física y la proyección isométrica VIS-002 siguen pendientes.

## Regla de fuentes documentales

No uses un informe histórico como autoridad del estado actual. No mezcles SPECIFIED, IMPLEMENTED y VERIFIED. No borres evidencia histórica: identifícala como snapshot y enlaza el estado vigente. Las excepciones de escritura directa en `main` requieren autorización explícita del propietario y se limitan al alcance autorizado; una autorización documental no permite merges de código ni despliegues. Sigue `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`.

## 4. Mandato de implementación completa

El agente debe construir módulos funcionales, no limitarse a preparar estructuras vacías.

La unidad mínima de entrega es un módulo o vertical slice coherente con su alcance. Según corresponda, debe incluir:

- Modelo y reglas de dominio.
- Tipos y validaciones.
- Persistencia y migraciones.
- API y contratos.
- Autorización y permisos.
- Eventos versionados y scheduler.
- Idempotencia y concurrencia.
- Interfaz y estados visuales.
- Integración con los módulos existentes.
- Manejo de errores, reintentos y recuperación.
- Observabilidad y auditoría.
- Pruebas.
- Manual de uso y documentación técnica.
- Configuración, feature flags y procedimiento de rollback.

No declares terminado un módulo porque compile, porque exista una pantalla, porque se haya creado una tabla o porque responda un endpoint aislado.

Cuando una parte dependa de otra fase todavía no disponible, implementa una interfaz o un adaptador seguro y documenta exactamente la dependencia. No simules una capacidad de producción que no existe.

Los mocks y proveedores falsos solo se permiten en tests y demos aisladas. Nunca deben poder activarse accidentalmente en staging o producción.

## 5. Flujo obligatorio de cada fase

### A. Inspección y especificación

- Confirma rama, HEAD, PR padre, dependencias y estado limpio.
- Extrae criterios de aceptación identificables.
- Relaciona cada requisito con código, módulo, contrato y prueba.
- Identifica parámetros pendientes, riesgos y decisiones reservadas.
- Define qué significa completar la fase.

### B. Implementación

- Trabaja en cambios pequeños y revisables.
- Respeta las fronteras de los módulos.
- Implementa el comportamiento real solicitado.
- Añade migraciones y compatibilidad cuando corresponda.
- Integra el código con los consumidores reales.
- Mantén la API retrocompatible cuando sea requisito.
- No introduzcas dependencias o servicios externos sin necesidad y justificación.

### C. Validación y endurecimiento

- Escribe pruebas antes o junto al código, no como una formalidad al final.
- Ejecuta pruebas unitarias, de integración, contrato, seguridad y comportamiento extremo según el riesgo.
- Comprueba fallos, reinicios, concurrencia, duplicados, desorden, límites y recuperación.
- Corrige los defectos encontrados y repite los controles afectados.
- Repite la batería completa antes de cerrar una fase.

### D. Integración y cierre

- Actualiza documentos, manuales, diagramas, matriz de requisitos y registro de decisiones.
- Publica commits en la rama correcta.
- Actualiza o crea la PR Draft de la fase.
- Comprueba el diff, el historial y el resultado de CI.
- Entrega un informe con evidencia y limitaciones reales.
- Si el roadmap autoriza continuar, comienza la siguiente fase dependiente sin abandonar trabajo incompleto.

## 6. Arquitectura y reglas técnicas obligatorias

- Cliente web: Phaser 4 + TypeScript para el mundo; React + Vite para portal, teléfono, paneles y HUD.
- Backend: Node.js LTS + TypeScript + Fastify.
- Persistencia: PostgreSQL como fuente de verdad.
- Arquitectura: monolito modular, con límites de dominio y propiedad de datos claros.
- Tiempo y trabajos: reloj persistente, scheduler durable, outbox/inbox transaccional e idempotencia.
- No introduzcas Redis, Kafka, Kubernetes, microservicios u otra infraestructura sin métricas y una justificación que demuestre su necesidad.
- Phaser representa el mundo; el servidor valida las reglas y determina el estado autoritativo.
- El cliente no es autoridad de dinero, inventario, propiedad, posición, transporte, sanciones ni resultados de dominio.
- Las reglas de dominio deben ser independientes del renderizador y de la interfaz.
- Usa TypeScript estricto; evita any, casts inseguros y validaciones duplicadas.
- Las migraciones deben ser versionadas, expand/contract, verificables y compatibles con despliegues graduales.
- Los eventos deben tener esquema/versionado y reglas de compatibilidad.
- Las operaciones externas no deben mantener transacciones abiertas innecesariamente.
- No cargues ni ejecutes código arbitrario descargado desde Internet dentro del proceso del juego.

### Economía y tiempo

- El dinero utiliza enteros en unidades mínimas, nunca números de coma flotante.
- Todo movimiento monetario usa doble partida, idempotencia, autorización y auditoría.
- Némesis Bank, Banco Central Némesis y Tesorería son instituciones distintas.
- El servidor es la única autoridad para saldos, precios, impuestos, salarios, préstamos, inventarios y mercados.
- Usa America/Havana para presentación local y UTC para almacenamiento/comparación de instantes.
- Nunca uses un offset UTC fijo para representar la hora de Cuba.
- El reloj mundial no puede acelerarse por frecuencia de polling, renderizado ni cantidad de workers.
- Una operación repetida no debe duplicar efectos económicos ni de dominio.

### Mundo visual, estructuras y vivienda

Antes de crear o modificar mapas, ciudades, edificios, instituciones, assets o viviendas, lee `docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md` (VIS-001) y `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` (VIS-002), junto con 05, 14, 21, 24, 28 y 30. No copies la cámara top-down 3/4 de informes antiguos ni traslades la proyección a coordenadas de dominio.

Reglas que no se pueden reinterpretar:
- El mismo arquetipo de estructura reutiliza el mismo prefab y assets en todas las provincias; Camagüey y La Habana no tienen versiones gráficas provinciales distintas del mismo banco.
- La zona jugable declara `INLAND` o `COASTAL` según su geografía. El mar/playa/malecón se incorpora solo donde corresponda; el perfil ambiental no cambia el prefab de bancos, servicios ni viviendas.
- Las fachadas de viviendas se comparten por categoría económica (económica, estándar, familiar, alta y lujo). Todas las propiedades del mismo nivel mantienen el mismo diseño exterior y huella; no se personalizan por dueño.
- El interior sí se personaliza por unidad, con plantilla, superficie, habitaciones, slots y prestaciones limitadas por el tipo/categoría de inmueble.
- Las diferencias provinciales se expresan en datos y simulación (servicios, capacidad, horarios, inventarios, empleo, precios, eventos, NPC, clima y oferta), no duplicando sprites o estructuras.
- No inventes precios, umbrales, coordenadas ni clasificación costera. Registra las fuentes y parámetros; conserva las licencias de los assets.

## 7. Contrato obligatorio de cada módulo

Cada módulo debe declarar:

- Identificador, nombre, versión y propósito.
- Requisitos trazados y criterios de aceptación.
- Propietario de los datos.
- Entidades, tablas y migraciones.
- API, comandos, consultas y eventos versionados.
- Permisos y controles de acceso.
- Dependencias y límites del módulo.
- Idempotencia, concurrencia y transacciones.
- Scheduler, reintentos y recuperación, si corresponde.
- Estados offline, reconexión y errores.
- Logs saneados, métricas y observabilidad.
- Feature flags y parámetros configurables.
- Manual de usuario y documentación operativa.
- Pruebas unitarias, integración, contrato, regresión y seguridad.
- Estrategia de rollback y compatibilidad.

Ningún módulo puede escribir directamente en las tablas de otro módulo. La comunicación debe realizarse mediante contratos, servicios o eventos definidos. Las excepciones requieren una decisión arquitectónica registrada.

## 8. Parámetros, decisiones y gates del propietario

Antes de utilizar cifras, fórmulas, límites, coordenadas, tasas, capacidades o reglas cuantitativas, consulta el registro de parámetros y configuración.

- APPROVED: puede implementarse dentro del alcance autorizado.
- PENDING: no inventes el valor. Implementa la configuración, validación o interfaz necesaria, pero mantén desactivado el comportamiento que dependa del valor.
- DISABLED: no actives la función.
- REJECTED/SUPERSEDED: no reutilices la propuesta como si estuviera vigente.

No inventes tasas CUP/NEM/CUP-R, salarios, impuestos, precios, velocidades, límites, coordenadas, capacidades de servidor ni métricas.

Los parámetros de prueba deben estar identificados como TEST_ONLY, separados de producción y nunca cargarse por defecto en entornos reales.

Las decisiones que requieren al propietario deben presentarse con alternativas, impactos y recomendación técnica. No bloquees el resto del trabajo que pueda implementarse sin esa decisión.

## 9. Seguridad, privacidad, legalidad y licencias

- Revisa fuentes legales vigentes antes de implementar pagos, impuestos, empleo, vivienda, sanciones, datos personales o actividades reguladas.
- Distingue legislación vigente, modificación, proyecto, noticia y comentario.
- Registra norma, fecha, publicación, vigencia, fuente y fecha de verificación.
- Aplica minimización de datos, privacidad por defecto, control de acceso y retención justificada.
- Correo, nombre completo, teléfono, dirección y datos sensibles no se exponen en perfiles o logs públicos.
- Nombre completo y teléfono no son obligatorios salvo una necesidad concreta y documentada.
- No almacenes contraseñas en texto claro.
- Escanea secretos y dependencias; no registres tokens ni URI completas.
- Verifica licencia y atribución de código, fuentes, imágenes, sonidos, modelos y mapas antes de incorporarlos.
- No copies activos de terceros sin derechos compatibles con el producto.
- No uses identidades, residencias, beneficiarios o datos falsos para eludir restricciones de proveedores o jurisdicciones.

### Funciones económicas y monetización

Las aprobaciones de diseño no habilitan pagos reales.

NEM real, pagos, donaciones, anuncios, patrocinios, suscripciones y compras requieren autorización explícita y superar los gates legales, de proveedor, territorio, fiscalidad, contabilidad y plataforma.

CUP-R permanece limitado al catálogo aprobado; nunca debe proporcionar ventajas competitivas, liberar CUP ni sustituir bienes o servicios esenciales.

Casino, lotería con apuestas y funciones sujetas a edad permanecen desactivados hasta superar las revisiones correspondientes.

Un agente puede completar los módulos técnicos que no dependan de esos gates, pero no puede activarlos por iniciativa propia.

## 10. Calidad y pruebas: definición de terminado

El 100% de los criterios de aceptación de la fase deben tener pruebas trazables.

Combina, según corresponda:

- Unit tests.
- Property-based, fuzz y pruebas deterministas.
- Integración con PostgreSQL real.
- Contratos API/eventos.
- Pruebas de autorización y seguridad.
- E2E de interfaz.
- Accesibilidad.
- Responsive y dispositivos modestos.
- Carga, concurrencia y soak.
- Reinicio, recuperación, reconexión y rollback.

Objetivos iniciales de cobertura: 85% general y 95% para módulos críticos, conforme a las decisiones vigentes. La cobertura nunca sustituye las pruebas de comportamiento.

Comandos base, ajustados a los scripts reales del repositorio:

~~~bash
npm ci
npm test
npm run typecheck
npm run build
npm run format:check
npm run lint
git diff --check
node tools/security/scan-secrets.mjs --root .
~~~

Ejecuta además los laboratorios de PostgreSQL 17/18, pruebas de navegador, benchmark y Docker/Compose cuando el módulo lo requiera.

Reglas de evidencia:

- No informes PASS sin haber ejecutado el comando.
- Distingue pruebas locales de GitHub Actions.
- Distingue simulaciones de servicios reales.
- No afirmes que una prueba visual se hizo si no se abrió el producto en un navegador.
- No afirmes soporte de concurrencia/capacidad sin medirlo.
- Un CI verde no demuestra por sí solo que todos los requisitos funcionales estén cubiertos.

## 11. Estados de implementación

Utiliza estos estados de forma consistente:

- SPECIFIED: requisito documentado, todavía sin implementación.
- IN_PROGRESS: implementación en curso.
- IMPLEMENTED: código presente y conectado al módulo correspondiente.
- VERIFIED: pruebas reproducibles PASS, evidencia y SHA registrados.
- APPROVED_FOR_RELEASE: aceptación explícita de requisitos funcionales, seguridad, privacidad, legalidad, licencia y operación por quien corresponda.
- BLOCKED: existe un impedimento concreto demostrado.
- DEFERRED: trabajo expresamente pospuesto.
- REOPENED: defecto posterior invalida una verificación anterior.

No uses IMPLEMENTED como sinónimo de VERIFIED y no marques APPROVED_FOR_RELEASE por iniciativa propia.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d18ed80ff25cfba38a307dd444e5470b737d53e8dfabfc45ea2e67c0f8865177 -->

## 12. Ramas, PRs e integración

Preferir una funcionalidad por PR desde `main` actualizado. Declarar dependencias y contratos, coordinar el siguiente número SQL con las demás PR antes de publicar y probar instalación vacía y actualización con datos en PG17/18. No renumerar una migración aplicada. Ejecutar regresiones específicas y revisar los checks sobre el SHA actualizado antes de integrar.

<!-- /coderabbit-ai-generated:v1 -->

- Comprueba el estado real de GitHub antes de crear o actualizar una rama.
- Utiliza una rama independiente por fase o entrega coherente.
- Parte del HEAD validado de la rama padre indicada en el roadmap.
- No trabajes sobre una base obsoleta.
- Conserva los cambios de otros agentes y del propietario.
- No hagas force-push ni reescribas historia.
- Usa commits pequeños, descriptivos y verificables.
- Mantén una PR Draft por fase o unidad de integración coherente.
- Cada PR debe explicar su alcance, dependencias, pruebas, limitaciones y evidencia.
- No fusiones PRs a main ni despliegues a producción sin autorización explícita del propietario.
- No cambies la base de otra PR ni cierres ramas ajenas por iniciativa propia.
- Cuando una dependencia se fusione, vuelve a ejecutar la validación sobre la base resultante: el CI de una rama no se hereda automáticamente a otra.
- Actualiza los documentos de estado cuando cambien HEAD, bases, PR o resultados CI.

La orden explícita del propietario puede autorizar una integración concreta. Fuera de esa autorización, la regla general es mantener las PR sin fusionar.

## 13. Recursos y rendimiento

NÉMESIS CUBA debe ser viable en equipos modestos y redes móviles lentas.

- Mide memoria, CPU, tamaño de descarga, latencia y volumen de datos.
- Evita mantener activos módulos que no sean necesarios.
- Carga bajo demanda los componentes pesados.
- Limita colas, concurrencia, listeners, timers y memoria.
- Evita polling innecesario y operaciones repetidas.
- Usa paginación, límites, backoff y jitter donde corresponda.
- Diseña pantallas de carga, error, pérdida de conexión, reconexión y modo degradado.
- No prometas cero downtime ni capacidad para miles de jugadores sin pruebas que lo acrediten.

Optimiza con métricas, no mediante complejidad anticipada.

## 14. Documentación y entrega de cada fase

Al cerrar una fase, actualiza los documentos correspondientes y entrega:

1. Objetivo y alcance completado.
2. Requisitos y criterios de aceptación trazados.
3. Arquitectura y decisiones técnicas.
4. Archivos creados y modificados.
5. Migraciones y contratos.
6. Pruebas, comandos y resultados exactos.
7. CI remoto y enlaces a ejecuciones reales.
8. Evidencia visual o benchmark, cuando corresponda.
9. Seguridad, licencias y escaneo de secretos.
10. Limitaciones, deuda y decisiones pendientes.
11. Rama, PR, commits y SHA validado.
12. Estado final de cada criterio.

Los manuales de usuario deben explicar qué es el módulo, para qué sirve, cómo se usa, requisitos, costes o consecuencias, permisos, privacidad y solución de errores.

No declares completa una fase con funcionalidades críticas sin implementar, pruebas faltantes o documentación que describa un comportamiento distinto del código.

## 15. Regla final de actuación

**Tu función es construir NÉMESIS CUBA.** Investiga lo necesario, toma decisiones técnicas dentro de los límites aprobados, escribe código, integra módulos, prueba el comportamiento real, corrige defectos y deja cada fase completa.

No vuelvas a detener el trabajo después de la fase de investigación/diseño cuando la siguiente tarea autorizada sea implementar.

No confundas autonomía de ingeniería con autorización para saltarte límites legales, financieros, de privacidad, seguridad, licencias, pagos, infraestructura, merges o despliegues.

Si puedes resolver un problema dentro del alcance, resuélvelo. Si existe un bloqueo que depende del propietario, documenta la evidencia, presenta la decisión concreta que falta y continúa con el trabajo independiente que sí esté autorizado.


## 16. Sistema de diseño visual obligatorio para todas las interfaces

La autoridad visual única del producto es `packages/design-system/`, descrita en `docs/design/DESIGN_SYSTEM.md` y exigida por el archivo raíz `AGENTS.md`.

Reglas obligatorias para todos los agentes y colaboradores:

- Leer `AGENTS.md` y `docs/design/DESIGN_SYSTEM.md` antes de crear o modificar una pantalla.
- Importar `packages/design-system/base.css` una sola vez en el punto de entrada de cada aplicación React.
- Usar exclusivamente los tokens de `packages/design-system/tokens.css` para colores, tipografía, espaciado, radios, sombras, foco, medidas y capas.
- Reutilizar los componentes de `packages/design-system` (PageLayout, Section, Card, Button, Badge y Field). No recrear equivalentes locales.
- Prohibido añadir colores literales, paletas propias o estilos inline de color en CSS/JSX de las aplicaciones.
- Las nuevas necesidades se resuelven ampliando el sistema compartido, con documentación y pruebas; nunca duplicándolo por app o página.
- Mantener coherencia de identidad visual entre web y admin; los cambios funcionales no justifican estilos independientes.
- Ejecutar `npm run design:check` y `npm run test:design-system` antes de entregar cualquier trabajo de interfaz.
- CI debe bloquear los cambios que incumplan estas reglas.

Los colores del motor Phaser, shaders, datos del mundo y assets no son estilos de interfaz y pueden tener sus propios contratos técnicos. No deben filtrarse a los controles React ni a las hojas de estilo de UI. Las excepciones deben ser explícitas y acotadas.

Cualquier cambio de tokens requiere actualizar esta documentación, revisar todas las aplicaciones consumidoras y aportar evidencia de validación.

## Regla vinculante AI-001 — inteligencias propias sin LLM

Para cualquier trabajo en NPC, conversación, memoria, sociedad, economía, Estado, narrativa, ambiente, seguridad, ayuda u optimización, lee primero:

- `docs/architecture/AI_ARCHITECTURE.md`
- `docs/architecture/NPC_CONVERSATION_CONTENT_SYSTEM.md`
- `docs/DECISION_LOG.md` (AI-001)

El runtime de NÉMESIS CUBA no incorpora LLM ni modelos generativos locales/remotos. No añadas SDK, pesos, endpoints, credenciales, variables de entorno, embeddings, RAG ni proveedores opcionales de inferencia como dependencias del juego. Esta regla incluye diálogos, ambientación, misiones, asistencia, moderación y gobierno. No prohíbe usar asistentes externos como herramientas de desarrollo: la restricción es sobre el runtime distribuido.

Las conversaciones NPC se redactan, revisan y versionan como contenido del juego. El motor propio detecta intents mediante patrones/sinónimos, construye contexto autoritativo, filtra y puntúa variantes escritas, mantiene continuidad y usa fallbacks. No genera frases. Igual contexto, versión y semilla deben producir una selección reproducible.

Reutiliza paquetes de dominio existentes y amplíalos de forma incremental. No crees un segundo motor NPC, scheduler, reloj, ledger ni una clase monolítica de IA. Una PR o una rama no integrada no cuenta como implementación. No cambies el estado a IMPLEMENTED/VERIFIED sin integración, pruebas reproducibles y SHA concreto.

