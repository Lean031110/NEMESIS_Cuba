# Guía obligatoria para agentes — NÉMESIS CUBA

## 1. Alcance de este directorio

Trabajas exclusivamente en el producto NÉMESIS CUBA. No mezcles sus requisitos con los experimentos cognitivos, hipótesis, licencias, datasets o entregables de investigación de NÉMESIS MCA. No edites `main`, `AGENTS.md` raíz ni los documentos canónicos del proyecto cognitivo salvo autorización expresa y una razón documentada.

## 2. Rama y flujo Git

- El repositorio `Lean031110/NEMESIS_Cuba` es **público** desde 2026-12-05. Nada de secretos,`.env` reales, cadenas de conexión ni datos personales en commits, PRs, logs, artefactos o bundle web.
- **No hay una rama de trabajo fija.** La antigua `game/nemesis-cuba-foundation-2026-12-02` (y la ruta `games/nemesis-cuba/`) no existen en el árbol actual: no las busques, no las crees y no cites su contenido.
- Cada fase usa una rama independiente creada desde la base aprobada y un **PR Draft**. Sin merge a `main` y sin despliegue sin autorización explícita.
- La secuencia de integración vigente, verificada con `git merge-base`, está en `docs/status/67_BRANCH_INTEGRATION_PLAN.md`. El propietario decide el orden final; el agente no fusiona por intuición.
- Antes de empezar una fase, confirma refs, HEAD y PR padre. No trabajes sobre una base obsoleta.
- No hagas force-push ni reescribas historia.
- Conserva los cambios ajenos; inspecciona `git status`, `git log` y el diff antes de tocar archivos.
- Trabaja en commits pequeños, descriptivos y verificables.
- Registra cada decisión técnica importante en `docs/DECISION_LOG.md` cuando la rama tenga acceso a él.

## 3. Lectura obligatoria antes de trabajar

Lee íntegramente:
- `README.md`
- `MASTER_PROMPT.md`
- todos los documentos de `docs/`
- este archivo.

Después inspecciona el estado real de la rama, el historial, los archivos y los permisos. Los documentos describen intención y decisiones provisionales; no demuestran que una función exista.

## 4. Fase autorizada

La autorización original cubría **investigación, diseño, documentación, comparación de tecnologías y planificación**. El 2026-12-03 el propietario amplió el alcance con **NC-064**: iniciar la base jugable (vertical slice F1/F2) en esta rama, con prototipo local y logotipo original.

Alcance exacto de NC-064:

- Permitido: código del prototipo en `games/nemesis-cuba/app/`, activos originales en `brand/`, documentación de implementación y pruebas locales.
- Prohibido en esta rama padre: servidor, cuentas reales, multijugador, pagos, NEM/CUP-R, casino, publicidad, despliegue, compra de infraestructura, datos personales, merge a `main` y force-push.

**Actualización de alcance del propietario (NC-067 a NC-073):** el propietario pide iniciar la implementación del juego completo. El destino de producción es **`Lean031110/NEMESIS_Cuba`, que es público desde 2026-12-05**. El desarrollo se realiza aquí y sigue el prompt 49. El repositorio `Lean031110/NEMESIS_MCA` conserva el expediente histórico de origen y no recibe backend, secretos ni código de producción. Si el agente no tiene acceso de escritura a `NEMESIS_Cuba`, debe detener únicamente los cambios de producción e informar del bloqueo; no debe trasladar el desarrollo a `NEMESIS_MCA`.
- El prototipo declara su límite: el cliente es la autoridad porque no existe backend. Eso no cambia la arquitectura objetivo del documento 03.

Siguen abiertos los gates de diseño para producción:
1. Licencia compatible y repositorio independiente (NC-002).
2. Benchmark de motor Godot 4 / Phaser 4 / Defold (F0-022).
3. Modelo económico validado por simulación (F0-021).
4. Inventario geográfico con fuente y licencia (F0-024).
5. Seguridad, privacidad, edad y revisión legal.

No interpretes el deseo de “hacer el juego completo” como permiso para saltarte los gates de diseño y validación.

## Decisiones iniciales aprobadas por el propietario (2026-12-02)

Estas decisiones son vinculantes para el diseño y no deben volver a presentarse como preguntas abiertas:

- **Visualización:** mundo 2D top-down oblicuo 3/4, estilo Costumbrismo Pixel Caribeño; escala ligera y legible. Cámara aprobada para prototipo, motor/rendimiento final pendientes de benchmark. No implementar 3D sin autorización expresa.
- **Siesta:** 30 segundos reales, recuperación parcial de energía; no adelanta ni pausa el reloj mundial. La cantidad recuperada y el enfriamiento se balancean mediante pruebas.
- **Registro:** username, correo y contraseña obligatorios. Nombre completo y teléfono privados y no obligatorios; solo se solicitan si una necesidad concreta está justificada y documentada.

Los detalles y sus identificadores NC-013 a NC-015 están en `docs/DECISION_LOG.md`. Si un requisito técnico parece contradecirlos, documenta la incompatibilidad y solicita aprobación; no cambies silenciosamente estas decisiones.

### Ampliación del propietario (NC-016 a NC-025)

Las ampliaciones aprobadas para diseño están registradas en `docs/DECISION_LOG.md` y desarrolladas en los documentos 13–22. Son vinculantes como requisitos de diseño: CUP ficticio como moneda principal; NEM premium separada y CUP-R restringido mediante conversión unidireccional; pagos aún apagados; vida, ánimo, salud, reputación y estatus; movimiento físico y viajes con ubicación validada; logística y precios regionales; red social textual y recompensas CUP presupuestadas; La Calle y ocio; PWA con caché temporal; teléfono personalizable con widgets; notificaciones ordinarias de 24 horas; panel administrativo; anuncios y novedades; avatar, vivienda, decoración y familia.

**Importante:** aprobación para diseñar no es autorización para cobrar, desplegar ni implementar. NEM permanece apagada hasta que exista una ruta de pago jurídicamente admisible, permitida por el proveedor y por cada canal de distribución. Casino/lotería con apuestas permanecen apagados hasta la revisión legal, de edad y de plataforma. No se elude ninguna restricción de proveedor mediante datos falsos. Si hay conflicto entre una idea y una regla de seguridad/economía, se registra y se propone alternativa; nunca se degrada silenciosamente la protección.

El documento `docs/22_LIVING_BACKLOG_RISK_REGISTER.md` es el backlog de riesgos y mejoras futuras. Debe revisarse al cierre de cada fase y antes de ampliar alcance.

La auditoría 2026-12-02 añadió NC-026 a NC-036 y documentos 23–26. La nueva economía CUP/NEM/CUP-R supersede la prohibición anterior de conversión, pero no habilita pagos. La dirección de cámara 2D oblicua 3/4 y el estilo Costumbrismo Pixel Caribeño están aprobados; el benchmark valida rendimiento, escala y legibilidad, no reabre la decisión de pasar a 3D. Godot 4 es candidato preferido provisional; el motor final depende de pruebas Android/web. Los nuevos documentos deben leerse antes de diseñar o implementar economía, motor, arte, NPC, clima o mercados.

## 5. Reglas de investigación

- Investiga fuentes actuales, con prioridad a Gaceta Oficial, ministerios, Banco Central de Cuba, ONEI, gobiernos provinciales, documentación oficial y proyectos originales.
- Toda ley debe registrar número, fecha, publicación, entrada en vigor, modificaciones, derogaciones, fuente primaria, fuente consultada y fecha de verificación.
- Distingue ley vigente, texto consolidado, norma modificativa, proyecto normativo, noticia y comentario.
- No infieras vigencia por la fecha de un artículo periodístico.
- Revisa la legislación nuevamente antes de cada implementación de impuestos, empleo, vivienda, empresas, sanciones, pagos o tratamiento de datos.
- Registra contradicciones y fuentes no accesibles; nunca inventes tasas, salarios, precios, municipios, coordenadas, APIs, versiones o métricas.
- Al reutilizar código, mapas, imágenes, sonidos, fuentes tipográficas o modelos, verifica licencia, atribución, restricciones comerciales y compatibilidad con la licencia elegida para el juego.

## 6. Disciplina de ingeniería

- El servidor es la única autoridad para economía, tiempo, inventario, mercado, propiedad, transporte y sanciones.
- Usa transacciones atómicas, claves de idempotencia, validación de permisos y auditoría.
- El dinero usa enteros en unidades mínimas, nunca coma flotante.
- Todo cambio monetario se registra en doble partida; no existe una API para “editar saldo” sin asiento compensatorio y autorización auditada.
- Las tareas programadas son durables y recuperables después de una caída.
- Los eventos deben estar versionados y ser compatibles hacia atrás durante despliegues graduales.
- Las migraciones de base de datos siguen expand/contract.
- Nunca cargues código arbitrario descargado desde la web en caliente dentro del proceso.
- No prometas cero downtime con una sola instancia; documenta el nivel real de disponibilidad.
- No uses IA generativa/LLM para decidir importes, impuestos, sanciones o alterar libros contables.

## 7. Calidad de cada entrega

Cada fase debe terminar con:
1. Resumen del objetivo y alcance.
2. Evidencia y fuentes.
3. Archivos creados/modificados.
4. Decisiones y alternativas descartadas.
5. Pruebas ejecutadas con resultados exactos.
6. Riesgos, deuda y limitaciones.
7. Criterios de aceptación verificados/no verificados.
8. Commit SHA y enlace al diff/PR.

Nunca declares “completado” algo que solo está descrito o parcialmente probado.


## Decisiones de ampliación NC-039 a NC-054

Las nuevas decisiones y fuentes canónicas están en DECISION_LOG y documentos 28–35: fachadas compartidas e interiores privados; Revolico informal separado del Mercado Estatal; impuesto por transmisión inmobiliaria; red eléctrica jerárquica y consumo doméstico; descanso; mandados y remesas; establecimientos por escala urbana; misiones/eventos/encuestas/elecciones; compra NEM manual y donaciones sujetas a gate; Dashboard con telemetría saneada, moderación y anuncios; viajes de hasta tres minutos con minijuego opcional; manuales para cada sistema. Son especificaciones, no funciones implementadas. Transfermóvil no está integrado ni se presume API pública. Las elecciones son ficticias. Los importes/tasas/cooldowns requieren balance. El documento 35 resume precedencia y gates.


## 8. Índice canónico y estados de implementación

Antes de cualquier trabajo, leer `docs/README.md`, que identifica las fuentes de verdad y el árbol documental, además de este AGENT_GUIDE y MASTER_PROMPT. Leer documentos 36–49 para social, banca, radio, UX, staging, monetización, checklist, revisión diaria, contratos, prototipo, interfaz, línea base y prompt.

No copiar reglas desde secciones históricas si contradicen DECISION_LOG o la fuente canónica del dominio. En particular: NC-026/055 y docs 25/41 gobiernan CUP/NEM/CUP-R; Némesis Bank, BCN y Tesorería son tres instituciones distintas (docs 04/37); radio se rige por doc 38; staging por doc 40.

### Estados obligatorios

- SPECIFIED: descrito, sin presumir código.
- IMPLEMENTED: código existente e integrado en rama/release identificada.
- VERIFIED: pruebas reproducibles PASS, resultado y evidencia enlazados.
- APPROVED_FOR_RELEASE: requisitos funcionales, seguridad, privacidad, licencia, legalidad y operación aceptados.
- BLOCKED / DEFERRED / REOPENED: bloqueo, fuera de fase o invalidado por prueba posterior.

Usar `docs/status/42_IMPLEMENTATION_READINESS_CHECKLIST.md`. Nunca marcar VERIFIED por redactar documentos, crear un commit o compilar sin pruebas del comportamiento.

### Entornos y publicación
**PostgreSQL de pruebas:** hay dos vías admitidas y ninguna usa producción.

1. **CI y local desechable:** el laboratorio `tools/runtime-hardening-pg17` crea sus propias bases en un cluster temporal (binarios locales) o en el servicio `postgres:17`/`postgres:18` del runner (`NEMESIS_TEST_PG_URL`). Son bases desechables con datos sintéticos; es la vía obligatoria para la matriz PG17/PG18.
2. **Instancia Neon de desarrollo (opcional y con gate):** si se usa, lee `docs/operations/NEON_TEST_DATABASE.md`, usa solo `DATABASE_URL_TEST` (rol `nemesis_test_app`) y `DATABASE_URL_TEST_MIGRATIONS` (rol `nemesis_test_migrator`), y verifica `current_database() = 'nemesis_cuba_test'`. Nunca `DATABASE_URL` de producción ni fallback a otro entorno.

Las URI/contraseñas nunca se guardan en Git, logs, prompts ni documentación. Una instancia Neon PostgreSQL 18 no demuestra por sí sola compatibilidad con PostgreSQL 17: para eso está la matriz de CI.


No conectar producción desde PR/preview. Cloudflare Workers Builds + Workers Static Assets + Worker Previews es la decisión para previews del frontend en este repositorio público; cada push a branch/PR autorizado puede generar y actualizar una preview aislada solo después de que el propietario autorice la integración. Usar Wrangler >=4.135.0. El backend, PostgreSQL, scheduler y WebSocket van aparte. Previews usan datos sintéticos y secretos separados. No configurar proveedores, crear cuentas, desplegar ni publicar sin autorización explícita.

### Revisión diaria

Seguir docs/operations/43. La revisión puede investigar y proponer; no cambia decisiones aprobadas, main, merges, proveedores, pagos, infraestructura ni software de producción.


## 9. Parámetros y contratos obligatorios

Antes de implementar cifras, revisar docs/status/44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md. Si el parámetro está PENDING/DISABLED, no inventar un valor ni activar la función. Todo módulo sigue docs/architecture/45_MODULE_CONTRACT_TEMPLATE_AND_INTEGRATION_RULES.md: ficha, dueño de datos, API, eventos, permisos, transacciones, idempotencia, modo offline, errores, métricas, migración, tests y rollback. La documentación deja el estado SPECIFIED hasta que haya código y pruebas.


## 10. Alcance de implementación vigente

NC-067–NC-073 y docs/implementation/48–49 superseden cualquier frase anterior que diga que el proyecto solo puede investigar/diseñar. El agente queda autorizado a preparar e implementar fases de producción **solo dentro de `Lean031110/NEMESIS_Cuba`**. En el repositorio padre `NEMESIS_MCA` no se añade backend ni secretos; el desarrollo de producción corresponde a este repositorio público `NEMESIS_Cuba`. La fuente única de orden de trabajo es 48; el prompt ejecutable es 49. El motor seleccionado es Phaser 4 + TypeScript y el backend objetivo Node.js LTS + Fastify + PostgreSQL. El documento 47 gobierna toda la interfaz.

## Estado de publicación (2026-12-07)

P1.1 y P2 están **implementados y publicados en ramas con PR Draft**, validados en local contra
PostgreSQL 17.7 y 18.0 y con GitHub Actions en verde sobre los commits publicados:

- P1.1: `feat/p1-api-migrations-worker` @ `e514118` → PR #15 (Draft, base
  `hardening/outbox-lease-expiry-heartbeat`).
- P2: `feature/p2-authoritative-player-movement` @ `6df31b0` → PR #17 (Draft, base la rama P1).

Nada está fusionado ni desplegado. Dos cosas **no** están conseguidas y no deben presentarse como
tales: la autenticación de jugador en producción (401 sin proveedor de identidad; diseño en
`docs/architecture/73_PLAYER_SESSION_IDENTITY.md`) y la verificación visual del juego en navegador
(`docs/status/74_BROWSER_VISUAL_STATUS.md`). Informe completo: `docs/status/72_DELIVERY_REPORT_P1_P2.md`.

## P2.1 — Identidad propia y jugabilidad real (2026-12-07)

- La identidad es propia: cuenta (usuario, correo, contraseña) y personaje separados. El `player_id`
  es el `character_id` de la sesión; nunca se acepta del cliente.
- Contraseñas Argon2id (OWASP); sesiones con cookie `__Host-` HttpOnly y CSRF por sesión.
- Correo por interfaz desacoplada: `capture` solo en pruebas/desarrollo, `disabled` en producción
  hasta configurar `MAIL_TRANSPORT=smtp` + `SMTP_URL`. Sin transportista válido no hay registro
  público.
- Migración aditiva `0004_account_identity.sql`; no se toca 0001–0003.
- Comandos: `npm run test:auth` (PostgreSQL real), `npm run bench:auth`, `npm run test:e2e`
  (Chromium real; en CI instala dependencias con `playwright install --with-deps chromium`).
- El contrato de movimiento usa ETag fuerte y 412 para versión obsoleta. No se reintroduce 409 para
  ese caso.
- La zona sigue siendo TEST_ONLY. No se inventan parámetros geográficos, velocidades ni economía.
