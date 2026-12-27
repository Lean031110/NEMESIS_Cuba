# Diseño provincial — Camagüey (30) · Fase B1

> Documento de diseño (Fase B del Prompt Maestro). No es cartografía ni
> geometría jugable: define qué es **dato verificable**, qué es
> **aproximación sintética documentada** y qué se construirá después en las
> fases C/D. Rama de trabajo: `feat/world-camaguey-pilot`.

## 1. Dato verificable (fuentes oficiales, ya en el repo)

| Hecho | Fuente |
|---|---|
| La provincia **30 es Camagüey** y comprende **13 municipios** (códigos 01–13): Carlos M. de Céspedes, Esmeralda, Sierra de Cubitas, Minas, Nuevitas, Guaímaro, Sibanicú, Camagüey, Florida, Vertientes, Jimaguayú, Najasa y Santa Cruz del Sur | ONEI, *División Político-Administrativa* — https://redatam.onei.gob.cu/redatam/ONEI/DPA.PDF (acceso 2026-12-08) |
| Cuba se divide en **15 provincias y 168 municipios** (incluido el municipio especial Isla de la Juventud); Camagüey es una de las 15 | Ley No. 110 (Gaceta Oficial No. 023/2010) — http://juriscuba.com/wp-content/uploads/2015/10/Ley-No.-110-De-la-Division-Politica-Administrativa.pdf |
| El Anuario Estadístico de Camagüey 2023 recoge la DPA vigente y estadísticas por municipio (referencia de nomenclatura, **no** de geometría) | ONEI Camagüey — http://www.onei.gob.cu/sites/default/files/publicaciones/2024-12/anuario-estadistico-provincial-2023-camaguey.pdf |
| Los límites municipales cambian por ley (cesiones entre Esmeralda, Sierra de Cubitas, Minas, Sibanicú y Guaímaro); **no** deben codificarse como constantes del juego | Decreto-Ley No. 269 (2010) — https://www.fgr.gob.cu/sites/default/files/2021-04/Decreto%20Ley%20269.pdf |

Estas fuentes ya viven en el pipeline (`tools/world-content/reference/`,
`tools/world-content/data/camaguey-demo/world.json`) y en el catálogo
(`apps/web/src/territory/data/cuba-territories.json`, aviso: *«Referencia
administrativa: nombres, códigos y jerarquía. No contiene geometría,
límites, barrios ni escenas»*).

**Pista secundaria, no verificada:** EcuRed indica que la ciudad de Camagüey
es cabecera provincial, se divide en cuatro distritos y enumera consejos
populares (https://www.ecured.cu/Portal:Camag%C3%BCey). Se usará solo como
pista de nomenclatura para barrios; nunca como dato oficial.

## 2. Municipios de Camagüey y orden de construcción

| Código | ID en catálogo | Municipio | Rol en el mundo (diseño) |
|---|---|---|---|
| 3001 | cu-camaguey-carlos-m-de-cespedes | Carlos M. de Céspedes | Rural/agrícola |
| 3002 | cu-camaguey-esmeralda | Esmeralda | Rural; límites ajustados por DL-269 |
| 3003 | cu-camaguey-sierra-de-cubitas | Sierra de Cubitas | Rural serrano |
| 3004 | cu-camaguey-minas | Minas | Rural; límites ajustados por DL-269 |
| 3005 | cu-camaguey-nuevitas | Nuevitas | Costero (bahía) — perfil COASTAL futuro |
| 3006 | cu-camaguey-guaimaro | Guaímaro | Rural; límites ajustados por DL-269 |
| 3007 | cu-camaguey-sibanicu | Sibanicú | Rural; límites ajustados por DL-269 |
| **3008** | **cu-camaguey-camaguey** | **Camagüey (cabecera)** | **Piloto B2/C2 — primera escena jugable** |
| 3009 | cu-camaguey-florida | Florida | Intermedio urbano/rural |
| 3010 | cu-camaguey-vertientes | Vertientes | Rural |
| 3011 | cu-camaguey-jimaguayu | Jimaguayú | Rural |
| 3012 | cu-camaguey-najasa | Najasa | Rural |
| 3013 | cu-camaguey-santa-cruz-del-sur | Santa Cruz del Sur | Costero sur — perfil COASTAL futuro |

Todos están en estado `draft` en el catálogo (sin geometría ni escenas).
La construcción sigue el orden del Prompt Maestro §11: primero la ciudad de
Camagüey (3008) como zona piloto validada; después el resto de municipios,
uno a uno, y luego las demás provincias en el orden del catálogo.

## 3. Aproximación sintética documentada (lo que NO es cartografía)

- **Geometría provincial:** no se copió ninguna coordenada, límite municipal
  ni red vial oficial. La disposición espacial de municipios en el mundo
  jugable será una **trama inventada y coherente** (cabecera al centro,
  municipios alrededor, corredores viales sintéticos), marcada
  `synthetic: true` en el contenido. El validador del pipeline rechaza
  declarar escenas sintéticas como territorios reales sin esta marca.
- **Ciudad de Camagüey (piloto):** barrio ficticio con identidad camagüeyana
  (calles, aceras, parque/plaza, bodega, consultorio, escuela, mercado,
  casa, delegación — los arquetipos que ya usa el piloto de La Habana),
  sin pretender reproducir calles reales. Los nombres de distritos/consejos
  populares de EcuRed se tratarán como inspiración de nomenclatura, no como
  mapa.
- **Distancias y viajes:** los tiempos entre municipios serán valores de
  diseño del juego (no distancias reales), ajustables sin tocar el catálogo
  administrativo.

## 4. Sistema de terrenos ya generado (Fase C1, insumo del piloto)

Cadena Wang 16px construida con PixelLab, encadenada por `base_tile_id`:

`tierra seca ↔ hierba ↔ asfalto ↔ acera`

| Paso | Tileset | Archivo | Estado |
|---|---|---|---|
| C1a | tierra/hierba | `assets/tilesets/camaguey-pilot/tileset-tierra-hierba-16px.png` | draft |
| C1b | hierba/asfalto | `assets/tilesets/camaguey-pilot/tileset-hierba-asfalto-16px.png` | draft |
| C1c | asfalto/acera | `assets/tilesets/camaguey-pilot/tileset-asfalto-acera-16px.png` | draft |

Uso previsto en la escena piloto: suelo de tierra/hierba en bordes y
parque, asfalto en calles, acera de concreto bordeando las calles. El borde
marrón pronunciado de C1b se revisará en la integración (Fase D).

## 5. Siguiente unidad de trabajo (B2/C2)

Escena piloto **«Camagüey — barrio»** asignada a `cu-camaguey-camaguey`
(3008), siguiendo el formato `nemesis.playable-scenes/1`:

- Calles y aceras con la cadena C1 (asfalto/acera), intersecciones conectadas.
- Parque/plaza central, edificios por arquetipo con puntos de interacción.
- Colisiones y navegación vía `@nemesis/domain` (el servidor valida; el
  cliente dibuja) y paridad dominio↔contenido por id estable.
- Validación: `scenes:check`, `test:territory-content`, pruebas del pipeline.

Después: objetos urbanos reutilizables (C3), interiores con portales (B3) y
expansión municipal (3001–3013).

## 6. Lo que este documento NO afirma

- No contiene límites, coordenadas ni distancias oficiales.
- No declara ninguna escena como cartografía real de Camagüey.
- Los assets C1 están en `draft`: no son arte aprobado hasta revisión del
  propietario (el test del registro lo exige).

## 7. EXP-2 — Carlos Manuel de Céspedes (3001): evidencia y límites

La nomenclatura del municipio y su código se toman del cuadro de la ONEI citado
en §1 (DPA), y el identificador canónico es
`cu-camaguey-carlos-m-de-cespedes`. El perfil de diseño rural/agrícola es una
clasificación de juego, no una afirmación de uso de suelo oficial.

Como referencia temática secundaria, la página de EcuRed sobre la localidad
cabecera «Céspedes»
(https://www.ecured.cu/C%C3%A9spedes_(Carlos_Manuel_de_C%C3%A9spedes), consulta
2026-12-23) describe agricultura, ganadería y actividad cañera. También relata
la llegada del ferrocarril Ciego de Ávila–Camagüey en 1901–1902 y un acuerdo de
urbanización en 1913 con ocho calles, doce manzanas y una plaza. Estos pasajes
no son una fuente cartográfica ni una verificación independiente: orientan
únicamente una identidad rural/agrícola genérica. No se trasladan su trazado,
estación, central azucarero, coordenadas ni distancias a la escena.

La consulta a https://onei.gob.cu/30-camaguey no produjo contenido extraíble en
esta revisión; no se atribuye a esa página ningún dato adicional. La escena
`barrio-cespedes-sintetico` es íntegramente sintética, interior (`INLAND`) y de
escala jugable común (480 × 360); el camino, la plaza, las viviendas, los
servicios y los objetos de ambientación son una composición procedural
inventada, no una reconstrucción del poblado ni del municipio. Usa arquetipos
compartidos y no consume generaciones PixelLab.
