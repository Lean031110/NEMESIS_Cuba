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
  (país → provincia o municipio especial → municipio), fichas, disponibilidad,
  fuente y hash. Se abre desde la app «País» del teléfono y se carga con
  `import()` diferido.
- `apps/web/src/territory/OriginTerritorySelector.tsx`: selector de los 16
  territorios con validación, grupos separados y conservación de la selección
  ante error. Se muestra como vista previa porque el servidor aún no guarda el
  origen.
- `apps/web/src/territory/territory.css`: adaptación a móvil y escritorio con
  rejilla fluida; no usa polígonos ni mapa inventado.

## 7. Plantillas de escena y prefabs

Modelo en `apps/web/src/game/territory/`:

| Archivo | Responsabilidad |
| --- | --- |
| `sceneModel.ts` | Tipos del config, plantillas y validación sin Phaser. |
| `prefabs.ts` | Un prefab por arquetipo, reutilizado en todo el país (VIS-001). |
| `drawTerritoryScene.ts` | Renderiza el config por capas en Phaser. |
| `pilotScene.ts` | Config del barrio piloto a partir de la geometría del dominio. |

Tres plantillas justificadas: `urban-base` (INLAND), `coastal-base` (COASTAL) e
`interior-base`. Una zona comercial o residencial es una configuración de
`urban-base`, no una plantilla nueva.

Reglas aplicadas y probadas:

- Un perfil `INLAND` con elementos costeros es un error de validación.
- El perfil se declara por escena, nunca por provincia.
- Un edificio del mismo arquetipo usa el mismo `prefab-*` en cualquier
  territorio (probado con Camagüey y La Habana en el modelo).
- Huellas fuera de la escena, ids duplicados y tamaños no positivos bloquean.
- `NeighborhoodScene` ya no dibuja nada: delega en `drawTerritoryScene`.

## 8. Lo que **no** está implementado

1. **Territorio de origen persistido.** El registro crea cuenta y personaje sin
   origen. Falta un contrato del servidor (campo, validación, migración aditiva y
   pruebas) y una decisión del propietario sobre el flujo de creación. El
   selector está listo y probado; la vista previa no finge guardar.
2. **Geometría administrativa.** No hay límites, polígonos ni barrios oficiales.
   El explorador es un selector honesto, no un mapa.
3. **Escenas por municipio.** Solo existe una zona de prueba sintética. Los otros
   167 municipios están registrados, no desarrollados.
4. **Assets aprobados.** No se importó arte de la PR #2 ni se marcó nada como
   `approved`.
5. **Servicios territoriales** (banco, CADECA, hospital…). Sin contrato ni
   backend funcional no se muestran como operativos.

## 9. Evidencia ejecutada

| Prueba | Comando | Resultado |
| --- | --- | --- |
| Exportación y deriva del paquete | `npm --prefix tools/world-content run verify` | 173/173, `territory-export.test.mjs` incluido |
| Catálogo del cliente | `npx vitest run --root apps/web src/territory` | 25 pruebas |
| Plantillas y prefabs | `npx vitest run --root apps/web src/game/territory` | 11 pruebas |
| Typecheck web | `npx tsc -p apps/web/tsconfig.json` | sin errores |
| Build web | `npm run build -w @nemesis/web` | sin errores |
| Explorador en navegador | vista temporal en escritorio (1024 px) | país, provincia y municipio sin errores de consola; 360 px sin comprobar |
| Escena piloto | vista temporal Phaser del config | capas, prefabs y puntos de interacción dibujados |

La escena dentro del juego (con sesión y servidor) no se pudo recorrer en esta
máquina porque no hay PostgreSQL local; el E2E de la PR #39 sigue siendo la
prueba de navegación autoritativa.
