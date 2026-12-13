# 44 — Registro de parámetros, valores pendientes y bloqueos de configuración

**Corte:** 2026-12-02. **Estado:** estándar obligatorio para evitar que agentes inventen cifras.

## 1. Regla principal

Toda cifra que afecte economía, tiempo, energía, riesgo, capacidad, precios, moderación o rendimiento será un parámetro versionado. Si está marcado PENDING, la función afectada no puede activarse en producción. En pruebas se admiten valores sintéticos aislados como TEST_ONLY, nunca presentados como reglas aprobadas.

Cada parámetro guarda ID estable, nombre, dominio, tipo/unidad, estado, valor vigente (puede ser null), rango válido, responsable de aprobación, justificación, versión, fecha efectiva, simulación, impacto económico, fuente, tests, rollback y valor anterior.

Estados: LOCKED, PROVISIONAL, PENDING_SIMULATION, PENDING_LEGAL, PENDING_OWNER, DISABLED, APPROVED y RETIRED. No convertir null, TBD o valor de prueba en cero/default. Una feature con parámetro PENDING/DISABLED debe permanecer apagada o rechazar la acción.

## 2. Parámetros y gates

| ID | Parámetro | Estado | Falta por resolver | Efecto |
|---|---|---|---|---|
| TIME-001 | UTC interno y America/Havana para presentación | LOCKED | mantener tzdata | no bloquea |
| TRAVEL-001 | máximo de viaje: 180 segundos reales | LOCKED como techo UX | calibrar rutas/modos sin teletransporte | no bloquea diseño |
| REST-001 | siesta de 30 segundos reales | LOCKED | cooldown/curva completa tras el tercer uso | cifra parcial queda bloqueada |
| REST-002 | cama: 100%, máximo 3 sesiones por día de juego | LOCKED | duración/estado e interrupciones | requiere pruebas |
| REST-003 | siesta hasta 50 puntos de energía en las tres primeras; menos desde la cuarta | PROVISIONAL | curva matemática decreciente y tests | no hardcodear curva |
| REST-004 | sofá ilimitado y acreditado por tiempo efectivo | LOCKED en comportamiento | puntos/minuto y duración mínima | balance numérico pendiente |
| REST-005 | café y energizantes | PENDING_SIMULATION | recuperación, duración, cooldown y precio | consumibles desactivados |
| REM-001 | remesa cada 3 horas | LOCKED en frecuencia | job durable e idempotencia | no bloquea diseño |
| REM-002 | ventana 30 minutos desde emisión, sin acumulación | LOCKED | política horaria de presentación | no bloquea diseño |
| REM-003 | importe de remesa | PENDING_SIMULATION | fuente presupuestaria y prueba de inflación | crédito CUP deshabilitado |
| REM-004 | elegibilidad/limites de cuenta | PENDING_OWNER/SIMULATION | multi-cuenta, suspensión y protección | pagos bloqueados |
| RATION-001 | bodega cada 7 días | LOCKED en frecuencia | catálogo, cantidad, precio y tamaño del hogar | entrega hasta catálogo |
| ECON-001 | tasa NEM→CUP-R | PENDING_SIMULATION | cesta real, media móvil y reservas | mecanismo v0 TEST_ONLY en juego (banda+spread+topes, `economy-v0`); CADECA técnica activa solo en pruebas |
| ECON-002 | catálogo CUP-R no productivo | LOCKED como salvaguarda | aprobar cada nueva categoría | solo cosmética/ocio opcional |
| ECON-003 | salarios/precios/impuestos/rentas/costes empresariales | PENDING_SIMULATION | calibración multisemilla y decisión del propietario | parámetros configurables y versionados en `economy-v0` (TEST_ONLY); suite de misión 14×12m×2 semillas como evidencia (doc 81) |
| ECON-004 | impuesto de transmisión inmobiliaria | PENDING_OWNER/SIMULATION | porcentaje y exenciones finales | mecanismo implementado y probado (base=precio, comprador, una sola vez, 400 bp TEST_ONLY); titularidad física del módulo vivienda pendiente |
| ECON-005 | tarifas ficticias de energía/agua | PENDING_SIMULATION | consumo, tramos, ingresos y equidad | facturas no habilitadas |
| BANK-001 | interés de ahorro | DISABLED | activos/ingresos, reserva y liquidez | ahorro inicial sin interés |
| BANK-002 | tasa/plazo/cuota/comisión de préstamos | PENDING_SIMULATION | solvencia, mora, provisiones y affordability | préstamos desactivados |
| BANK-003 | garantías/collateral | DEFERRED | contrato y proceso de ejecución/apelación | hipotecas apagadas |
| SOCIAL-001 | límites de regalos/transferencias CUP | PENDING_SIMULATION | lavado, multi-cuenta, umbrales y fricción | importes altos restringidos |
| SOCIAL-002 | retención de chat y evidencia | PENDING_LEGAL/OWNER | privacidad, moderación y jurisdicción | salas públicas bloqueadas |
| SOCIAL-003 | capacidad de grupos/salas/fiestas | PENDING_BENCHMARK | carga, WebSocket, moderación y coste | prototipo limitado |
| AD-001 | frecuencia de publicidad | PENDING_SIMULATION/OWNER | fatiga y retención saludable | campañas externas no habilitadas |
| EVENT-001 | recompensas de misiones/eventos CUP | PENDING_SIMULATION | presupuesto y anti-farming | solo sandbox |
| ELECTION-001 | mandato/elegibilidad/quórum/calendario | PENDING_OWNER/SIMULATION | población e integridad | elecciones no abrir |
| AGE-001 | edad mínima y clasificación | PENDING_LEGAL/OWNER | países/canales y salvaguardas | social/azar/pagos sensibles bloqueados |
| SERVER-001 | concurrencia, SLO y coste mensual | PENDING_BENCHMARK | load/soak, DB, WebSocket y backups | no prometer capacidad |
| GEO-001 | municipios/barrios/establecimientos | PENDING_SOURCE_VALIDATION | fuentes/licencias/actualización | mapa productivo incompleto |
| AUDIO-001 | derechos/tarifa/territorios de radio | PENDING_LEGAL | composición, master, videojuego, radio y caché | radio comercial apagada |
| PAYMENT-001 | proveedor/territorios/cuenta receptora | PENDING_LEGAL/OWNER | aceptación escrita y revisión legal | compras/donaciones desactivadas |
| DEPLOY-001 | dominio, repo independiente y Pages | PENDING_OWNER/IMPLEMENTATION | repo, build y autorización GitHub | deploy no conectado |

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:d78f86113ee11c585ffe884adbc5a7aa5c2ffee6e1007df461c4871ed3e3f15a -->

### Efectos por unidad del catálogo base

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:50fe27a975ca202a3ddcb9b2385b2a41f1f32476b89d59f3ec54d191fd688556 -->

| ID | Producto | Saciedad | Energía | Estado | Justificación de la semilla | Fecha efectiva aprobada | Impacto económico |
|---|---|---:|---:|---| ---|---|--- |
| FOOD-001 | pan | 12 | 2 | PROVISIONAL | Menor aporte de ambos medidores | Pendiente | Consumo de pan; demanda por medir |
| FOOD-002 | arroz | 30 | 6 | PROVISIONAL | Mayor saciedad del conjunto | Pendiente | Consumo de arroz; demanda por medir |
| FOOD-003 | frijol | 28 | 5 | PROVISIONAL | Saciedad cercana al arroz con menos energía | Pendiente | Consumo de frijol; demanda por medir |
| FOOD-004 | aceite | 20 | 15 | PROVISIONAL | Mayor recuperación de energía | Pendiente | Consumo de aceite; demanda por medir |

<!-- /coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:452c4803e4bbd9a65eafbb390286ccaa12003a9e13ad9c38b92875caafd30414 -->

Fuente y versión: valores base persistidos por 0028, PR #65; no son valores de prueba. Unidad: puntos por unidad consumida; rango de saciedad 0–100 y de energía −100–100. La instalación solo completa efectos ausentes. Cada mundo conserva sus valores y cada recibo sus deltas efectivos; el laboratorio de migraciones prueba esta preservación. Versionar cualquier ajuste posterior con su decisión de balance y aprobación del propietario. Este registro documenta la implementación, sin atribuirle aprobación de balance para producción. Para cada uno de FOOD-001–004, responsable de aprobación: propietario del juego (aprobación de producción pendiente); simulación de balance: pendiente para cada producto, separada de las pruebas de migración; rollback: restaurar mediante una revisión versionada del efecto por mundo el valor anterior previamente registrado y aprobado. Si no hay valor previo acreditado, detener el cambio. Nunca reescribir consumos, recibos ni migraciones aplicadas.

<!-- /coderabbit-ai-generated:v1 -->

## 3. Configuración versionada

<!-- /coderabbit-ai-generated:v1 -->

Los parámetros viven en un servicio versionado, no en constantes duplicadas. Cada transacción/job conserva el rule_set_version usado. Un cambio requiere propuesta, simulación base/adversa, aprobación, versión nueva, fecha efectiva, preview, activación gradual y rollback. Precios, tasas, intereses e impuestos no son retroactivos.

## 4. Fallback seguro ante parámetro faltante

- Mostrar “No disponible temporalmente” con código/ayuda; no adivinar valor.
- En test usar solo configuración TEST_ONLY separada.
- Rechazar precios/tasas/recompensas enviados por el cliente.
- Dashboard identifica parámetro faltante, aprobador y features dependientes.
- La falta de un parámetro bloquea solo su módulo, no todo el juego.
- Cambio sensible genera auditoría y nota de versión.

## 5. Aceptación

Debe poder listarse todo parámetro PENDING, impedir activar funciones bloqueadas, reproducir una operación con su snapshot exacto y volver al rule set previo sin modificar operaciones confirmadas. Ninguna cifra en documentos de sistema puede inventarse fuera de este registro o DECISION_LOG.
