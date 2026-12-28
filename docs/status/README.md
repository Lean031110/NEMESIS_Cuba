# Estado y aceptación

Fuentes: `CURRENT_STATUS.md` es el resumen del corte; `DOMAIN_IMPLEMENTATION_MAP.md` es el mapa por dominio; `OPEN_PRS_AND_BRANCHES_2026-12-28.md` inventaría las PR abiertas; `44_PARAMETER_REGISTRY_AND_CONFIG_GATES.md` gobierna valores y gates; `42_IMPLEMENTATION_READINESS_CHECKLIST.md` conserva criterios y casillas con snapshot fechado; `DAILY_REVIEW_LOG.md` es un historial cronológico. La precedencia general está en `../DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md`.

Usa estados:
- SPECIFIED: especificado, sin código.
- IMPLEMENTED: código integrado.
- VERIFIED: pruebas reproducibles PASS y evidencia.
- APPROVED_FOR_RELEASE: funcionalidad, seguridad, privacidad, licencia, legalidad y operación aprobadas.
- BLOCKED / DEFERRED / REOPENED: bloqueada, diferida o invalidada.

No marcar VERIFIED por documentación o compilación solamente. Los resultados antiguos no se extrapolan al HEAD actual; exigir SHA, comandos, fecha y evidencia.
