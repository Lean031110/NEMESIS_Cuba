# Fases, dependencias y criterios de aceptación

> **HISTORICAL_SNAPSHOT — estado de las fases al corte 2026-12-07.** Los criterios de aceptación siguen siendo útiles, pero la tabla de estados, números de migraciones, ramas y PR no refleja el `main` actual. Para estado integrado consulta [CURRENT_STATUS](../status/CURRENT_STATUS.md) y el [mapa por dominio](../status/DOMAIN_IMPLEMENTATION_MAP.md); para precedencia de requisitos consulta `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`.
>
> **No usar la tabla siguiente como estado vigente.** Al 2026-12-29, `main` está en `d1a0ccd5`, tiene migraciones `0001–0032`; el reloj continuo, el movimiento por destino y la fase 2 de interiores están implementados, y la fase 6 (NPC/IA) tiene base determinista implementada pero no el sistema completo. AI-001 está aprobada como arquitectura, con implementación parcial.

**Fecha:** 2026-12-07.
**Regla:** una fase no se cierra porque exista un documento o una rama; se cierra
cuando el código está integrado, probado y `main` sigue compilando.

## 1. Estado

| Fase | Alcance | Estado | Evidencia / límite |
|---|---|---|---|
| 0 | Auditoría de ramas, PRs y estado real | COMPLETA | `BRANCH_INVENTORY.md`, `REPOSITORY_STATUS.md` |
| 1 | Estructura, contratos, persistencia, migraciones | COMPLETA (0001–0016) | build, migraciones desde vacío, labs |
| 2 | Kernel: registro, buses, orquestación, health | COMPLETA (paquete) | 23 pruebas; integración incremental y `/health/kernel` |
| 3 | Identidad, jugador, personaje, mundo, reloj, movimiento | PARCIAL | auth 16, P2 18, game 53; reloj, vida, NPC, misiones, eventos, social, chat y políticas; falta mapa nacional |
| 3b | Metabolismo, inventario, vivienda lógica | PARCIAL | vida/inventario persistidos; falta alimentación y tick |
| 4 | Contabilidad y economía | COMPLETA (núcleo) | 46 + 17 labs; falta empresas/nómina |
| 5 | Gobierno y motor de reglas | PARCIAL | tesorería/impuestos y motor de políticas versionado; falta aplicarlo en los flujos |
| 6 | NPC AI y IA de gobierno | PARCIAL | motor, persistencia y API; faltan percepción automática, rutinas e IA de gobierno |
| 7 | Eventos, misiones, social, chat, integración global | PARCIAL | outbox, misiones, recompensas, eventos, relaciones, chat y políticas; faltan emisión de dominio, reputación y bus WS multi-instancia |
| 8 | Cloudflare, Neon, CI/CD, despliegue | PARCIAL | CI verde; Neon hasta 0006; Cloudflare assets/gateway y backend temporal |
| 9 | Versión ejecutable y demo | COMPLETA | `npm run demo`, `npm run test:all` |
| 10 | Integración en `main` y cierre de ramas | PARCIAL (histórico) | `main` histórico = `5c16356`; al 2026-12-29 = `d1a0ccd5`; las PR abiertas no se cierran sin autorización |

## 2. Criterios de aceptación por fase

### Fase 1 — Fundación

- `npm ci` reproducible.
- `npm run build` sin errores.
- Migraciones desde base vacía y upgrade verificados.
- Checksums y reejecución seguros.
- Datos de desarrollo controlados.

### Fase 2 — Kernel

- Registro con dependencias y detección de ciclos.
- Comandos, consultas y eventos con `correlationId`.
- Orquestador reanudable.
- Health por módulo.
- El kernel no contiene reglas económicas.

### Fase 3 — Servicios fundamentales

- Registro/login/sesión/revocación.
- Un personaje por cuenta en el alcance actual.
- Movimiento autoritativo con `If-Match` e idempotencia.
- Reloj recuperable tras reinicio.
- Siesta de 30 s probada; persistencia pendiente.
- Metabolismo persistido pendiente.

### Fase 4 — Economía y contabilidad

- Doble partida, inmutabilidad, cuadre y reconciliación.
- Idempotencia por actor y concurrencia.
- CADECA con tasa histórica y banda.
- Mercado estatal y Revolico con escrow.
- Tesorería y cierre fiscal.
- Escenarios de simulación reproducibles.
- Empresas/nómina pendientes.

### Fase 5 — Gobierno y reglas

- Reglas versionadas con estado, checksum y autor.
- Política de activación TEST_ONLY/APPROVED.
- Gobierno separado de la IA.
- Motor genérico de políticas pendiente.

### Fase 6 — IA

- NPC con percepción, memoria y decisión determinista.
- Carga selectiva y límites de recursos.
- Sin LLM en el runtime según la propuesta AI-001 (no aprobada en `main`); la base determinista NPC sí está implementada.
- Gobierno con propuestas y autorización.
- **No iniciada.**

### Fase 7 — Integración

- Outbox durable y consumidores idempotentes.
- Contratos API probados.
- Recorrido vertical sin estados parciales.
- Misiones, lectura de eventos y relaciones implementadas; emisión de dominio y reputación pendientes.

### Fase 8 — Infraestructura

- PostgreSQL reproducible.
- CI con lint, formato, build, tests, migraciones y seguridad.
- Cloudflare/Neon preparados y documentados.
- Despliegue verificado solo cuando existan credenciales.

### Fase 9 — Versión ejecutable

- `npm run demo` termina en OK.
- `npm run test:all` termina en 0.
- Reinicio conserva saldo y eventos.
- Logs estructurados y health checks.

### Fase 10 — Cierre

- Ramas auditadas y trabajo útil integrado.
- `main` compila y pasa pruebas.
- PRs clasificadas.
- Bloqueos externos documentados.

## 3. Orden de integración

1. Runtime y migraciones.
2. Contratos y dominio.
3. Kernel.
4. Identidad.
5. Jugador/personaje/mundo/reloj/movimiento.
6. Contabilidad.
7. Economía/mercados/tesorería.
8. Gobierno/reglas.
9. NPC/IA.
10. Misiones/social.
11. Observabilidad/administración.
12. Cloudflare/Neon.
13. Pruebas globales y demo.

No se integra una capa si sus pruebas críticas fallan. No se elimina
funcionalidad para resolver un conflicto.

## 4. Bloqueos actuales

- Cloudflare: backend sin hosting duradero; el Worker apunta a la API de esta
  sesión.
- Neon: base verificada; faltan backups comprobados y promoción a producción.
- Fases 6–7: requieren migraciones y servicios nuevos; no se declaran hechas.

## 5. Economía nacional viva (OMEGA ECONOMY)

Criterios de aceptación cubiertos:

- Catálogo, recetas y cadenas de producción reales.
- Empresas estatales, privadas, cooperativas y de jugador.
- Empleo NPC/jugador y nómina idempotente.
- Hogares NPC con consumo, presupuesto y demanda insatisfecha.
- Inventario por lotes con trazabilidad y conciliación.
- Proveedores, pedidos, envíos y recepción.
- Precios versionados, presupuesto, compras públicas y comercio exterior.
- Ciclos diarios y logísticos durables en el worker.
- Laboratorio 25/25 y API 10/10 sobre PostgreSQL real.
- Pantallas del teléfono para precios, vacantes y proveedores conectadas a las
  rutas del servidor (OMEGA II).

Pendiente para cerrar la fase de producto:

- Aprobar parámetros `TEST_ONLY`.
- Conectar rutas abstractas con el mapa nacional.
- Benchmark de carga a escala nacional.
