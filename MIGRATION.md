# Registro de migración documental — NÉMESIS CUBA

**Destino:** [Lean031110/NEMESIS_Cuba](https://github.com/Lean031110/NEMESIS_Cuba) — repositorio privado, rama `main`.
**Origen:** [Lean031110/NEMESIS_MCA](https://github.com/Lean031110/NEMESIS_MCA), rama `game/nemesis-cuba-foundation-2026-12-02`.
**Commit de origen fijado:** `d0486920221bd44cf864a234fe33b253f5509dbd`.
**Fecha de migración:** 2026-12-03.

## Alcance importado

Se importó la documentación del expediente `games/nemesis-cuba/` manteniendo la estructura de carpetas y los enlaces relativos:

- `README.md`, `AGENT_GUIDE.md` y `MASTER_PROMPT.md` en la raíz.
- Los 50 documentos numerados (01–50) bajo `docs/`.
- Índice documental, `DECISION_LOG.md`, estado actual, registro diario, auditoría de coherencia y auditoría final.
- Fuentes e investigación bajo `docs/research/`.
- Guía de marca y logotipo bajo `brand/`.
- Prompt operativo 49 ajustado para reconocer que este repositorio privado existe y que su rama de trabajo predeterminada es `main`.

El árbol conserva rutas relativas como `docs/implementation/`, `docs/status/`, `docs/economy/`, `docs/ux/`, `docs/operations/`, `docs/architecture/`, `docs/social/` y `docs/audio/`.

## Exclusiones deliberadas

Esta operación fue una **migración documental**. No se copiaron el código fuente del prototipo `app/`, dependencias, builds ni otros binarios de desarrollo. El prototipo sigue disponible en la rama de origen y el README y documento 46 indican cómo recuperarlo para auditarlo; no se debe suponer que `app/` existe en este destino.

No se creó servidor, backend, base de datos, infraestructura, pagos, CI, despliegue ni funcionalidades de juego. Los estados IMPLEMENTED, VERIFIED y APPROVED_FOR_RELEASE deben seguir diferenciándose según el índice documental; copiar una especificación no equivale a implementarla o probarla.

## Verificaciones y pendientes

- Repositorio destino verificado como privado y accesible con permisos de lectura/escritura.
- Rama predeterminada `main`; el repositorio estaba vacío antes de la migración.
- La importación preserva las rutas del expediente para mantener los enlaces internos.
- El agente debe comprobar los documentos, enlaces y precedencia antes de iniciar implementación.
- La protección de rama, CI obligatoria, secretos de staging y previews de Cloudflare quedan pendientes de configuración y autorización específica.

## Fuente de verdad

Desde esta migración, el repositorio privado `Lean031110/NEMESIS_Cuba` es la fuente de trabajo de NÉMESIS CUBA. El expediente del repositorio padre permanece como referencia histórica; no se deben realizar allí cambios de producción.
