# 83 — Informe de pruebas y seguridad de la economía

**Estado:** VERIFIED el 2026-12-08 (re-verificación completa de la batería sobre el árbol final; CI remoto ejecutará además el flujo `economy-lab` sobre PostgreSQL 17/18).
**Entorno:** Node 24.23.0, PostgreSQL 17.12 (embebido del laboratorio, fsync off
declarado: NO evidencia de durabilidad física), Linux x64.

## 1. Resultados exactos

| Batería | Comando | Resultado |
|---|---|---|
| Reglas puras de economía (unitarias + propiedades/fuzz) | `npm test -w @nemesis/economy` | **28/28 PASS** |
| Todas las pruebas de workspaces (api, worker, domain, runtime, config, admin, web, economy) | `npm test` | **194/194 PASS** |
| Integración economía vs PostgreSQL 17 real | `node tools/economy-core/run.mjs` | **46/46 PASS** |
| Migración 0005: upgrade sobre base P2, reejecución, checksum y rollback | grupo «migración 0005» del laboratorio economy-core | **4/4 PASS (incluidos en 46/46)** |
| Laboratorio macroeconómico 1.2.0 (unitarias, integración, propiedades, regresión dorada, estrés, rendimiento) | `npm --prefix tools/economy-lab test` | **66/66 PASS** |
| Regresión P1 (migraciones + runtime) | `npm run test:pg-p1` | **19/19 PASS** |
| Regresión P2 (movimiento autoritativo) | `npm run test:pg-p2` | **18/18 PASS** |
| Regresión auth (identidad y sesiones) | `npm run test:auth` | **16/16 PASS** (expectativa de migraciones actualizada para incluir 0005) |
| Suite de misión (14 escenarios × 2 semillas × 365 días) | `node tools/economy-lab/src/cli/main.ts mission` | **28 ejecuciones, 14/14 conciliadas** |
| Tipo | `npm run typecheck --if-present --workspaces` | **0 errores** |
| Estilo | `npm run lint` / `npm run format:check` | **0 errores** |
| Secretos | `node tools/security/scan-secrets.mjs --root .` | **0 secretos en 369 archivos** |

## 2. Cobertura de los riesgos exigidos por la misión

| Verificación | Evidencia (prueba concreta en `tools/economy-core`) |
|---|---|
| Conservación contable | vista de reconciliación con 0 filas de deriva; suma de saldos por divisa = 0; cada diario suma 0 (trigger diferido) |
| Consistencia saldo/libro | `saldo proyectado == suma de asientos` en cada cuenta |
| Sin dinero creado/destruido sin asiento | toda mutación pasa por `postValidatedJournal`; emisión con contrapartida |
| Idempotencia | misma clave + mismo contenido → mismo recibo; misma clave + otro contenido → 409 (transferencias, CADECA, mercado, Revolico, vivienda, ajustes, ciclos) |
| Migración sobre base ya migrada | upgrade P2→0005 aplica exactamente 0005; reejecución no-op; checksum SHA-256 del SQL exacto en `schema_migrations`; fallo dentro de 0005 → rollback completo sin rastro |
| Protección contra duplicados en paralelo | 8 peticiones simultáneas con la misma clave → 1 diario; advisory locks por actor |
| Atomicidad | cualquier fallo intermedio revierte todo (vivienda fallida no recauda; compra sin fondos no descuenta stock) |
| Integridad de inventarios | escrow de Revolico: publicar reserva, cancelar devuelve; no se vende lo no reservado |
| Integridad de compraventas | la última unidad solo se vende a un comprador (carrera real resuelta 1/2) |
| Impuestos correctos | inmobiliario: base, pagador, exactamente una vez; venta fallida no recauda |
| Conversión correcta de monedas | NEM baja, CUP-R sube por el neto, CUP intacto, spread retenido |
| Anti-arbitraje | cadena de 5 conversiones: ni un CUP aparece; no existe ruta inversa |
| Actualización de precios | mercado estatal administrado; observaciones de mercado para índice |
| Producción/ventas consistentes | (nivel macro) 66 pruebas del laboratorio incl. recetas/inventario |
| Cobros/pagos/quiebras de empresas | (macro) escenarios `employer-failure`, `multiple-bankruptcies` |
| Persistencia tras reinicio | nueva instancia sobre la misma base: saldos, diario y replays intactos |
| Operaciones simultáneas | 20 transferencias paralelas: saldo nunca negativo, libro cuadra |
| Endpoints económicos | 401 sin sesión, 403 sin mundo/rol, 400 sin clave, 404 mundo inválido; admin deny-by-default |
| Exploits deliberados | importes flotantes/negativos rechazados; payload mutado bajo la misma clave → 409; revender estatal en Revolico no imprime dinero (conservación 0 por divisa) |

## 3. Seguridad

- Deny-by-default: sin sesión → 401; mundo no autorizado → 403; administración
  sin proveedor → 403 (en producción `DenyAllAdminResolver`).
- El servidor calcula todos los importes; el cliente solo envía cantidades.
- Sin secretos en el código ni en los informes; datos 100 % sintéticos.
- Riesgos residuales: rate limiting por endpoint económico aún no implementado
  (la capa de API general lo cubre cuando exista); auditoría de administradores
  en tabla dedicada, pendiente de panel.
