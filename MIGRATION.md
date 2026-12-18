# Registro de migración documental — NÉMESIS CUBA

**Destino:** [Lean031110/NEMESIS_Cuba](https://github.com/Lean031110/NEMESIS_Cuba) — repositorio privado, rama `main`.
**Origen:** [Lean031110/NEMESIS_MCA](https://github.com/Lean031110/NEMESIS_MCA), rama `game/nemesis-cuba-foundation-2026-12-02`.
**Commit de origen fijado:** `d0486920221bd44cf864a234fe33b253f5509dbd`.
**Fecha de migración:** 2026-12-03.

> **Aclaración de vigencia — 2026-12-17:** la etiqueta «privado» en los encabezados y verificaciones siguientes describe el estado observado el día de la migración (2026-12-03). En la comprobación actual, `Lean031110/NEMESIS_Cuba` es **público** y `main` es la rama predeterminada. No cambiar la visibilidad por iniciativa propia; todo el contenido debe tratarse como potencialmente público. Para el estado integrado, ver [CURRENT_STATUS](docs/status/CURRENT_STATUS.md). La evidencia de migración que sigue se conserva sin reescribir su contexto histórico.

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

## Verificación posterior del agente (2026-12-03)

Auditoría de integridad de la migración realizada desde la rama de entrega `feature/phase-a-foundation` (ver doc 53):

1. **Repositorio:** existe, privado (`visibility: private`), rama por defecto `main`, acceso de lectura/escritura confirmado.
2. **Corpus 01–50:** presente y con tamaños coincidentes con el origen (46, 48 y 49 con diferencias menores documentadas: notas de migración añadidas). Subcarpetas architecture/implementation/status/ux/economy/operations/social/audio/research verificadas documento a documento.
3. **Laguna encontrada y corregida:** los 8 `README.md` descriptivos de subcarpeta (architecture, status, ux, economy, operations, social, audio, research) no se habían migrado. Restaurados en la rama de entrega con dos correcciones de precedencia (Godot→Phaser 4, NC-068; Pages→Workers Builds, NC-072). Detalle en doc 53 §6.
4. **Enlaces del índice:** las rutas referenciadas por `docs/README.md` existen en el árbol destino.
5. **Prototipo:** confirmado ausente en este repositorio (exclusión deliberada); permanece en la rama de origen del padre y se audita sin migrarlo (doc 51).
