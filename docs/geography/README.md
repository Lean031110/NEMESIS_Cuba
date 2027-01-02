# Geografía nacional

Documentación de la geografía de NÉMESIS CUBA. El código vive en
`packages/geography/`; los datos publicados, en `packages/geography/data/`.

| Documento | Contenido |
| --- | --- |
| [NATIONAL_ARCHITECTURE.md](NATIONAL_ARCHITECTURE.md) | Jerarquía, módulos, límites y separación de datos. |
| [ADMINISTRATIVE_CATALOG.md](ADMINISTRATIVE_CATALOG.md) | 16 territorios, 168 municipios, códigos e ids. |
| [PROCEDURAL_GENERATION.md](PROCEDURAL_GENERATION.md) | Plantillas, semillas, layout y validación. |
| [COORDINATES_GEOMETRY.md](COORDINATES_GEOMETRY.md) | Unidades, polígonos, cajas y reglas geométricas. |
| [STREETS_NAVIGATION_TRANSPORT.md](STREETS_NAVIGATION_TRANSPORT.md) | Grafo, A*, carretera, tren, ferri y avión. |
| [BUILDINGS_INTERIORS.md](BUILDINGS_INTERIORS.md) | Edificios, servicios, interiores y accesos. |
| [SCENE_PARTITION_STREAMING.md](SCENE_PARTITION_STREAMING.md) | Sectores, caché, cancelación y recuperación. |
| [SERVER_PHASER.md](SERVER_PHASER.md) | Autoridad del servidor y puente con Phaser. |
| [PACKAGES_VERSIONING.md](PACKAGES_VERSIONING.md) | Formatos, hashes, regeneración y despliegue. |
| [PROVENANCE_LICENSES.md](PROVENANCE_LICENSES.md) | Fuentes, licencias y limitaciones. |
| [COVERAGE_168.md](COVERAGE_168.md) | Cobertura verificada municipio por provincia. |
| [TESTING.md](TESTING.md) | Pruebas, CI, rendimiento y evidencia. |
| [HOW_TO_EXPAND.md](HOW_TO_EXPAND.md) | Manual para añadir municipios, ciudades, barrios, edificios e interiores. |
| [TRACEABILITY_MATRIX.md](TRACEABILITY_MATRIX.md) | Requisito → módulo → prueba → evidencia → estado. |
| [AUDIT_2026-12-25.md](AUDIT_2026-12-25.md) | Auditoría de `main` y de las PR geográficas. |

## Regla de identidad

El mapa del juego es una representación del mundo de NÉMESIS. Las ciudades y
pueblos son ficticios, estilizados y deterministas. La interfaz lo declara con
la etiqueta `GAME_GENERATED`, y el atlas muestra un aviso permanente. No se
presenta ninguna trama como reconstrucción cartográfica oficial.

## Estado resumido

- 16 territorios de primer nivel y 168 municipios registrados.
- 168 localidades, 168 escenas y 16 paquetes provinciales de escena.
- 4 257 edificios, 11 307 calles y 3 451 edificios con interior.
- Validación municipal y auditoría nacional sin errores.
- Atlas público en `/mundo` con búsqueda, zoom y cuatro niveles.
- API pública de catálogo, municipio, escena, sector, ruta e interior.
- Phaser monta el municipio, carga sectores bajo demanda y permite entrar y
  salir de interiores con validación autoritativa.
- Pendiente solo la certificación física de rendimiento en móviles reales; ver
  la matriz de trazabilidad.
