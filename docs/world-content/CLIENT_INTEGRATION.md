# Integración del catálogo territorial en el cliente web

**Estado:** IMPLEMENTED y VERIFIED con pruebas reproducibles. El catálogo, el
explorador, las fichas y las plantillas de escena funcionan; la creación de
personaje todavía no guarda territorio de origen porque el servidor no tiene
ese contrato (ver §8).

Este documento describe cómo el frontend de NÉMESIS CUBA consume el World
Content Registry de la PR #37 sin duplicar datos, sin inventar geometría y sin
meter APIs de Node.js en el bundle del navegador.

## 1. Decisión: paquete estático validado en la construcción

El registro usa `node:fs`, `node:crypto` y validadores síncronos de fichero. No
se puede importar desde el navegador. Se evaluaron dos opciones:

| Opción | Resultado |
| --- | --- |
| API de lectura territorial | Rechazada en esta entrega: obliga a inventar endpoints y a mantener autoridad de contenido en el servidor antes de que exista el contrato. |
| Paquete estático versionado servido con la web | **Elegida**: el contenido es de solo lectura, cabe en 64 KB y no añade tráfico de API ni estados de carga. |

El paquete se genera **después** de validar el catálogo con el pipeline real
(`loadValidatedCatalog`), así que un catálogo inválido no produce un paquete.

```text
tools/world-content/reference/cuba-administrative/cuba-administrative.json
        │  loadValidatedCatalog()  (schema + jerarquía + códigos + hash)
        ▼
tools/world-content/src/territory-export.mjs
        │  buildTerritoryPayload() + comprobación de conteos
        ▼
apps/web/src/territory/data/cuba-territories.json   (estático, versionado)
        │  import de Vite (chunk diferido de la app «País»)
        ▼
apps/web/src/territory/catalog.ts  (consultas tipadas, solo lectura)
```

Comandos:

```sh
npm run territory:export   # regenera el paquete del cliente
npm run territory:check    # falla si el paquete quedó desfasado
npm --prefix tools/world-content run verify   # incluye territory:check
```

## 2. Formato del paquete

`nemesis.territory-client/1`, generado de forma determinista.

| Campo | Contenido |
| --- | --- |
| `catalogId`, `catalogRole` | `cuba-administrative`, `reference` |
| `contentVersion` | versión semántica del catálogo de origen |
| `contentHash` | SHA-256 del catálogo validado; cambia con cualquier cambio de datos |
| `contractVersion`, `schemaVersion` | 2.0.0 y 2 |
| `source` | ONEI, título, URL y fecha de consulta (2026-12-08) |
| `counts` | 184 registros, 15 provincias, 1 municipio especial, 167 municipios, 168 con el especial, 16 de primer nivel |
| `notice` | aviso de referencia administrativa sin geometría |
| `territories[]` | `id`, `type`, `name`, `parentId`, `administrativeCode`, `description`, `status`, `nameNote?` |

No se exporta geometría, escenas, rutas, assets ni flags de juego. El paquete de
referencia no los tiene y no se inventan.

## 3. Consultas del cliente

`apps/web/src/territory/catalog.ts` construye los índices una vez y expone:

- `firstLevelTerritories()` → los 16 territorios de primer nivel.
- `listMunicipalities(provinceId)` → municipios de una provincia; el municipio
  especial devuelve una lista vacía porque no contiene municipios.
- `territoryPath(id)` → país › provincia › municipio.
- `fichaOf(id)` → ficha tipada con padre, ruta, conteo de municipios, escenas,
  disponibilidad, descripción y fuente.
- `availabilityOf(territory)` / `availabilityOfId(id)` → estados separados.

Ningún componente repite nombres de municipios: todo sale del catálogo.

## 4. Estados de disponibilidad

Se mantienen seis estados independientes. Estar registrado no implica ser
jugable, y tener código administrativo no implica tener contenido.

| Estado | Cómo se calcula |
| --- | --- |
| `registered` | El registro existe en el catálogo validado. |
| `selectableAsOrigin` | Provincia o municipio especial (doc 47). |
| `contentInDevelopment` | Hay una escena enlazada marcada en desarrollo. |
| `publishedContent` | Hay una escena enlazada publicada. |
| `verifiedPlayableScene` | Hay una escena enlazada con `verified: true`; hoy ninguna. |
| `retired` | `status === 'retired'`; hoy ninguno. |

## 5. Enlaces territorio → escena

`apps/web/src/territory/sceneLinks.ts` es una lista explícita, no un cálculo.
Cada enlace declara territorio, escena, etiqueta, perfil ambiental, si es
sintética, si está en desarrollo, si está publicada, si está verificada y una
nota. Reglas:

- Solo aparece lo que existe.
- `synthetic: true` se muestra en la interfaz.
- `verified` exige pruebas reproducibles de navegación; ningún agente lo activa
  por iniciativa propia.

Enlace actual: `cu-la-habana` → `barrio-primer-encuentro`, perfil `INLAND`,
sintético, en desarrollo, no verificado. El dominio llama «La Habana» al
municipio del barrio, pero en el catálogo es una provincia; por eso el enlace
apunta a la provincia y **no** inventa un municipio.

## 6. Interfaz

- `apps/web/src/territory/TerritoryExplorer.tsx`: explorador nacional
  (país → provincia → municipio, y una vista propia para el municipio especial),
  fichas, disponibilidad, fuente y hash. Se abre desde la app «País» del teléfono
  y se carga con `import()` diferido.
- `apps/web/src/territory/SpecialMunicipalityView`: rama de presentación del
  municipio especial dentro del explorador. No es provincia, depende
directamente de Cuba, cuenta como uno de los 168 municipios y no muestra una
sección de municipios subordinados.
- `apps/web/src/territory/OriginTerritorySelector.tsx`: selector de los 16
  territorios con validación, grupos separados y conservación de la selección
  ante error. El explorador lo conecta con `GET/PUT /auth/character/origin`.
- `apps/web/src/territory/territory.css`: adaptación a móvil y escritorio con
  rejilla fluida; no usa polígonos ni mapa inventado.

## 7. Plantillas de escena y prefabs

Modelo compartido en `packages/domain/src/scene.ts`; el cliente solo reexporta:

| Archivo | Responsabilidad |
| --- | --- |
| `packages/domain/src/scene.ts` | Tipos del config, plantillas, huellas visuales, parsing `unknown` y validación sin Phaser. |
| `apps/web/src/game/territory/sceneModel.ts` | Reexporta el contrato; no tiene copia local. |
| `prefabs.ts` | Un prefab por arquetipo, reutilizado en todo el país (VIS-001). |
| `drawTerritoryScene.ts` | Parsea, valida y renderiza por capas; rechaza `unknown` inválido. |
| `playableScenes.ts` | Carga y revalida el paquete estático de escenas. |
| `pilotScene.ts` | Carga el piloto del paquete y contrasta ids y geometría con el dominio. |

Tres plantillas justificadas: `urban-base` (INLAND), `coastal-base` (COASTAL) e
`interior-base`. Una zona comercial o residencial es una configuración de
`urban-base`, no una plantilla nueva.

Reglas aplicadas y probadas:

- Un perfil `INLAND` con elementos costeros es un error de validación.
- El perfil se declara por escena, nunca por provincia.
- Un edificio del mismo arquetipo usa el mismo `prefab-*` en cualquier
  territorio (probado con el banco de Camagüey y el de La Habana, mismo
  `prefab-banco`).
- Los obstáculos del dominio tienen `visualId`; el contenido se asocia por id,
  no por posición ni por índice. El dominio conserva la autoridad de colisión.
- Huellas fuera de la escena, ids duplicados en cualquier categoría, valores no
  finitos, carreteras mal orientadas y capas no admitidas bloquean.
- El validador y el renderizador comparten las huellas de edificio (techo,
  sombra y acera), parque, decoraciones, muelle, marcador y etiqueta. La
  etiqueta de interacción usa una caja común con recorte explícito.
- `parseSceneConfig(unknown)` detecta JSON incompleto o malformado antes del
  validador semántico. El renderizador nunca dibuja datos sin validar.
- `NeighborhoodScene` ya no dibuja nada: delega en `drawTerritoryScene`.

## 7b. Pipeline de contenido jugable

| Paso | Herramienta |
| --- | --- |
| 1. Autoría | `tools/world-content/content/playable-scenes/scenes.json` |
| 2. Parsing y validación semántica | `@nemesis/domain` (`parseSceneConfig`, `validateSceneConfig`) |
| 3. Referencias | territorios de primer nivel, ids únicos, paridad del piloto con `FIRST_NEIGHBORHOOD` |
| 4. Separación | una escena sintética no puede apuntar a un territorio real (salvo el piloto documentado) |
| 5. Exportación | `node tools/world-content/src/scene-export.mjs` |
| 6. Hash y versión | `contentHash` SHA-256 y `contentVersion` en el paquete |
| 7. Deriva | `npm run scenes:check` en CI |
| 8. Carga | `playableScenes.ts` revalida y no usa Node ni el filesystem |

Las tres configuraciones de demostración son `zona-comercial-sintetica`
(`urban-base`), `costa-sintetica` (`coastal-base`) e
`interior-bodega-sintetico` (`interior-base`). No se asignan a municipios
reales. El registro administrativo sigue sin escenas.

## 7c. Arquetipos, vivienda y activos

- 15 arquetipos visuales: bodega, CADECA, mercado, escuela, consultorio,
  hospital, farmacia, postal, delegación, banco, restaurante, cafetería,
  vivienda (`casa`), parque y transporte. Tener prefab no da funcionalidad.
- `HOUSING_VISUAL_PROFILES` define las cinco categorías VIS-001 con
  `housingVisualTier`, `visualPrefabId`, `footprintId`, `interiorTemplateId`,
  versión y reglas de colocación. Las fachadas siguen siendo placeholders; no
  se declaran aprobadas ni se inventan precios.
- `tools/world-content/content/assets/registry.json` registra procedencia y
  licencia. Todos los prefabs actuales son `code-drawn-placeholder` en estado
  `draft`; ningún activo está `approved`.

## 8. Estado y límites

Implementado y probado:

- Ficha diferenciada del municipio especial.
- Validador de escenas endurecido, con pruebas por condición.
- Arquetipos estables del barrio piloto por id, no por índice.
- Prefab nacional de banco (`prefab-banco`), compartido por Camagüey y La Habana.
- Contador de 15 provincias en la sección «Provincias».
- Contrato de territorio de origen: campo aditivo
  `character.origin_territory_id`, ids cerrados de primer nivel, lista cerrada
  con clave foránea (`0024`), `GET/PUT /auth/character/origin` con sesión y
  CSRF, origen inmutable (`409 origin_already_set`) y onboarding obligatorio.
- Contenido jugable exportado desde el registro; el piloto se carga del paquete
  y se contrasta con el dominio por `visualId`.

Verificado visualmente: explorador, ficha de provincia, lista y ficha de
municipio, ficha del municipio especial, regreso entre niveles y selector de
origen a 360×640, 768×1024 y 1280×720. Detalle en
[../status/88_NATIONAL_TERRITORY_PASS2.md](../status/88_NATIONAL_TERRITORY_PASS2.md).

**No implementado:**

1. **Fachadas de vivienda finales de VIS-001.** Las cinco categorías tienen
   perfil visual y reglas, pero las fachadas siguen siendo placeholders de
   Phaser sin arte aprobado. VIS-001 permanece parcial.
2. **Geometría administrativa.** No hay límites, polígonos ni barrios oficiales.
   El explorador es un selector honesto, no un mapa.
3. **Escenas por municipio.** Solo existe una zona de prueba sintética. Los otros
   167 municipios están registrados, no desarrollados.
4. **Assets aprobados.** No se importó arte de la PR #2 ni se marcó nada como
   `approved`; el registro solo contiene placeholders en `draft`.
5. **Servicios territoriales** (banco, CADECA, hospital…). Sin contrato ni
   backend funcional no se muestran como operativos; solo existe el prefab
   visual compartido.
6. **Escena piloto verificada.** El E2E navega la escena con sesión, pero el
   criterio de verificación visual sigue pendiente; `verified` permanece en
   `false`.

## 9. Evidencia ejecutada

| Prueba | Comando | Resultado |
| --- | --- | --- |
| Exportación y deriva del paquete | `npm --prefix tools/world-content run verify` | 173/173, `territory-export.test.mjs` incluido |
| Catálogo y explorador | `npx vitest run --root apps/web src/territory` | 27 pruebas |
| Plantillas y prefabs | `npx vitest run --root apps/web src/game/territory` | 21 pruebas |
| Contrato de origen (API) | `npx vitest run services/api/src/auth.test.ts` | 11 pruebas |
| Typecheck web | `npx tsc -p apps/web/tsconfig.json` | sin errores |
| Build web | `npm run build -w @nemesis/web` | sin errores |
| Explorador en navegador | Playwright, tres resoluciones | país, provincia, municipio, municipio especial, regreso y selector |
| Escena piloto | vista temporal Phaser del config | capas, prefabs y puntos de interacción dibujados; no verificada |

La escena dentro del juego con sesión y navegación autoritativa sigue sin
marcarse como verificada. El paso `territorio-*` del E2E cubre la navegación
real cuando GitHub Actions ejecuta `npm run test:e2e`.

## 10. Integración del cliente en la cuarta pasada (2026-12-10)

`playableScenes.ts` ya no confía en el JSON: llama a
`verifyPlayableSceneBundle` antes de construir el mapa de escenas. Si el formato,
la versión, los ids o el SHA-256 no coinciden, el módulo lanza un error y el
motor no dibuja.

`OriginOnboarding.tsx` distingue por código:

- `200` con el mismo id: idempotente; entra al mundo.
- `409 origin_already_set`: consulta el origen guardado, lo muestra y solo
  permite continuar con ese valor. No cambia el origen ni la posición.
- Cualquier otro error: conserva la selección y permite reintentar.

El paquete incluye `status` por escena. El cliente puede mostrar "en revisión" o
"publicado"; no puede convertir una escena sintética en cartografía real.
