# Estrategia de pruebas

**Fecha de corte:** 2026-12-08.

> **Nota de vigencia:** esta estrategia y sus ejemplos describen el corte 2026-12-08. Los principios de calidad siguen aplicando, pero cantidades de pruebas, comandos, workflows y ambiente deben verificarse en el SHA actual. No afirmar PASS en `main` por resultados históricos; consultar `docs/status/CURRENT_STATUS.md` y los workflows de GitHub.
**Comando único:** `npm run test:all`.

## 1. Niveles

| Nivel | Herramienta | Qué demuestra |
|---|---|---|
| Unitario | Vitest | reglas puras, validaciones, errores, límites |
| Integración | laboratorios Node + PostgreSQL real | transacciones, triggers, migraciones, concurrencia |
| Contratos | Vitest + Fastify `inject` | rutas, códigos, autenticación, respuestas |
| End-to-end | Playwright | flujo web completo y persistencia tras recarga |
| Seguridad | laboratorios y escáner de secretos | doble gasto, manipulación, filtrado, dependencias |
| Simulación | `tools/economy-lab` | escenarios deterministas y repetibles |
| Rendimiento | benchmarks P2/auth | latencia y coste de operaciones |

## 2. Comandos

```bash
npm run build
npm test                 # workspaces
npm run test:tools       # escáner de secretos
npm run test:pg-p1       # fundación runtime
npm run test:pg-p2       # movimiento autoritativo
npm run test:auth        # identidad y sesiones
npm run test:ledger      # invariantes contables (0006)
npm run test:economy-core # economía completa
npm run test:game        # reloj, vida, siesta, inventario, chat, social y auditoría
npm run test:e2e         # navegador
npm run test:all         # todo lo anterior en orden
```

Los laboratorios usan bases desechables. No tocan datos reales. Si no hay
PostgreSQL embebido, `NEMESIS_TEST_PG_URL` permite usar un servidor externo.

## 3. Reglas

- No se marca una prueba como exitosa sin ejecutarla.
- No se elimina una prueba para obtener verde.
- Un fallo de migración bloquea la integración.
- Las pruebas de dinero usan PostgreSQL real; un mock no demuestra un trigger.
- Los escenarios de simulación guardan semilla, configuración y resultado.
- Las pruebas que requieren credenciales externas se marcan como bloqueadas y
  deben tener una alternativa local cuando sea posible.

## 4. Cobertura

Objetivo de referencia:

- global ≥ 80 % de líneas;
- kernel, contabilidad, economía y reglas ≥ 85 %.

La cobertura se mide con `@vitest/coverage-v8` donde el paquete lo tenga
configurado. No se declara cobertura sin ejecutar el reporte. En esta entrega la
evidencia principal es funcional (pruebas que fallan si se rompe el invariante),
no un porcentaje aislado.

## 5. Limitaciones declaradas

- No hay pruebas de carga multiusuario a escala.
- Producción/empresas/nómina siguen sin implementación que probar.
- La cobertura porcentual global sigue sin reporte; la evidencia es funcional.
- El gate de políticas se probó con transferencias y mercado estatal reales;
  falta extender la misma prueba a CADECA y Revolico.
- Cloudflare/Neon no se probaron contra recursos reales por falta de credenciales.
- La auditoría de dependencias de desarrollo conserva avisos de
  `vitest`/`tinypool`/`glob`; producción quedó en 0 vulnerabilidades.
- El WebSocket del chat se prueba con `injectWS` en una sola instancia; no hay
  prueba de carga con miles de conexiones ni de bus multi-instancia.
