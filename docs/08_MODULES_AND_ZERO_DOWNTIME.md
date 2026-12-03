# 08 — Modularidad, actualizaciones en caliente y continuidad del servidor

## 1. Dos operaciones distintas

**Activar una funcionalidad ya desplegada:** se puede hacer en caliente mediante registro de módulos, configuración y feature flags, si los contratos y datos ya existen.

**Cambiar código del servidor:** requiere construir y desplegar una nueva versión. Debe hacerse de forma gradual para que los jugadores conectados no sufran una caída global. No existe una garantía absoluta de cero interrupción con una sola instancia o ante cualquier migración.

## 2. Contrato de módulo

Un módulo debe tener:
- Manifiesto `module.json` validado.
- ID y versión semántica.
- Versión mínima del host y de los contratos.
- Interfaces públicas y eventos consumidos/publicados.
- Permisos/capacidades declarados.
- Dependencias y orden de activación.
- Migraciones de datos expand/contract.
- Tareas durables e idempotentes.
- Health/readiness checks y métricas.
- Feature flags y procedimiento de apagado seguro.
- Pruebas de compatibilidad, integración y rollback.
- Hash/firmas del artefacto de release.

No permitir módulos arbitrarios subidos por jugadores o descargados sin verificación.

## 3. Estrategia de evolución

1. Diseño de contrato y ADR.
2. Implementación aislada detrás de flag desactivado.
3. Tests unitarios y contract tests.
4. Migración compatible hacia adelante.
5. Deploy en staging.
6. Canary con tráfico interno o porcentaje pequeño de jugadores.
7. Métricas y logs revisados.
8. Activación gradual.
9. Ampliación a todos los jugadores.
10. Rollback de aplicación o desactivación del flag si se rompe un indicador.

## 4. Migraciones expand/contract

- **Expand:** añadir campos/tablas/índices nuevos sin eliminar los anteriores.
- Desplegar código compatible con esquema viejo y nuevo.
- Migrar datos por lotes, con checkpoints.
- Verificar integridad y rendimiento.
- Cambiar lecturas/escrituras.
- **Contract:** retirar estructuras antiguas en una release posterior, nunca en la misma ventana si hay procesos antiguos activos.

Evitar bloqueos largos, cambios destructivos y transformaciones masivas dentro de una sola transacción.

## 5. Continuidad de conexiones

- Al menos dos instancias de aplicación para objetivo de disponibilidad alta, detrás de reverse proxy/balanceador.
- Sesión y estado persistente fuera de memoria local.
- WebSocket con reconexión exponencial, resume token y sincronización de estado.
- Drenaje de conexiones antes de retirar una instancia.
- Compatibilidad de protocolo entre cliente y servidor durante despliegue.
- Tareas durables fuera del proceso web.
- Caches reconstruibles.
- Health checks de readiness y liveness.
- Status page y notificaciones de versión.

Una instancia única puede servir para desarrollo y pruebas económicas, pero no se debe prometer cero downtime. El objetivo de producción se convierte en SLO con porcentaje y ventana definidos después de medir coste.

## 6. Riesgos y prohibiciones

- No usar hot reload de producción como sustituto de despliegues controlados.
- No ejecutar código remoto arbitrario con `eval`, `Function` o plugin sin firma.
- No permitir que la nueva versión y la antigua interpreten de forma incompatible el mismo evento.
- No borrar columnas/tablas hasta que no haya procesos antiguos.
- No ejecutar una migración que bloquee el libro contable sin plan.
- No pausar jobs para siempre durante un deploy.
- No declarar alta disponibilidad sin simulacro de caída y recuperación.

## 7. Objetivos verificables

- Activar/desactivar un módulo compatible sin reiniciar el mundo.
- Desplegar nueva instancia mientras otras atienden tráfico.
- No perder transacciones ante reconexión.
- Ningún movimiento monetario duplicado por retry.
- Rollback probado sin pérdida de datos.
- Compatibilidad de cliente durante al menos la ventana de despliegue acordada.
- Métricas de error, latencia y saturación no superan umbrales aprobados.
