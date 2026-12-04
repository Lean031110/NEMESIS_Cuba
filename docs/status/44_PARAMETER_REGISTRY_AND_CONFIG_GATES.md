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
| ECON-001 | tasa NEM→CUP-R | PENDING_SIMULATION | cesta, media móvil, bandas, spread y reservas | CADECA desactivada |
| ECON-002 | catálogo CUP-R no productivo | LOCKED como salvaguarda | aprobar cada nueva categoría | solo cosmética/ocio opcional |
| ECON-003 | salarios/precios/impuestos/rentas/costes empresariales | PENDING_SIMULATION | simulador multianual y regional | no afirmar economía balanceada |
| ECON-004 | impuesto de transmisión inmobiliaria | PENDING_OWNER/SIMULATION | base, porcentaje, sujeto y exenciones | ventas no habilitadas |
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

## 3. Configuración versionada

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

## 6. Parámetros nuevos de economía nacional — 2026-12-04

Todas estas entradas comienzan PENDING_SIMULATION o TEST_ONLY; no se inventan valores de producción.

| ID | Parámetro | Estado | Requiere |
|---|---|---|---|
| WORLD-ECON-001 | Snapshot de inventario inicial por producto/región/almacén/empresa | PENDING_SIMULATION | baseline, conciliación, seed/version e idempotencia |
| PRODUCT-001 | Catálogo, unidades, calidad y bienes esenciales | PENDING_OWNER/SIMULATION | lista y schema de datos |
| PRODUCTION-001 | Recetas, insumos, subproductos y coeficientes | PENDING_SIMULATION | balance de stock y costes |
| FACTORY-001 | Número, sector, capacidad y estado de fábricas iniciales | PENDING_SIMULATION | catálogo y producción regional; titularidad estatal inicial aprobada |
| FACTORY-002 | Renta, plazo y elegibilidad de arrendamiento/concesión | PENDING_SIMULATION | contratos, caja, progresión y abuso |
| FACTORY-003 | Coste y condiciones de adquisición de fábrica completa | PENDING_OWNER/SIMULATION | metas de progresión y concentración |
| WAREHOUSE-001 | Capacidad, coste, conservación y pérdidas por almacén | PENDING_SIMULATION | unidades y pruebas de inventario |
| LOGISTICS-001 | Carga, coste, combustible, velocidad y tiempo | PENDING_SIMULATION | rutas, desgaste, pérdidas y benchmark |
| HOUSEHOLD-001 | Composición/tamaño/perfil de hogares por región | PENDING_SIMULATION | población sintética y sensibilidad |
| CONSUMPTION-001 | Cestas, necesidades, sustitución y prioridad | PENDING_SIMULATION | baseline, demanda cubierta y escasez |
| LABOR-001 | Salarios, cualificaciones, productividad y participación | PENDING_SIMULATION | empleo, inactividad y nómina |
| SOCIO-001 | Indicadores/umbrales de perfiles socioeconómicos | PENDING_OWNER/SIMULATION | transparencia, movilidad y no discriminación |
| PRICE-001 | Formación de precios por producto/región/canal | PENDING_SIMULATION | elasticidades, suavizado y sensibilidad |
| PRICE-002 | Intervalo de actualización y límites de variación | PENDING_SIMULATION | estrés, estabilidad y UX |
| MARKET-001 | Presupuesto, cupo y stock de compra pública | PENDING_SIMULATION | necesidades y capacidad fiscal |
| TRADE-001 | Perfiles externos y cotizaciones sintéticas | PENDING_SIMULATION | oferta/demanda, seed y volatilidad |
| TRADE-002 | Costes, divisas, seguros, aduanas y plazos | PENDING_SIMULATION | contratos y conciliación |
| MONEY-001 | Reglas de liquidez/emisión CUP y financiación de Tesorería | PENDING_OWNER/SIMULATION | contrapartidas, inflación y auditoría; sin patrón oro |
| BANK-004 | Depósitos creados por préstamo y límites de crédito | PENDING_SIMULATION | ledger, riesgo, mora y recuperación |
| NPC-ECON-001 | Frecuencia de cohortes y materialización individual | PENDING_BENCHMARK | coste, reconciliación y carga |
| AI-ECON-001 | Límites de controladores económicos del Estado | PENDING_OWNER/SIMULATION | escenarios sombra, explicación y rollback |

La política conceptual de liquidez flexible y ausencia de patrón oro obligatorio está aprobada; parámetros de emisión, presupuesto y crédito no. Ninguna cifra del laboratorio 54/55 se convierte automáticamente en valor aprobado.
