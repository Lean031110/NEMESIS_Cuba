# Segunda pasada — frontend territorial nacional (PR #43)

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Fecha:** 2026-12-10
**Rama:** `feature/national-territory-frontend`
**Base:** PR #39 (`c7597c2`), con la PR #37 ya incorporada en `d3a839a`.
**PR:** #43, en Draft. No se fusionó ninguna PR ni se modificó `main`.

## 1. Estado por concepto

Las etiquetas no se mezclan: un elemento puede estar implementado sin estar
probado, probado sin revisión visual, o bloqueado por un contrato externo.

| Estado | Significado | Elementos |
| --- | --- | --- |
| Implementado | Código presente, sin evidencia de ejecución completa | — |
| Implementado y probado | Pruebas unitarias o de componente en verde | Ficha diferenciada del municipio especial; validador de escenas; arquetipos estables del piloto; prefab nacional de banco; contador de 15 provincias; contrato de origen con CSRF |
| Verificado visualmente | Revisado en navegador real a 360×640, 768×1024 y 1280×720 | Explorador nacional, ficha de provincia, lista y ficha de municipio, ficha de Isla de la Juventud, regreso entre niveles, selector de origen |
| Bloqueado por contrato del servidor | Falta una decisión o contrato que no depende de este cambio | Ninguno para el origen: el contrato aditivo ya existe. La escena piloto sigue sin navegación autoritativa registrada |
| Pendiente de integración | Depende de otra rama o PR | PR #43 sobre la PR #39. La PR #37 ya está incorporada; no debe integrarse otra vez |
| No implementado | Fuera de alcance, declarado para no fingir cobertura | Geometría administrativa real, escenas por municipio, arte aprobado de la PR #2, fachadas de las cinco categorías de vivienda |

## 2. Correcciones de esta pasada

### 2.1 Isla de la Juventud

`TerritoryExplorer` enruta `special-municipality` a una vista propia
(`SpecialMunicipalityView`), no a `ProvinceView`. La ficha:

- identifica el territorio como **municipio especial**;
- explica que depende directamente de Cuba y no de una provincia;
- explica que cuenta como **uno de los 168 municipios**;
- no muestra un contador de municipios ni una sección de municipios
  subordinados;
- mantiene migas de pan `Cuba › Isla de la Juventud`.

`fichaOf` ya no publica `municipalityCount: 0` para el municipio especial:
publica `null`, porque no tiene hijos.

### 2.2 Validador de escenas

`validateSceneConfig()` comprueba, con pruebas por condición:

- valores finitos en tamaño, escala, posiciones y medidas;
- carreteras: orientación, ancho positivo, acera no negativa y límites de la
  escena con ambas aceras;
- parques: huella completa, no solo el centro;
- decoraciones: posición y huella dentro de los límites;
- puntos de interacción: radio finito y positivo, círculo completo dentro;
- elementos costeros: dimensiones o longitud positivas y límites;
- ids duplicados en un único espacio de nombres, también entre categorías;
- plantilla y arquetipos desconocidos;
- capas y elementos que la plantilla no admite.

El renderizador importa `PARK_FOOTPRINT_PX` y `DECORATION_FOOTPRINTS_PX` desde el
modelo y rechaza cualquier config con hallazgos bloqueantes. Validador y
renderizador comparten las reglas dimensionales.

### 2.3 Arquetipos del barrio piloto

`PILOT_BUILDINGS` asigna id y arquetipo explícitos. La geometría se empareja con
los obstáculos del dominio por posición y tamaño, no por índice. Si el orden de
los registros cambia, la configuración no cambia; si la geometría cambia, la
construcción falla en vez de asignar un prefab al azar.

### 2.4 Prefab nacional de banco

Se añade el arquetipo `banco` con `prefab-banco`, compartido por todo el país. La
prueba usa un banco de Camagüey y uno de La Habana y comprueba que ambos
resuelven el mismo `prefabId`. No existen variantes provinciales.

VIS-001 sigue **parcialmente implementado**. Las cinco categorías exteriores de
vivienda (`ECONOMY`, `STANDARD`, `FAMILY`, `UPPER`, `LUXURY`) están aprobadas en
la especificación y **pendientes**: no hay fachada, huella ni `prefabId` para
ellas en esta rama.

### 2.5 Contador y textos del explorador

La sección «Provincias» cuenta **15 provincias** y no 16. El municipio especial
tiene su sección independiente. Los textos separan registro administrativo,
contenido en desarrollo y escena jugable verificada.

### 2.6 Territorio de origen del personaje

- Campo `character.origin_territory_id` (`db/migrations/0023_character_origin_territory.sql`),
  nullable y aditivo.
- Tipo cerrado en `packages/domain/src/origin-territory.ts`: solo los 16 ids de
  primer nivel. Un municipio subordinado no es válido.
- `GET/PUT /auth/character/origin` con sesión, CSRF y validación de cuerpo
  exacto. `GET /auth/session` incluye `originTerritoryId` como campo aditivo.
- El selector del explorador lee el origen guardado y lo persiste.

## 3. Pruebas nuevas y resultados

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| Catálogo, explorador y selector | `npx vitest run --root apps/web src/territory` | **27/27 PASS** (4 archivos: 15 + 7 + 5) |
| Plantillas, prefabs y piloto | `npx vitest run --root apps/web src/game/territory` | **21/21 PASS** |
| Contrato de origen (API) | `npx vitest run services/api/src/auth.test.ts` | **11/11 PASS** |
| TypeScript del monorepo | `npm run typecheck` | exit 0 |
| ESLint | `npm run lint` | exit 0 |
| Formato | `npm run format:check` | 29 archivos correctos |
| Build web | `npm run build -w @nemesis/web` | exit 0 |
| Navegador real (3 resoluciones) | Playwright sobre el explorador | 15 capturas; país, provincia, municipio, municipio especial, regreso y selector |
| E2E completo con sesión | `npm run test:e2e` | **No ejecutado en esta máquina** (requiere PostgreSQL). Los pasos `territorio-nacional`, `territorio-municipio-especial` y `selector-origen` quedan añadidos y los ejecuta GitHub Actions |

Pruebas nuevas destacadas:

- `TerritoryExplorer.test.tsx`: 7 pruebas, incluida la ficha del municipio
  especial y la conexión del selector.
- `sceneModel.test.ts`: 21 pruebas, una por condición del validador y la
  identidad `prefab-banco` Camagüey/La Habana.
- `catalog.test.ts`: paridad entre `ORIGIN_TERRITORY_IDS` y los 16 territorios
  de primer nivel; `municipalityCount` nulo para el municipio especial.
- `auth.test.ts`: 11 pruebas, incluidas las del cuerpo tipado del origen.

La vista previa de desarrollo no tiene API: el selector muestra «No se pudo
contactar con el servidor» y la consola registra 500 de `/auth/character/origin`.
Es esperado en esa vista aislada; el guardado real se prueba en el E2E con API.

## 4. GitHub Actions

- HEAD previo `90fec01e83a8508c8e476f5a17074150e27dbf5a`: **6/6 workflows PASS**.
- SHA de código de esta pasada `71ca1f506728c978371503078fdc9d3b9462e9d9`:
  **12/12 comprobaciones PASS** y PR #43 en `CLEAN`.
- La primera ejecución falló en el laboratorio de migraciones porque 0023 se
  aplicaba antes que 0022; corregido el orden, pasa.
- La segunda ejecución falló en E2E porque la comprobación deliberada de CSRF
  dejaba un 403 en la consola del navegador; ahora se hace desde Node. El paso
  `territorio-*` y `selector-origen` pasan en Chromium real a 360×640,
  768×1024 y 1280×720.
- El commit de documentación que actualiza este informe es posterior y no
  cambia código.

## 5. Capturas

Carpeta: `artifacts/territory-visual/` (ignorada por Git).

| Resolución | Archivos |
| --- | --- |
| 360×640 | `01-nacional.png`, `02-provincia.png`, `03-municipio.png`, `04-municipio-especial.png`, `05-selector-origen.png` |
| 768×1024 | los mismos cinco estados |
| 1280×720 | los mismos cinco estados |

Revisadas: la sección «Provincias» muestra 15, el municipio especial aparece
aparte, su ficha no muestra municipios subordinados y las migas de pan son
`Cuba › Isla de la Juventud`.

## 6. Límites pendientes

- La escena piloto sigue **no verificada**: no se hizo una prueba reproducible
  dentro del juego con sesión y navegación autoritativa. No se cambia
  `verified` a `true`.
- El E2E de navegador de los tres tamaños se ejecuta en GitHub Actions. Si no se
  pudo ejecutar completo en esta máquina, se indica en la sección 3.
- Las fachadas de las cinco categorías de vivienda siguen pendientes.
- No hay geometría administrativa ni escenas por municipio.
- La PR #37 ya está incorporada; no debe integrarse de nuevo.

## 7. Integración Git

- PR #43 basada en la PR #39. No se fusiona.
- PR #37 incorporada previamente en `d3a839a`; no se cierra ni se integra otra
  vez.
- `main` sin cambios. Otras ramas sin reescritura.
