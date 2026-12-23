<!-- coderabbit-ai-generated:v1 -->

# Camagüey · auditoría local, no distribuible

Desde la raíz del clon, Node 22 o superior, con acceso a #75. Si falla fetch o cat-file, el ensayo queda bloqueado; no sustituir la captura por otra versión ni por fixtures.

```sh
set -eu
git fetch origin feat/national-geography-foundation
rev=a2c7c4d84d6a3f5c2ea7cc89d2d43db8de935693
dir=tools/world-content/data/camaguey-centro
tmp=$(mktemp -d)
git cat-file -e "$rev:$dir/raw/camaguey-centro.osm.gz"
git show "$rev:$dir/raw/camaguey-centro.osm.gz" > "$tmp/raw.gz"
git show "$rev:$dir/geo.json" > "$tmp/old.json"
node tools/world-content/scripts/check-camaguey.mjs "$tmp/raw.gz" "$tmp/old.json" > "$tmp/local.json"
```

La herramienta exige 400962 bytes y SHA-256 320ac3797c7e1958e0f012725eee455334e0c4d77d8f8991d3bdafd544d11c9c antes de descomprimir (límite 16 MiB, resultado 4461073 bytes). El segundo argumento solo compara identidades. Mantener todos los archivos locales. La CI ordinaria no descarga este objeto.

## Bloqueos · GEO-001 PENDING_SOURCE_VALIDATION

- 3595 + cinco vías − tres relaciones = 3597. El informe enumera los IDs en comparison. Las tres relaciones están entre las 40 incompletas: quarantine registra dependencias ausentes incluidas exclusiones transitivas. Obtener miembros completos de la misma versión antes de recomponer. Un nodo queda fuera por extensión.
- La relación 7231782 tiene componentes solapados en origen y normalización. Revisar anillos y roles contra la fuente; no habilitar colisión ni render. La cuarentena histórica de dos geometrías no explica el cambio neto de IDs.
- Sin el filtro de razón histórico, con cajas de intersección positiva y contacto geométrico: 2990 pares; 145 con vértice estrictamente interior y 2845 contactos o cruces sin esa evidencia. No implica 2990 errores ni prueba que los demás solo compartan pared. Verificar áreas, medianeras y niveles individualmente.
- 35 componentes peatonales: 764, 359, 138, 18 nodos, nueve pares y 22 aislados. Revisar recorte, niveles y permisos antes de admitir enlaces. No deducir conectividad de proximidad. Las alternativas y continuidad de portales de 121 y 9 teselas no certifican accesos.

## Distribución

© OpenStreetMap contributors, [atribución](https://www.openstreetmap.org/copyright), [ODbL 1.0 §§4.2–4.8](https://opendatacommons.org/licenses/odbl/1-0/). Conservar avisos y licencia. Para uso público de base derivada, incluido a través de obra producida, aplicar compartir igual y ofrecer la base derivada legible por máquina o alteraciones completas y método de reconstrucción en los términos de §4.6. No imponer restricciones adicionales ni DRM sin alternativa libre equivalente. Una colección independiente no cambia automáticamente las licencias de sus otros componentes.

Tratar geometrías transformadas, escenas vectoriales y teselas recuperables como potencial base derivada. Imágenes renderizadas como obras producidas requieren crédito visible y referencia a la licencia; revisar derechos de cada recurso. Código, textos y arte independientes mantienen sus términos propios. Bloquear distribución hasta documentar clasificación, compatibilidad, acceso y aprobación del titular del proyecto. No registrar este paquete en producción.