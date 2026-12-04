# Pruebas transversales — NÉMESIS CUBA

Este directorio aloja pruebas que cruzan varios módulos (integración
PostgreSQL, migraciones, contratos end-to-end, seguridad y carga). Las
pruebas unitarias viven junto al código de cada workspace.

Estado de Fase A: no hay pruebas transversales todavía (aún no hay base de
datos ni API versionada). Llegan con las Fases B–E:

- Fase B: integración PostgreSQL real efímera, migraciones desde base vacía y desde la versión anterior, permisos cruzados/IDOR.
- Fase C: ledger — property/fuzz, carreras, replay, caída a mitad de transacción, rollback y reconciliación.
- Fase D: scheduler/outbox — recuperación tras reinicio, duplicación, reloj manipulado.
- Fase E: WebSocket — reconexión, cursor de eventos, snapshot/delta, estrés multisesión.

Cobertura objetivo (NC-073): ≥85% de sentencias general; ≥95% en economía,
identidad/permisos, scheduler y propiedad. La cobertura no sustituye
revisiones de invariantes, seguridad ni dispositivos físicos.
