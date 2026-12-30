# Registro de decisiones — NÉMESIS CUBA

Las decisiones provisionales no se convierten en definitivas hasta que exista evidencia y aprobación cuando corresponda.

**Reglas de lectura vigentes (actualización 2026-12-28):**
- Las decisiones NC-101–NC-105 y `docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md` superseden cualquier regla histórica de congelación del reloj durante la siesta, pausa global o control cardinal como mecánica principal. Al corte `main@d1a0ccd5`, NC-101/102 están integradas mediante `0032_continuous_world_clock.sql`; NC-103/NC-105 están integradas mediante #110/`0031_player_destination_route.sql`; NC-104 conserva alcance parcial y requiere evidencias específicas de interacción por proximidad.
- NC-068 supersede el ranking preliminar de motores: Phaser 4 + TypeScript es la selección de producción web; Godot/Defold no se mantienen como alternativas activas.
- NC-072 supersede NC-060: Workers Builds + Static Assets + Worker Previews es la ruta elegida; no usar Pages como recomendación vigente.
- Las menciones históricas a repositorio privado describen la decisión inicial de migración, no la visibilidad actual. `Lean031110/NEMESIS_Cuba` es público en el corte actual; no cambiar la visibilidad sin autorización específica.
- Para la precedencia entre documentos, estados de implementación y snapshots, seguir `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`.

| ID | Fecha | Decisión / requisito | Estado | Motivo / siguiente paso |
|---|---|---|---|---|
| NC-001 | 2026-12-02 | Mantener el expediente documental inicial de NÉMESIS CUBA separado conceptualmente dentro de NEMESIS_MCA durante la documentación | **Histórica; supersedida por NC-066/067** | El corpus y el código de producción se migraron a `Lean031110/NEMESIS_Cuba`; NEMESIS_MCA queda como referencia histórica. |
| NC-002 | 2026-12-02 | Separar la producción de videojuego de NEMESIS_MCA y conservar avisos/licencia adecuados antes de release | **Repositorio independiente ejecutado; gate legal de distribución pendiente** | `Lean031110/NEMESIS_Cuba` existe y es público al 2026-12-28. La visibilidad privada exigida inicialmente quedó supersedida; la licencia/avisos no equivalen a aprobación legal de distribución. |
| NC-003 | 2026-12-02 | Mundo nacional compartido con 15 provincias y municipio especial | Provisional | Verificar lista completa de municipios y datos primarios |
| NC-004 | 2026-12-02 | Plataforma inicial navegador, mobile-first | Provisional | Comparar stack, coste y rendimiento móvil |
| NC-005 | 2026-12-02 | Motor propio de reglas/economía; reutilizar bibliotecas maduras de infraestructura | Aprobada como principio | Reduce riesgo sin renunciar a sistemas originales |
| NC-006 | 2026-12-02 | Estado inteligente inicial determinista y no basado en LLM | Aprobada como principio | Auditoría y reproducción de decisiones |
| NC-007 | 2026-12-02 | Separar Némesis Bank comercial, Banco Central Némesis (BCN) monetario y Tesorería fiscal | Aprobada como principio | Némesis Bank gestiona cuentas/préstamos; BCN regula liquidez/política monetaria; Tesorería recauda/gasta presupuesto. Docs 04 y 37 |
| NC-008 | 2026-12-02 | Hora de juego 1:1 y presentación con America/Havana | **Confirmada y precisada por NC-101/102** | El reloj del servidor es continuo 1:1; no hay pausa global ni individual y el descanso no compensa tiempo. |
| NC-009 | 2026-12-02 | Módulos con contratos versionados, flags, migraciones expand/contract y rolling deploy | Aprobada como objetivo | No prometer cero downtime con una sola instancia |
| NC-010 | 2026-12-02 | Primera fase no incorpora chat por provincia | Aprobada por alcance | Diseñar contratos y añadir después de seguridad/moderación |
| NC-011 | 2026-12-02 | Los instrumentos de inversión iniciales son ficticios y no se conectan a dinero real | Aprobada como salvaguarda | No confundir inversión simulada con servicios financieros |
| NC-012 | 2026-12-02 | El username es el identificador público; nombre completo/teléfono se mantienen privados | Aprobada | Datos personales solo con finalidad y acceso restringido |
| NC-013 | 2026-12-02 | La presentación del mundo será 2D; la proyección/cámara concreta se decidirá mediante prototipo y benchmark | Aprobada | No desarrollar renderizado 3D |
| NC-014 | 2026-12-02 | La siesta dura 30 segundos reales y recupera energía parcialmente sin adelantar ni retrasar el reloj mundial | Aprobada; interpretación temporal supersedida y detallada por NC-101/102 | El tiempo mundial y las necesidades siguen avanzando durante la siesta; no congelar ni compensar el tiempo individual. Magnitud/enfriamiento/límites mediante balanceo y doc 44 |
| NC-015 | 2026-12-02 | Username y correo son obligatorios; nombre completo y teléfono son privados y solo se recopilan si existe necesidad justificada | Aprobada | Minimización, finalidad y acceso restringido |
| NC-016 | 2026-12-02 | CUP es la moneda principal ficticia; NEM premium con usos inicialmente no productivos | **Supersedida por NC-026** | Se conserva el historial; el nuevo modelo de tres saldos se define en NC-026 y documento 25 |
| NC-017 | 2026-12-02 | El personaje tendrá salud, energía, alimentación, ánimo, reputación y estatus social diferenciados | Requisito de diseño aprobado | Definir escalas y balance sin castigar desconexión ni convertir estatus en compra |
| NC-018 | 2026-12-02 | Movimiento por mapa táctil, visitas y transporte interurbano con guagua, carro propio y particular | Diseño aprobado; control principal especificado por NC-103 | El input principal es tocar/clicar un destino caminable; el servidor determina ruta, velocidad y posición. Transporte conserva contratos propios de doc 16. |
| NC-019 | 2026-12-02 | Comercio entre provincias con precios regionales influenciados por origen, demanda y logística | Requisito de diseño aprobado | Evitar arbitraje fácil con costes, stock, carga, tiempo y trazabilidad |
| NC-020 | 2026-12-02 | Red social textual con reels, publicaciones, interacción, promoción y recompensas a creadores | Requisito de diseño aprobado; monetización pendiente | Recompensas CUP presupuestadas por audiencia auténtica; no pagar por seguidores brutos ni alcance comprado con NEM |
| NC-021 | 2026-12-02 | La Calle, casino, lotería y dominó forman parte del diseño de ocio/bajo mundo | Requisito conceptual aprobado; casino/lotería bloqueados | Priorizar dominó casual; juegos de azar requieren gate legal/edad/plataforma; jamás usar NEM ni premios reales |
| NC-022 | 2026-12-02 | PWA instalable con caché local temporal, bandeja de notificaciones de 24 horas y sincronización segura | **PARTIAL (2026-12-09): bandeja, API, worker, retención, teléfono y sincronización IMPLEMENTED + VERIFIED; caché PWA offline pendiente** | El servidor conserva autoridad; acciones económicas y apuestas no funcionan offline. Evidencia: migraciones `0018_notifications.sql` y `0019_notification_retention_and_chat_mute.sql`, `packages/notifications`, `tools/notifications-lab/run.mjs` (26 pruebas, PostgreSQL real) y `tools/e2e/run.mjs` (3 viewports + dos jugadores + barrio); ver `docs/notifications/README.md` |
| NC-023 | 2026-12-02 | Teléfono con carpetas reordenables, modo predefinido/personalizado y widgets configurables | Requisito de diseño aprobado | Apps esenciales accesibles; widgets solo muestran fuentes de datos implementadas |
| NC-024 | 2026-12-02 | Panel de administración con estadísticas, auditoría y herramientas de decisión; anuncios y avisos de actualización explicados | Requisito de diseño aprobado | RBAC, doble control en acciones de alto riesgo y anuncios con límites de frecuencia |
| NC-025 | 2026-12-02 | Avatar personalizable, distintos tipos de vivienda, decoración interior y hogares/familias voluntarios | Requisito de diseño aprobado | Propiedad única, permisos, privacidad; menores/parentalidad quedan bloqueados hasta política de salvaguarda |
| NC-026 | 2026-12-02 | Rediseñar economía en CUP libre, NEM premium y CUP-R restringido; conversión unidireccional NEM→CUP-R en CADECA | Diseño aprobado; pagos apagados | Catálogo CUP-R endurecido por NC-055: solo cosméticos/no comerciables/entretenimiento opcional; no liberar CUP ni dar ventaja |
| NC-027 | 2026-12-02 | Tasa NEM→CUP-R variable, con modo automático o manual auditado | Diseño aprobado; fórmula pendiente de simulación | Índice de cesta y poder adquisitivo, promedio móvil, límites, spread, doble aprobación manual y sin retroactividad |
| NC-028 | 2026-12-02 | Estilo Costumbrismo Pixel Caribeño y cámara top-down oblicua 3/4 | **Histórica; supersedida visualmente por NC-107** | Se conserva como referencia de la dirección anterior; sus tiles 16×16 y cámara 3/4 no son instrucciones vigentes de producción artística. |
| NC-029 | 2026-12-02 | Phaser 4 + TypeScript como candidato principal web; Godot 4 como comparador | **Histórica; supersedida por NC-037 y NC-068** | La recomendación provisional Godot de NC-037 queda también supersedida por NC-068. Ver docs 27 y 48. |
| NC-030 | 2026-12-02 | NPC nacionales simulados por niveles y motor de IA estatal determinista/event-driven | **IMPLEMENTED + VERIFIED (2026-12-09): detalle visible y lote fuera de cámara; agregado nacional PLANNED** | Seis NPC con rutinas, percepción, cola durable, lease, idempotencia y pathfinding; el agregado nacional y la economía NPC siguen pendientes. Evidencia: migración `0020`, `tools/npc-lab/run.mjs` y E2E de tres viewports |
| NC-031 | 2026-12-02 | Clima por provincia con fuente oficial, simulación o override manual | Requisito de diseño aprobado | INSMET como fuente primaria a validar; TTL, fallback y no presentar datos obsoletos como actuales |
| NC-032 | 2026-12-02 | Progresión empresarial ficticia: TCP comienza con hasta 3 negocios; ampliar exige hitos y cambio de categoría MiPyME | Requisito de diseño aprobado | Regla lúdica, no afirmación legal; títulos/responsable cualificado para actividades técnicas |
| NC-033 | 2026-12-02 | Clasificados tipo Revolico, mercado P2P con escrow, compra estatal finita y alquiler de activos | Requisito de diseño aprobado | Listing único, stock reservado, contratos y ledger; evitar estafa y doble venta |
| NC-034 | 2026-12-02 | Edad inicial 18–25, relaciones consentidas, familia NPC y sucesión de personaje | Diseño aprobado; parámetros pendientes | Un año por dos días es hipótesis de prototipo; la cuenta persiste tras muerte del personaje |
| NC-035 | 2026-12-02 | Ruleta gratuita, recompensas diarias, referidos por hitos, encuestas/eventos y reportes de emergencia | Requisito de diseño aprobado | Premios CUP presupuestados, sin compra de giros premium, controles anti-farming y revisión de reportes |
| NC-036 | 2026-12-02 | Robos ficticios entre jugadores limitados a CUP libre en posesión, con máximo 30% por incidente y cooldown | Diseño conceptual aprobado; balance pendiente | No afecta banco/NEM/CUP-R; protección de novatos, zonas seguras, evidencia, denuncia, apelación y anti-acoso |
| NC-037 | 2026-12-02 | Godot 4 es el candidato preferido provisional; Phaser 4 segundo candidato y Defold tercero para benchmark | **Supersedida por NC-068** | Recomendación provisional histórica basada en evaluación documental 27; no se usa como decisión vigente. NC-068 fija Phaser 4 para la primera implementación. |
| NC-038 | 2026-12-02 | El apartado gráfico debe ser sencillo, ligero y 2D; la inmersión debe venir de ambiente, sonido, rutinas NPC, ciclos horarios, clima e interacciones, no de gráficos de alta potencia | **Dirección aprobada por el propietario** | Evitar 3D, shaders/postprocesado pesados y efectos costosos; priorizar legibilidad, rendimiento en Android modesto y contenido vivo. Evaluación y benchmark visual se ajustan en documento 27 |

| NC-039 | 2026-12-02 | Fachadas residenciales compartidas para todos; viviendas como unidades finitas con interiores privados instanciados | Diseño aprobado | Evitar duplicación del mapa y mantener privacidad/interiores; documento 30 |
| NC-040 | 2026-12-02 | Separar Revolico informal P2P de Mercado Estatal formal de precio fijo y cupo | Diseño aprobado | Stock real, escrow P2P; compra estatal con calidad, presupuesto y necesidad; documento 31 |
| NC-041 | 2026-12-02 | Toda compraventa completada de inmueble paga impuesto de transmisión a Tesorería | Diseño aprobado; tasa pendiente | Escrow, cierre único, tasa configurable y recibo; documento 30 |
| NC-042 | 2026-12-02 | Simular sistema eléctrico mediante generación regional, subestaciones y circuitos de barrio | Diseño aprobado | Proteger cargas esenciales y no presentar cortes ficticios como datos reales; documento 30 |
| NC-043 | 2026-12-02 | El hogar administra medidor, consumo, equipos, factura, solar y baterías | Diseño aprobado | Apagones afectan confort/ánimo gradualmente; no P2W ni castigos irreversibles; documento 30 |
| NC-044 | 2026-12-02 | Cama restaura 100% hasta 3 veces/día; siesta 30 s parcial y decreciente tras 3; sofá ilimitado pequeño; café/energizante consumible | Diseño aprobado; cifras finas en balance | No modifica reloj mundial, no permite superar energía máxima; documentos 30 y 07 |
| NC-045 | 2026-12-02 | Bodega entrega mandado semanal limitado al hogar, consumible desde casa | Diseño aprobado | Un paquete por hogar/periodo, trazabilidad e idempotencia; documento 31 |
| NC-046 | 2026-12-02 | Remesa virtual cada 3 horas, recogida en correos durante 30 minutos y sin acumulación | Diseño aprobado; importe/elegibilidad pendientes de simulación | Cuenta emisora presupuestada, un sobre por ciclo, scheduler durable; documentos 31 y 07 |
| NC-047 | 2026-12-02 | Establecimientos mínimos por escala urbana y aeropuerto/terminal aéreo de juego en cada capital provincial | Diseño aprobado | Los servicios son funcionales; subestaciones por ciudad, generación regional; documento 28 |
| NC-048 | 2026-12-02 | Misiones de historia, trabajo, negocio, suministro, comunidad, educación, social, exploración y legado; eventos variados y encuestas semanales | Diseño aprobado | Contenido no genera CUP sin presupuesto ni castiga ausencias; documento 29 |
| NC-049 | 2026-12-02 | Elecciones ficticias para representación de barrio y dirección municipal | Diseño aprobado; calendario/umbral pendientes | Voto secreto, elegibilidad auditada y poderes limitados con presupuesto; no es sistema electoral real; documento 29 |
| NC-050 | 2026-12-02 | Diseñar solicitud manual de compra NEM y donaciones separadas; administración verifica y aprueba | Diseño aprobado; pago bloqueado hasta gate legal/proveedor | Transfermóvil no está integrado ni se asume API; acreditación idempotente solo tras verificación; documento 33 |
| NC-051 | 2026-12-02 | Dashboard con estadísticas, errores de cliente, reportes, anuncios, sanciones y límites auditados | Diseño aprobado | Logs saneados, RBAC, apelación y ninguna sanción automática por crash; documento 33 |
| NC-052 | 2026-12-02 | Financiar servidor con cosméticos, donaciones y publicidad/sponsor cuando sea admisible; nunca P2W | Diseño aprobado; monetización real pendiente | Anuncios de CUP son sumideros ficticios, no ingresos reales; documento 33 |
| NC-053 | 2026-12-02 | Viajes con ruta/tiempo y duración máxima objetivo de 3 minutos; minijuego opcional en trayectos largos | Diseño aprobado; balance pendiente | Comprimir escala de viaje sin teletransporte; minijuego no altera economía; documentos 16 y 31 |
| NC-054 | 2026-12-02 | Cada app, edificio y mecánica tendrá manual y tutorial contextual | Diseño aprobado | Explicar qué es, para qué sirve, cómo funciona, coste, requisitos, privacidad y solución de errores; documento 34 |

| NC-055 | 2026-12-02 | Endurecer el catálogo CUP-R contra pay-to-win indirecto: cosméticos, decoración, coleccionables no comerciables y entretenimiento opcional solamente | Diseño aprobado; categorías y tasa aún sujetas a simulación | Excluir transporte, comida esencial, electricidad, ahorro, préstamos, trámites, inventario, publicidad, votos y todo servicio que libere CUP; docs 25 y economy/41 |
| NC-056 | 2026-12-02 | Social graph con perfiles editables/compartibles, amistad mutua, comunidades, salas de texto, fiestas, regalos y ranking provincial | Diseño aprobado; módulos se activan por fase | Perfil con privacidad por campo; no mostrar saldos/PII; moderación, bloqueos, límites y anti-farming; doc social/36 |
| NC-057 | 2026-12-02 | Némesis Bank comercial separado del BCN y Tesorería; cuentas de ahorro y préstamos por fases | Diseño aprobado; funciones de crédito bloqueadas hasta simulación | Ahorro sin interés al inicio; préstamo CUP basado en solvencia interna, liquidez, ledger y límites; doc economy/37 |
| NC-058 | 2026-12-02 | Radio futura con emisoras gratuitas y de pago/alquiler, música con derechos; audio distribuido por CDN y no por stream del backend de simulación | Diseño aprobado; derechos pendientes | No integrar canciones comerciales sin derechos de composición/master y videojuegos/radio; catálogo autorizado, descarga local/CDN; doc audio/38 |
| NC-059 | 2026-12-02 | Pantallas de carga, errores, pérdida de conexión, reconexión, modo degradado y fallback obligatorios | Diseño aprobado; implementación pendiente | Backoff/jitter, HTTP fallback, no confirmar acciones sensibles offline ni duplicar operaciones; doc ux/39 |
| NC-060 | 2026-12-02 | Cloudflare Pages GitHub integration como ruta recomendada para previews/staging del frontend | Supersedida por NC-072 | Alternativa válida para sitios estáticos; la decisión vigente es Workers Builds + Static Assets, tras la recomendación oficial más reciente de Cloudflare para nuevas apps Git-connected. |
| NC-061 | 2026-12-02 | Checklist de preparación y revisión diaria de documentación/estado | Diseño aprobado; automatización diaria creada y activa | Solo marcar VERIFIED con pruebas reproducibles; no cambiar main, no merge, no desplegar ni gastar; docs status/42 y operations/43 |
| NC-062 | 2026-12-02 | Mantener un registro de parámetros y gates: no inventar valores económicos, temporales, de capacidad, sociales o de moderación | Diseño aprobado | Valores PENDING/DISABLED no permiten producción; usar snapshots de reglas y aprobaciones; doc status/44 |
| NC-063 | 2026-12-02 | Todos los módulos deben cumplir un contrato uniforme de datos, API, eventos, permisos, transacciones, idempotencia, offline, observabilidad, tests y rollback | Estándar de ingeniería aprobado | Monolito modular, dueños de datos y contratos versionados; doc architecture/45 |
| NC-064 | 2026-12-03 | El propietario autoriza iniciar la base jugable (vertical slice F1/F2) en la rama `game/nemesis-cuba-foundation-2026-12-02`, con prototipo local, logotipo original y documentación reorganizada | Aprobada y ejecutada en esa rama | No autoriza servidor público, multijugador, pagos, NEM, casino, despliegue ni merge a main. NC-002 (licencia/repositorio) sigue abierta para producción. Evidencia en doc 46 |
| NC-065 | 2026-12-03 | Stack del prototipo: TypeScript + React + Vite con renderizador 2D propio sobre Canvas; núcleo de simulación local separado de la interfaz | Aprobada solo para el prototipo | Canvas no es el motor de producción; NC-068 selecciona Phaser 4 + TypeScript. No se asume que GameWorld pueda trasladarse sin rediseño; ver NC-071 y docs 46, 48 y 50 |
| NC-066 | 2026-12-03 | `docs/README.md` es la puerta de entrada única: registro completo 01–50, estados documentales, precedencia y árbol de carpetas; se añaden `docs/implementation/46`, `docs/status/CONSISTENCY_REPORT_2026-12-03.md` y `brand/` | Aprobada | Evitar que documentos históricos contradigan fuentes canónicas. Los documentos 01–35 se conservan en la raíz por enlaces |


| NC-067 | 2026-12-02 | El código de producción vive en un repositorio independiente de NEMESIS_MCA | Ejecutada; visibilidad pública comprobada al 2026-12-17 | La separación de repositorios evita mezclar la licencia PolyForm Strict del repo histórico. La instrucción inicial de mantener privado fue supersedida por la decisión del propietario de publicar `Lean031110/NEMESIS_Cuba`; no cambiar visibilidad por iniciativa del agente. |
| NC-068 | 2026-12-02 | Phaser 4 + TypeScript es el motor visual seleccionado para el cliente web; React + Vite gestiona portal, teléfono y paneles | Aprobada como objetivo de producción; benchmark de aceptación obligatorio | El producto es navegador/PWA mobile-first; Phaser es HTML5 nativo y soporta WebGL/Canvas y TypeScript; reabrir solo ante evidencia objetiva de incumplimiento; docs 27 y 48 |
| NC-069 | 2026-12-02 | Backend Node.js LTS + TypeScript + Fastify, PostgreSQL y monolito modular; scheduler durable y outbox/inbox en PostgreSQL | Aprobada como arquitectura inicial | No introducir Redis, Kafka, Kubernetes ni microservicios sin métricas que lo justifiquen; doc 48 |
| NC-070 | 2026-12-02 | Documento 47 es la especificación canónica de UI para portal, juego, teléfono, responsive, accesibilidad y estados | Aprobada | Todas las vistas nuevas deben cumplir doc 47 y añadir capturas, pruebas visuales y manuales; doc 48 |
| NC-071 | 2026-12-02 | El prototipo React/Canvas de NEMESIS_MCA es referencia local y no código de autoridad de producción | Aprobada | Auditar KEEP/REFACTOR/REWRITE/DISCARD; GameWorld y localStorage no gobiernan cuentas/dinero online; el ledger local necesita reforzar idempotencia e integridad; docs 46 y 48 |
| NC-072 | 2026-12-02 | Cloudflare Workers Builds + Workers Static Assets se elige para previews automáticas del frontend; GitHub Actions mantiene CI | Aprobada para staging; requiere autorización del propietario | Cada push a branch/PR autorizado crea o actualiza Worker Preview aislada; Free: 3.000 min de build/mes, 1 build concurrente, 20 min timeout según documentación; backend MMO se despliega aparte. Wrangler >=4.135.0; docs 40 y fuentes oficiales |
| NC-073 | 2026-12-02 | 100% de criterios de aceptación deben tener pruebas trazables; umbral inicial de cobertura 85% general y 95% módulos críticos | Aprobada como estándar de calidad | Cobertura no prueba ausencia de bugs; combinar unit, property/fuzz, integración PostgreSQL, E2E, seguridad, carga, reconexión, accesibilidad y dispositivo real; docs 45 y 48 |


| NC-074 | 2026-12-03 | Primera entrega de Fase A en la rama `feature/phase-a-foundation` del repositorio privado: estructura monorepo (apps/web, apps/admin, services/api, services/worker, packages/domain, packages/contracts, packages/config, db/migrations, tests, assets), TypeScript estricto, ESLint+Prettier, Vitest, Docker Compose, `.env.example`, CI de GitHub Actions y licencia/avisos con derechos reservados | Aprobada técnica (dentro de la especificación 49 §5A); pendiente de revisión y fusión del titular | Sin fusionar; sin despliegue; la CI se entrega como plantilla con activación por el titular (NC-079). Evidencia local en doc 53 §5 |
| NC-075 | 2026-12-03 | Matriz de reutilización del prototipo entregada (doc 51): ledger→REWRITE, persistence→DISCARD, clock→KEEP (portado con pruebas nuevas), geo/sim/WorldCanvas→REWRITE, jobs/Phone/App/styles→REFACTOR, tests→referencia; nada migra como autoridad | Aprobada técnica | El prototipo permanece en NEMESIS_MCA como referencia (NC-071); la eliminación/archivado requiere sustituto y revisión del titular |
| NC-076 | 2026-12-03 | La matriz de trazabilidad de requisitos (doc 52) es el inventario canónico con IDs estables REQ-*: toda historia futura declara sus REQ IDs y pruebas trazadas; dominios A/B/C/D/E/SEC/UI/SYS | Aprobada técnica | Gobernanza en doc 52 §10; cobertura objetivo por NC-073 |
| NC-077 | 2026-12-03 | Se restauraron los 8 `README.md` de subcarpeta que faltaban en la migración documental, corrigiendo dos contradicciones históricas (Godot→Phaser 4 por NC-068; Pages→Workers Builds por NC-072) | Aprobada técnica | Registro de la restauración y sus diferencias en doc 53 §6 y MIGRATION.md |
| NC-078 | 2026-12-03 | Fase A mantiene los workspaces desacoplados (sin imports entre paquetes aún): el cableado entre módulos llega en Fase B con referencias de proyecto o empaquetado; el lockfile queda pendiente de comprometer (REQ-A-010 BLOCKED) y la CI usa `npm install` mientras tanto | Aprobada técnica; limitación registrada | El agente no puede transferir el lockfile generado (tamaño); el titular o un workflow dedicado lo compromete; reproducibilidad parcial cubierta por .nvmrc y rangos de versión |
| NC-079 | 2026-12-03 | La integración GitHub del agente no tiene el permiso «workflows»: los archivos bajo `.github/workflows/` no se pueden crear ni modificar por el agente (403 verificado en dos intentos en la misma rama donde el resto de escrituras funciona). La CI se entrega como plantilla exacta en `docs/operations/CI_SETUP.md`; el titular la activa creando `.github/workflows/ci.yml` con ese contenido o concediendo el permiso a la App para que el agente lo escriba en un commit de seguimiento | Limitación registrada; REQ-A-005 parcialmente BLOCKED hasta esa acción | Ver doc 53 §4 y §7; sin afectación del resto de la fundación |
| NC-080 | 2026-12-03 | Mantener la PR #1 de Fase A en Draft hasta validar con Node 22/npm 10, generar lockfile real, activar CI verde, probar Compose y verificar protección de `main` | Decisión del titular aprobada | No fusionar por `mergeable=true`; no alterar main; gates y evidencia en doc 54 |
| NC-081 | 2026-12-03 | Cloudflare Workers Builds + Static Assets + Worker Previews será la vía de preview del monorepo privado; solo `apps/web` se previsualiza y `apps/admin` queda local/protegido hasta autenticación | Aprobada para preparación; no conectada | Repo raíz, workspace `@nemesis/web`, salida `apps/web/dist`; producción bajo rama release protegida, no deploy de main; GitHub Pages Free no encaja con repo privado; docs 40 y 54 |

| NC-082 | 2026-12-06 | `runMigrations()` es la única autoridad transaccional: las migraciones no contienen `BEGIN/COMMIT` y el parseo las rechaza | Aprobada técnica P1.1 | Prueba de fallo a mitad y de fallo del historial con PostgreSQL real; `0001/0002` no estaban aplicadas en ningún entorno persistente |
| NC-083 | 2026-12-06 | El reloj del mundo avanza 1:1 con el tiempo real desde el epoch persistido; el sondeo no avanza ticks | Aprobada técnica P1.1 (doc 07) | Avance atómico y serializado por fila; recuperación en bloques acotados sin deriva; `world.tick` durable e idempotente |
| NC-084 | 2026-12-06 | `/ready` exige versión, nombre y checksum de las mismas migraciones que ejecuta el migrador; producción no arranca con lista vacía | Aprobada técnica P1.1 | Motivos enumerados; prueba con `server.ts` real y PostgreSQL real |
| NC-085 | 2026-12-06 | P2 usa una sola autoridad de movimiento: transacción directa en la API (sin cola ni segundo estado en React) | Aprobada técnica P2 | Intención + `If-Match` + `Idempotency-Key` + secuencia; evento versionado en la misma transacción |
| NC-086 | 2026-12-06 | Sin proveedor de identidad real, la ruta de movimiento permanece con `DenyAllPrincipalResolver` (401); prohibido un modo de desarrollo que la abra | Aprobada por seguridad | `StaticTokenPrincipalResolver` solo existe en pruebas; no hay variable de entorno que lo active |

| WK-001 | 2026-12-07 | El World Kernel se construye como `@nemesis/kernel` sobre `@nemesis/runtime` y el hardening de outbox existente; no crea un segundo reloj, scheduler, worker ni outbox. La integración inicial expone registry, buses, process manager, coordinador temporal y health manager. | Implementación inicial en `feature/world-kernel-foundation`; 5 pruebas Kernel y suite heredada 60/60 PASS localmente; PR Draft nueva pendiente | Persistencia Kernel, envelope transaccional completo, laboratorio causal TEST_ONLY, PostgreSQL/CI y benchmark siguen pendientes; los adaptadores de dominio reales no se habilitan |
| WK-002 | 2026-12-07 | El laboratorio causal del Kernel se implementa como adaptador `TEST_ONLY` sobre el Event Bus existente para probar la cadena energía→fábrica→inventario→mercado→hogar→indicadores→gobierno; las colas de fallo son pedagógicas y no sustituyen outbox/inbox. | Verificado localmente: 8/8 pruebas Kernel PASS y typecheck PASS | Persistencia específica, transacción Event Bus/outbox, reintentos durables, carga y CI siguen NOT TESTED; no habilitar dominios productivos |
| WK-003 | 2026-12-07 | El Event Bus separa el historial persistido del estado de entrega por consumidor: un fallo queda reintentable, una entrega exitosa no bloquea a otros consumidores y un evento inválido no se entrega. La interfaz de entregas queda preparada para un adaptador PostgreSQL. | Verificado localmente: 9/9 pruebas Kernel PASS y typecheck PASS | El registro de entregas todavía es en memoria; persistencia durable por mundo/evento/consumidor y dead-letter quedan NOT TESTED |

## Decisiones aún pendientes del propietario o de evidencia

1. Simular fórmula de tasa y límites CUP-R, con el catálogo restrictivo de NC-055 y pruebas de sustitución económica.
2. Mantener artículos premium sin ventajas económicas/competitivas; cualquier excepción reabre NC-055 y exige análisis P2W.
3. Proveedor, territorios, método de pago, edad, topes y política de devolución para NEM; revisar restricciones y no usar datos falsos.
4. Edad mínima y política de menores; romance solo entre personajes adultos.
5. Cumplimiento del benchmark de aceptación Phaser 4 en Android modesto y navegador móvil; solo reabrir NC-068 si no alcanza los umbrales.
6. Ritmo de envejecimiento y sucesión; dos días por año es hipótesis de prueba.
7. Tasa/catálogo CUP-R, presupuesto de recompensas, límites de ruleta y referidos.
8. Fórmula de robo, cooldown, probabilidad de detección, zonas seguras y sanciones.
9. Disponibilidad, licencia y método de ingestión de datos INSMET.
10. Provincias/ciudades y densidad de interiores del primer vertical slice.
11. Presupuesto mensual y concurrencia objetivo.
12. Términos de usuario final, política de contribuciones y revisión de licencias de terceros; reserva de derechos y avisos aplicables continúan como gate. El repositorio independiente existe y es público al corte actual; no tratar privacidad del repositorio como gate vigente.
13. Contratos de música por composición/master y territorios antes de radio premium.
14. Solvencia, intereses y criterios numéricos de préstamo/ahorro tras simulación.
15. Reglas de retención de chat, consentimiento y moderación antes de salas públicas.
16. Dominio final y cuenta Cloudflare; el modelo de preview está decidido por NC-072. Verificar si Worker, Preview URL, dominios y conexión Git existen en la cuenta actual; esta comprobación no depende de que el repositorio sea privado.
17. Lockfile real del monorepo comprometido y `npm ci` validado con Node 22/npm 10 (REQ-A-010).
18. Verificar que los workflows actuales de `.github/workflows/` se ejecutan y que los checks requeridos pasan sobre el HEAD/PR que se vaya a integrar. La limitación NC-079 pertenece al intento de Fase A de 2026-12-03; no duplicar la plantilla histórica de `docs/operations/CI_SETUP.md`.
19. Verificar Docker Compose en un host reproducible y comprobar branch protection/checks requeridos de `main`; no afirmar esos gates cerrados sin evidencia actual.
20. Verificar/autorizar la GitHub App de Cloudflare para `Lean031110/NEMESIS_Cuba`, crear o comprobar Worker Preview y probar push/URL. Mantener `apps/admin` fuera de preview pública hasta que su aislamiento/autorización esté aceptado (NC-081).

NC-016 y NC-029 se conservan como historial supersedido por NC-026 y NC-037. NC-037 queda a su vez sustituida como recomendación de motor por NC-068. NC-064–NC-081 conservan las decisiones y entregas técnicas históricas de Fase A; los estados de ramas/PR, permisos de GitHub y staging que allí se describen son snapshots, no instrucciones actuales. `NC-067` se ejecutó como repositorio independiente y su requisito inicial de privacidad quedó supersedido: el repositorio es público al corte 2026-12-28. NC-072 mantiene Workers Builds + Static Assets + Worker Previews como ruta seleccionada. NC-079 registra una limitación inicial de la integración GitHub; los workflows actuales existen y deben revisarse directamente. Los pagos reales, los parámetros TEST_ONLY y los gates legales/económicos siguen condicionados a sus decisiones y evidencias.

## Decisiones P2.1 — Identidad propia y experiencia jugable (2026-12-07)

| ID | Decisión | Estado | Consecuencia |
|---|---|---|---|
| NC-082 | NÉMESIS CUBA usa **identidad propia** (usuario, correo y contraseña), sin dependencia obligatoria de proveedores externos y sin jugadores anónimos | Aprobada por el propietario | Implementada en la rama `feature/p2-account-auth-browser-e2e` |
| NC-083 | Contraseñas con **Argon2id** (`m=19 MiB`, `t=2`, `p=1`) mediante `@node-rs/argon2` | Aprobada como requisito de seguridad | Coste medido y documentado; nunca SHA-256 directo |
| NC-084 | Sesiones administradas por el servidor con token opaco, cookie `__Host-` HttpOnly/Secure/SameSite=Lax y CSRF por sesión | Aprobada como requisito de seguridad | Rotación al autenticarse; revocación en logout y al cambiar contraseña |
| NC-085 | El correo se envía por una interfaz desacoplada; `capture` es exclusivo de pruebas y `disabled` es el valor por defecto en producción | Aprobada | Sin transportista válido no se permite registro público; no se elige proveedor por el propietario |
| NC-086 | Un personaje activo por cuenta; el `player_id` es el `character_id` de la sesión y nunca se acepta del cliente | Aprobada | Cuenta y personaje separados; ampliación a varios personajes queda para una migración aditiva futura |
| NC-087 | La versión obsoleta de movimiento responde **412** y solo se aceptan ETags fuertes | Aprobada | Coherente con RFC 9110; actualiza el contrato 71 |
| NC-088 | La validación visual se ejecuta con Chromium headless en CI, sin sustituirla por mocks | Aprobada | Arnés `tools/e2e/run.mjs`; capturas y red como evidencia |

## 2026-12-07 — Núcleo económico (misión de economía integral, rama feature/economy-core)

- **NC-090 (Conflicto respetado): CADECA es NEM→CUP-R unidireccional.** La misión
  describía cambio CUP↔NEM; los docs 25/41/44 aprobados impiden la ruta hacia
  CUP (pay-to-win indirecto). Se implementa la decisión vigente del
  propietario; sin ruta inversa en API, tipos ni pruebas. Cualquier cambio
  exige decisión explícita del propietario porque altera la monetización.
- **NC-091: doble partida con importes con signo y saldos como proyección**,
  igual que el laboratorio verificado; trigger diferido de cuadre por divisa y
  vista de conciliación. La suma de saldos por divisa es siempre 0.
- **NC-092: serialización por actor con advisory locks ordenados** antes del
  chequeo de idempotencia: elimina la carrera misma-clave (doble gasto) sin
  interbloqueos cruzados. Evidencia: 8 peticiones paralelas → 1 diario.
- **NC-093: ciclos económicos divididos en decisión determinista (runtime) y
  aplicación contable (consumidor de outbox idempotente).** El motor nunca
  ejecuta SQL del ledger; el ledger es la única autoridad de saldos.
- **NC-094: regla `economy-v0` TEST_ONLY persistida y versionada** con los
  valores de arranque (tasa 120,00 CUP-R/NEM, spread 300 bp, impuesto
  inmobiliario 400 bp, impuesto estatal 500 bp, comisión Revolico 300 bp, beca
  50,00 CUP). Ningún valor se promueve sin el proceso del doc 44.
- **NC-095: reposición estatal acotada y pagada al sector exterior.** La
  Tesorería compra la reposición (sumidero real de CUP) y el stock nunca supera
  el nivel de referencia del catálogo: no hay grifo infinito.
- **NC-096: centro de notificaciones y chat son sistemas separados.** La bandeja
  persistente es la fuente de verdad de los avisos; el chat conserva sus propios
  contadores y mensajes. Una notificación solo referencia el origen
  (`origin_type` + `origin_id` + `action_url`) y nunca duplica el mensaje. La
  generación ocurre en el servidor desde el outbox durable, con deduplicación e
  idempotencia; el destinatario se resuelve por sesión, no por un `characterId`
  del cliente. Retención de 24 horas (NC-022), preferencias por tema y avisos
  obligatorios `official`/`system`. Implementado y verificado en
  `feature/notification-system-completion` (2026-12-09), que también integra el
  teléfono de la PR #38. La caché PWA offline de lectura sigue pendiente.

## Nota de integración (rama `integration/verified-backend-foundation`, 2026-12-07)

`main` incorporó dos decisiones de producto con los identificadores NC-074 y NC-075
(identidad oficial y visión comunitaria). Las ramas técnicas usaban esos mismos
identificadores para decisiones de Fase A y P1/P2. La colisión se conserva aquí de forma
explícita, sin renumerar unilateralmente ninguna decisión aprobada:

- Producto (desde `main`): identidad oficial y visión comunitaria. Contenido canónico en
  `docs/PRODUCT_IDENTITY_AND_NAME.md` y `docs/PRODUCT_VISION_AND_COMMUNITY_SUSTAINABILITY.md`.
- Técnicas (desde las ramas de implementación): NC-074 a NC-086 documentadas arriba.

La reconciliación definitiva de identificadores corresponde al propietario; ver la rama
`governance/nc-reconciliation` y el doc 67. Este merge no elimina ninguna de las dos.


## Decisión VIS-001 — Sistema visual compartido por territorio y niveles residenciales (2026-12-09)

| ID | Fecha | Decisión / requisito | Estado | Motivo / siguiente paso |
|---|---|---|---|---|
| VIS-001 | 2026-12-09 | Todas las provincias y municipios reutilizan los mismos prefabs para estructuras del mismo arquetipo. El entorno se clasifica como interior o costero; el costero incorpora mar, litoral y playas donde la geografía lo respalde. Las viviendas usan cinco categorías visuales comunes (económica, estándar, familiar, alta y lujo): la fachada y huella son iguales para todas las propiedades de una categoría, mientras el interior se personaliza dentro de los límites de esa vivienda. | **Aprobada expresamente por el propietario — SPECIFIED; implementación y verificación pendientes** | Fuente canónica: `docs/architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md`. Se armonizan los documentos 05, 14, 21, 24, 28, 30, 48, MASTER_PROMPT y AGENT_GUIDE. No se fijan precios ni umbrales económicos en esta decisión. |

## 2026-12-09 — Autonomía NPC y renovación visual del barrio

- **NC-097: la simulación NPC es server-authoritative y durable.** El cliente
  solo dibuja posiciones confirmadas. La agenda se interpreta en
  `America/Havana` desde el reloj del mundo; la cola `npc_simulation_run` usa
  `(world_id, npc_id, cycle_key)` como idempotencia, `FOR UPDATE SKIP LOCKED`,
  lease, backoff acotado y estado `dead`. Dos workers no duplican un ciclo.
- **NC-098: la actividad NPC no contamina `runtime_events`.** El runtime tiene
  su propio checkpoint y hash encadenado. Los eventos NPC viven en
  `npc_activity_event` y se publican en `runtime_outbox` con tópico
  `npc.activity`. Insertar en `runtime_events` sin avanzar `runtime_world`
  rompe el worker y queda prohibido.
- **NC-099: los NPC no inventan economía.** `npc_provision` es consumo ficticio
  de necesidades; no es ledger, no cambia saldos y no autoriza compras. La
  capacidad `money` se declara `false` hasta que exista una cuenta económica
  NPC real.
- **NC-100: el barrio visible es una representación, no una fuente de verdad.**
  Phaser dibuja la geometría de `@nemesis/domain`; la API entrega nombre,
  posición, actividad y rutina. La lista de vecinos y el HUD son HTML; la escena
  no calcula rutinas ni colisiones de NPC. `findPath` valida la ruta antes de
  mover, y un fallo revierte la transacción.

## 2026-12-10 — Segunda pasada del frontend territorial (PR #43)

- **TERR-011: el municipio especial no es una provincia.** Isla de la Juventud
  tiene vista propia, relación directa con Cuba, cuenta como uno de los 168
  municipios y no muestra municipios subordinados.
- **TERR-012: el validador y el renderizador comparten medidas.** Ninguna config
  válida puede dibujar fuera de la escena; las huellas de parque y decoración
  viven en el modelo y las usa el renderizador.
- **TERR-013: la identidad visual de un edificio es un dato.** El arquetipo se
  asigna por id y geometría explícitos, no por índice de registro.
- **TERR-014: prefab nacional de banco.** `prefab-banco` se comparte entre
  provincias; el banco de Camagüey y el de La Habana usan el mismo `prefabId`.
  VIS-001 sigue parcial: las cinco fachadas de vivienda están pendientes.
- **TERR-015: territorio de origen tipado.** `character.origin_territory_id`
  admite solo los 16 ids de primer nivel; `GET/PUT /auth/character/origin` exige
  sesión y CSRF. Es un dato de procedencia, no la ubicación actual.

## 2026-12-12 — Economía nacional viva (misión OMEGA ECONOMY)

- **ECON-110: el ledger sigue siendo la única autoridad financiera.** La
  economía viva añade inventario, producción y relaciones económicas; no crea
  una contabilidad paralela. Toda operación con dinero termina en
  `economy_journal`.
- **ECON-111: toda mercancía tiene lote y movimiento.** No hay reposición
  arbitraria: producción, compra, transferencia, pérdida y consumo dejan
  `economy_inventory_movement` y una clave idempotente.
- **ECON-112: los ciclos son durables e idempotentes.** El worker usa el
  scheduler existente con `economy.world.daily` y `economy.world.logistics`.
  Repetir `(world, kind, cycle)` devuelve el mismo resultado y no duplica
  efectos.
- **ECON-113: la producción continúa sin jugadores.** Una instalación operativa
  sin orden activa recibe planificación recurrente por su capacidad. El jugador
  influye, pero no sostiene la economía.
- **ECON-114: los hogares NPC son cohortes agregadas.** El consumo prioriza
  necesidades, respeta presupuesto y existencias, y registra demanda
  insatisfecha. El nivel individual se reserva a NPC detallados.
- **ECON-115: precios versionados y suavizados.** No hay reprecio por compra.
  La regla combina coste, oferta, demanda, referencia, competencia y límites.
- **ECON-116: comercio exterior con cuota y pago.** La importación automática
  de combustible paga con caja de la importadora contra `EXTERNAL_SECTOR`; no
  es un grifo infinito.
- **ECON-117: parámetros `TEST_ONLY`.** Salarios, impuestos, precios, cuotas y
  presupuestos quedan versionados y marcados; no se presentan como aprobados.
- **ECON-118: administración sin escritura directa de saldos.** El panel
  económico es de lectura y las acciones pasan por casos de uso auditados.
- **ECON-119: las reservas no son inventario paralelo.** `reserveInventory`
  incrementa `reserved_units` en el lote existente y `releaseInventory` lo
  reduce. La cantidad física no cambia; toda disponibilidad se calcula como
  `quantity_units - reserved_units`, y el consumo exige que esa diferencia
  cubra la operación.
- **ECON-120: numeración de migraciones.** La economía viva usa
  `0030_economy_production.sql` para no colisionar con `0027`–`0029` de la
  línea de metabolismo e instituciones. La secuencia se mantiene contigua y
  esas migraciones se incorporan con sus checksums originales.
- **ECON-121: la misma clave de reserva no duplica existencias.** Las
  solicitudes concurrentes con la misma clave se serializan con un advisory
  lock por actor y clave; la inserción usa `ON CONFLICT` y revierte el
  `reserved_units` si otra transacción ganó. El reintento devuelve la reserva
  existente.
- **ECON-122: un almacén lleno no bloquea la logística.** La orden de compra
  elige un destino con capacidad o falla antes de crear el envío. Si el destino
  se llena antes de la llegada, la entrega se rechaza, se reembolsa al
  comprador y las mercancías vuelven al proveedor; la cola sigue procesando.
- **ECON-123: empleo y salario usan la misma población.** El desempleo y el
  salario medio NPC cuentan solo `worker_kind` `npc`/`household`, igual que
  `economy_household_cohort`. Un personaje empleado no altera el denominador de
  los cohortes ni el salario medio NPC.
- **ECON-124: una orden de producción se crea programada.** La interfaz no
  vuelve a llamar al endpoint de programación después de crearla. El store
  rechaza programar una orden que ya no está en borrador o espera.
- **ECON-125: `maxStepBp` es un límite duro.** El suelo y el techo de precio
  guían el objetivo, pero el precio final nunca varía más de `maxStepBp` en un
  ciclo. Si el límite no permite una unidad entera, el precio se mantiene.
- **ECON-126: la API usa el reloj persistido.** Las rutas económicas no
  calculan ticks con una duración local. El store lee `runtime_world.epoch_ms`
  y `runtime_world.tick_ms`, igual que el worker.
- **ECON-127: los ciclos atrasados conservan su identidad.** Los handlers usan
  `job.runAtTick` para el ciclo, la fecha y el período fiscal. El tick actual
  solo se usa para avanzar logística.
- **ECON-128: la cancelación del outbox no publica mensajes ajenos.** El
  consumidor comprueba la señal antes de cada etapa, después de aplicar y antes
  de escribir JSONL. Un reintento idempotente cierra el mensaje.
- **ECON-129: las vacantes son consultables sin administrar una empresa.** La
  lectura exige sesión de jugador; la solicitud revalida plaza, salario y
  empleo activo en el servidor.
- **ECON-130: precios y proveedores tienen lectura segura en el teléfono.**
  Los precios son datos de simulación, no precios oficiales. La vista de
  proveedores solo agrega existencias de bienes terminados o minoristas y
  precio de mercado; no expone caja ni costes internos.

## 2026-12-12 — Tiempo continuo, movimiento por destino y exploración espacial

| ID | Decisión aprobada por el propietario | Regla obligatoria |
|---|---|---|
| NC-101 | El reloj mundial nunca se detiene, ni global ni individualmente. | Retirar pausa administrativa y cualquier compensación de tiempo personal. Continuidad 1:1 en desconexión, siesta, mantenimiento y downtime; migrar filas antiguas sin perder el tiempo transcurrido. |
| NC-102 | La siesta de 30 segundos es una actividad del personaje, no una pausa. | El mundo y las necesidades continúan; el personaje descansa y recibe una recuperación configurada una sola vez al completar. |
| NC-103 | El movimiento principal es tocar/clicar terreno caminable para fijar un destino. | Teléfono por toque y PC por clic; sin botones direccionales ni joystick visual. La ruta, velocidad y posición son autoridad del servidor. |
| NC-104 | Las interacciones se habilitan por proximidad. | Los NPC, edificios, puertas, tiendas y objetos muestran acciones contextuales al acercarse; cada acción se revalida en servidor. |
| NC-105 | La cámara ofrece seguimiento y modo libre, con zoom gradual. | Rueda del ratón y pellizco táctil; el zoom controla presentación/LOD, no las reglas del mundo. |

```text
Fuente canónica: docs/architecture/WORLD_MOVEMENT_CAMERA_AND_CONTINUOUS_TIME.md. El diseño queda **SPECIFIED**; su aprobación no significa que el movimiento por destino, las interacciones o la cámara estén ya implementados. El contrato P2 cardinal y la pausa histórica deben retirarse mediante cambios versionados, migraciones y pruebas, nunca editando migraciones históricas ni realizando un bypass de seguridad.

## 2026-12-17 — Reconciliación del historial legado de staging

| ID | Decisión | Regla |
|---|---|---|
| NC-106 | El estado de staging con `0018_public_portal.sql` y `0019_admin_presence_editorial.sql` se reconcilia hacia delante con un comando explícito y manifiesto de checksums. | No se editan migraciones aplicadas ni checksums; las filas legadas se archivan completas en `schema_migration_legacy`; `character_origin.province_id` se migra a `character.origin_territory_id` antes de aplicar 0025; toda la operación es una transacción con advisory lock y requiere copia recuperable previa. |

## 2026-12-18 — Implementación en rama de NC-103/NC-105 (PR Draft #110)

| ID | Decisión de implementación | Regla |
|---|---|---|
| NC-103/impl | El movimiento por destino usa un contrato aditivo versionado con `POST /worlds/:worldId/players/me/movement/destination` y `/destination/cancel`, y la migración `0031_player_destination_route.sql`. | El servidor valida y persiste la ruta canónica, el avance y la llegada con su reloj; una sola ruta activa por personaje; sustitución atómica; el cliente solo previsualiza y consulta a ritmo acotado. El contrato cardinal sigue disponible para WASD/flechas y se conserva la idempotencia, secuencia y versión. No está integrado en `main`; base de la rama `092ff9b`. |
| NC-105/impl | Cámara con seguimiento predeterminado, modo libre por arrastre, vuelta a seguimiento y zoom gradual (rueda, pellizco, botones). | Los gestos distinguen toque, arrastre y pellizco; el arrastre no fija destino ni mueve al personaje; el zoom solo cambia presentación y se acota al mapa. Verificación física en dispositivo táctil modesto pendiente. |

## 2026-12-19 — Auditoría técnica de NC-103/NC-105 (PR Draft #110)

| ID | Hallazgo y corrección | Regla que queda |
|---|---|---|
| AUD-01 | `GET /players/me/position` escribía y subía `version` y `sequence` en cada consulta. | La lectura deriva posición y progreso del reloj del servidor y de la ruta persistida, sin escribir ni versionar. La única escritura de una lectura es el cierre de llegada, una vez por ruta, con `UPDATE … WHERE status = 'active'` y bloqueos en orden jugador → ruta. Una lectura no consume secuencia del cliente. |
| AUD-02 | Un paso cardinal a mitad de ruta partía de la fila persistida y podía retroceder el recorrido; la ruta cancelada o reemplazada no guardaba su progreso. | Toda mutación parte de la posición derivada y persiste `travelled_milli` real de la ruta que termina. |
| AUD-03 | `findPath()` podía devolver diagonales al unir la posición real con la cuadrícula y rechazar destinos libres cuya celda redondeada caía en un edificio. | La ruta es siempre ortogonal, cada tramo pasa `pathIsClear` y los extremos bloqueados o no unibles se resuelven con celdas vecinas o se rechazan. |
| AUD-04 | Arrastrar en modo seguimiento se interpretaba como toque: movía al personaje. Además el arrastre detenía el seguimiento sin actualizar el modo del HUD. | El gesto se clasifica por distancia y número de punteros, sin mirar el modo; arrastrar o pellizcar pasa a cámara libre y el HUD lo refleja. La zona muerta de los vecinos usa 44 px CSS divididos por el zoom. |
| AUD-05 | La rueda y el pellizco no se recordaban al reabrir el teléfono, contra lo documentado. | El zoom continuo guarda el nivel discreto más cercano. |

## 2026-12-20 — Corrección de la revisión del propietario (PR Draft #110)

| ID | Hallazgo y corrección | Regla que queda |
|---|---|---|
| AUD-06 | Al interrumpir una ruta con un paso cardinal, el servidor derivaba la posición hasta `nowMs` y después volvía a aplicar `nowMs - last_move_at_ms` (el inicio de la ruta). El mismo intervalo se concedía dos veces: 6.000 de ruta + 3.000 de paso en 2 s. | Si había una ruta activa, el paso cardinal parte de la posición derivada sin crédito retroactivo (`elapsed = 0`); el paso actualiza `last_move_at_ms`, así que los pasos posteriores usan su intervalo normal una sola vez. Velocidad, límites y colisiones no cambian. La prueba P2 fija una sola aplicación del tiempo y falla con la implementación anterior. |
| AUD-07 | `travelTo()` no esperaba a la bomba de movimiento cardinal (`#running`): un destino podía pedir la misma versión que una orden en vuelo y el reintento de la orden antigua se aplicaba después del destino, cancelándolo. | Todas las mutaciones (cardinal, destino, cancelación) pasan por una sola cadena serial; una orden cardinal con época manual anterior a un destino o a una cancelación no se reencola ni se reintenta. Las lecturas no entran en la cadena y se omiten mientras hay una mutación. |

## 2026-12-21 — Reloj continuo y siesta como actividad (NC-101/NC-102)

| ID | Hallazgo y corrección | Regla que queda |
|---|---|---|
| NC-101 | El reloj admitía pausa y reanudación global (`paused_at_ms`), con endpoints administrativos y una vista `paused` que la UI mostraba como «Pausado». El tiempo del personaje se calculaba con una segunda hora (`characterWorldTimeAt`). | El reloj avanza 1:1 con el tiempo real del servidor y no se pausa. Se retiraron `pause()`/`resume()`, los endpoints `/admin/world-clock/pause` y `/resume` (404), los campos de pausa de la API y de la UI, y la segunda hora por personaje. La migración aditiva `0032` cierra una pausa abierta en `paused_at_ms` sin descontar el intervalo, limpia los marcadores y añade restricciones que impiden nuevas pausas y offsets. |
| NC-102 | La siesta se trataba como una operación de reloj: congelaba el tiempo del personaje y acumulaba una compensación en `time_offset_ms`/`siesta_world_start_ms`. | La siesta dura 30 s reales y bloquea solo acciones incompatibles. Las necesidades siguen decayendo durante la siesta con el tiempo real y la recuperación se aplica una sola vez al completar, también tras reinicio y en lecturas concurrentes. Los tests de `tools/game-core/run.mjs` y de `packages/game-store` fijan reloj continuo, ausencia de pausa, rechazo de escrituras de pausa, límites 29 999/30 000/31 000 ms, reinicio y concurrencia. |

## 2026-12-21 — Cierre de la revisión y llegada sin lectura previa (PR #110)

| ID | Hallazgo y corrección | Regla que queda |
|---|---|---|
| AUD-08 | Cuando el reloj ya había completado una ruta pero ninguna lectura `GET` la había cerrado, la siguiente operación la cerraba con el estado de la operación: `move()` y `cancelDestination()` la marcaban `cancelled` y `setDestination()` la marcaba `replaced`. El historial registraba como interrumpida una ruta que llegó a su destino. | Antes de cerrar la ruta activa, las tres mutaciones comprueban el progreso derivado. Si `travelled` alcanzó la longitud completa, la ruta queda `arrived` con `arrived_at_ms`, `ended_at_ms` y el progreso completo; solo si sigue avanzando se aplica `cancelled` o `replaced`. La posición persistida es el destino, la versión sube una vez, la secuencia es la del comando y la repetición idempotente devuelve el mismo estado. El evento de la ruta nueva parte de la posición derivada, no de la fila atrasada. Velocidad y límites no cambian. |

## 2026-12-25 — Dirección visual isométrica (NC-107)

| ID | Decisión aprobada por el propietario | Regla obligatoria |
|---|---|---|
| NC-107 | La proyección del mundo pasa a pixel art isométrico 2.5D sobre tiles 2:1; TheoTown es solo benchmark visual. | **Aprobada por el propietario; SPECIFIED.** Sustituye exclusivamente la cámara top-down oblicua 3/4 y la presentación con tiles cuadrados de NC-028. Se conserva la cuadrícula lógica X/Y, la autoridad del servidor y el presupuesto ligero de NC-038. La migración del renderizador queda pendiente y debe verificarse por etapas según `docs/design/ISOMETRIC_PIXEL_ART_DIRECTION.md` (VIS-002). |

## 2026-12-28 — Identidad visual

| ID | Decisión | Estado | Regla |
|---|---|---|---|
| BRAND-001 | El emblema oficial es una palma centrada con el sol detrás, sin letras ni monograma NC. | **Aprobada por el propietario; archivo pendiente** | El PNG `brand/logos/nemesis-cuba-logo-800.png` de `main` es histórico y no representa la marca aprobada. La sustitución está pendiente en la PR #144. Las variantes anteriores son conceptos, no marca oficial. |

## 2026-12-25 — AI-001: inteligencias propias de NÉMESIS CUBA sin LLM

| ID | Decisión del propietario | Estado | Regla y fuentes |
|---|---|---|---|
| AI-001 | Ninguna funcionalidad del runtime de NÉMESIS CUBA utilizará LLM, modelos generativos locales/remotos, embeddings, RAG ni proveedores externos de inferencia. Las inteligencias serán código propio: reglas, máquinas de estado, árboles, planificación, puntuación determinista, simulaciones y contenido versionado. Las conversaciones NPC estarán escritas previamente, con múltiples intents, patrones, variantes, condiciones y transiciones; un selector determinista escogerá la respuesta según contexto, personalidad, relación, memoria y hechos del mundo. | **Aprobada expresamente por el propietario — SPECIFIED; implementación por fases pendiente.** | Fuentes canónicas: `docs/architecture/AI_ARCHITECTURE.md` y `docs/architecture/NPC_CONVERSATION_CONTENT_SYSTEM.md`. El prompt de implementación está en `docs/implementation/AI_NATIVE_SYSTEMS_NO_LLM_IMPLEMENTATION_PROMPT.md`. No integrar proveedores o modelos ni marcar como implementada una capacidad sin código, pruebas y SHA. |
