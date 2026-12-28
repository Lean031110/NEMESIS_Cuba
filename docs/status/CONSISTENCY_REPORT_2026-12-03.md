# Auditoría de coherencia documental — 2026-12-03

> **HISTORICAL_SNAPSHOT — EVIDENCIA FECHADA.** Las ramas, SHA, PR, cobertura, capturas y pruebas descritas corresponden al corte de este informe. No son el estado actual ni instrucciones de integración activas. Consulta [CURRENT_STATUS](CURRENT_STATUS.md) y `docs/DOCUMENTATION_GOVERNANCE_AND_SOURCE_OF_TRUTH.md` antes de actuar.


**Alcance:** revisión de los 44 documentos de `games/nemesis-cuba`, reorganización del índice, corrección de contradicciones y registro del salto de fase autorizado por el propietario (base jugable).
**Resultado:** corpus coherente en sus fuentes canónicas; contradicciones históricas etiquetadas o corregidas. El prototipo no reclama ningún sistema como verificado más allá de lo que el documento 46 demuestra.

## 1. Método

1. Lectura de `README.md`, `AGENT_GUIDE.md`, `MASTER_PROMPT.md` y los documentos 01–43.
2. Contraste de reglas repetidas entre documentos: monedas, tiempo, descanso, fachadas, banca, motor, estados de cliente, privacidad.
3. Comprobación de que cada afirmación técnica externa tiene documento canónico o fuente registrada.
4. Revisión del estado declarado frente al estado real del repositorio (no había código antes de esta sesión).

## 2. Hallazgos y resolución

| # | Hallazgo | Gravedad | Resolución |
|---|---|---|---|
| C-01 | `AGENT_GUIDE.md` y `MASTER_PROMPT.md` fijaban la fase en «solo investigación y diseño» y prohibían escribir código; la orden del propietario del 2026-12-03 pide empezar la base jugable. | Alta (conflicto de autorización) | Registrada la autorización explícita como **NC-062**. Se implementa solo un prototipo local, sin servidor, pagos ni despliegue. El gate de licencia/repositorio independiente (NC-002) sigue abierto para producción. |
| C-02 | Documento 02 §6 afirmaba «No existe conversión» de NEM, contradiciendo el modelo de tres saldos del 25 (NC-026/NC-055). | Alta | Corregido el párrafo de monedas del documento 02; ahora remite al 25 y distingue conversión unidireccional NEM→CUP-R. |
| C-03 | El índice anterior repetía la fila «Banco, ahorro y préstamos», no listaba los documentos 44 ni la carpeta `brand/`, y no indicaba el estado de cada documento. | Media | `docs/README.md` reescrito con registro completo 01–44, estados documentales, precedencia, rutas de lectura y árbol real de carpetas. |
| C-04 | `README.md` del juego decía «Estado: fase 0. No hay juego implementado» y listaba 51 lecturas sin distinguir canónicas de históricas. | Media | Actualizado el estado, añadida sección de base jugable y enlace al índice; la lista de lectura remite al índice y al documento 46. |
| C-05 | `status/CURRENT_STATUS.md` seguía en F0 sin código y sin mencionar el prototipo. | Media | Actualizado con el estado del prototipo, evidencia de pruebas y gates que siguen abiertos. |
| C-06 | `status/42` no distinguía el trabajo real de F1/F2 iniciado. | Media | Filas F2-001, F2-002, F2-005, F2-006 (parcial), F3 (parcial) marcadas `IN_PROGRESS` con evidencia del documento 46; nada se marca VERIFIED salvo lo probado por tests del núcleo. |
| C-07 | Documento 27 sitúa Godot 4 como candidato preferido; el prototipo usa Canvas 2D en TypeScript. Podría leerse como decisión de motor tomada. | Media | Aclarado en el 44: el renderizador Canvas es del prototipo, no cierra NC-037; el benchmark Godot/Phaser/Defold sigue pendiente (F0-022). |
| C-08 | Documento 05 exige inventario municipal, geometrías y licencias antes del mapa productivo. | Media (bloqueo conocido) | El prototipo usa un mapa esquemático determinista, declarado como tal; F0-024 sigue `BLOCKED`. No se presentan límites ni datos geográficos como oficiales. |
| C-09 | Documento 14 habla de un «nombre visible distinto del username si se aprueba», mientras NC-015 y NC-012 usan el username como identidad pública. | Baja | En el prototipo el nombre visible es el username. La separación futura requeriría decisión nueva; no se introduce en silencio. |
| C-10 | Documento 09 contiene dos secuencias de roadmap; la segunda dice sustituir a la primera. | Baja | Se mantiene el texto histórico y prevalece el orden declarado en 09 §«Roadmap armonizado» y en 35. El índice lo refleja. |
| C-11 | Documento 15 conserva reglas anteriores a NC-026. | Baja (histórico) | Ya estaba etiquetado como referencia histórica; el índice lo marca CONTEXTO y remite al 25. |
| C-12 | Varios documentos hablan de «unidades mínimas» sin fijar precisión monetaria. | Baja | El prototipo usa centavos de CUP (entero). El documento 46 lo registra; la precisión oficial de NEM/CUP-R sigue pendiente. |
| C-13 | Documento 28 §8 prohíbe anunciar funciones inexistentes. | Baja | El teléfono del prototipo muestra «Próximamente» para las apps no implementadas y no incluye botones muertos. |
| C-14 | La tabla de fuentes de `research/SOURCES.md` no cubre librerías del prototipo (React, Vite, TypeScript, Canvas). | Baja | No se añaden fuentes nuevas: son dependencias de infraestructura, no afirmaciones científicas. Sus licencias se registran en el `package.json`/lockfile y deberán auditarse antes de distribución (doc 21). |

## 3. Coherencias confirmadas

- **Territorios:** 15 provincias + municipio especial en 05, 28 y el prototipo.
- **Monedas:** CUP ficticio, NEM premium apagado y CUP-R restringido en 25, 31, 37 y 41; el prototipo solo implementa CUP.
- **Tiempo:** 1:1, UTC + `America/Havana`, siesta de 30 s que no mueve el reloj (07, 14, NC-014, NC-044). Implementado y probado.
- **Autoridad:** servidor autoritativo en 03; el prototipo lo incumple de forma declarada por no tener backend (ver 44 §7).
- **Privacidad:** username público, correo y datos personales privados (06, 15, 28); el prototipo no recoge correo ni teléfono.
- **Instituciones:** Némesis Bank, BCN y Tesorería separados (04, 37); el prototipo usa una sola Tesorería de prueba y una cuenta de jugador, sin BCN.
- **Vivienda:** fachadas compartidas y unidades privadas (05 §9, 30, NC-039); el prototipo usa una vivienda estatal de prueba por personaje, sin catastro real.
- **Estados del cliente:** especificados en 39; el prototipo implementa solo un estado «prototipo local» y no promete reconexión.

## 4. Riesgos abiertos tras la revisión

1. **Licencia y repositorio independiente (NC-002):** el código del prototipo vive bajo la licencia del repositorio padre. No debe distribuirse ni explotarse sin resolverlo.
2. **Sin backend:** el cliente es autoridad; cualquier avance multijugador exige migrar el núcleo a un servidor y añadir autenticación.
3. **Datos geográficos:** el mapa es esquemático; usarlo como mapa real sería un error.
4. **Balance económico:** todos los importes son de prueba.
5. **Accesibilidad y móvil real:** no se ha probado en dispositivo físico ni con lector de pantalla.
6. **Propiedad intelectual del logotipo:** es original y generado por código, pero su registro/marca no se ha tramitado.

## 5. Evidencia

- Commit de la base y del corpus: ver historial de la rama `game/nemesis-cuba-foundation-2026-12-02` a partir del 2026-12-03.
- Pruebas del núcleo: `npm test` en `app/` → 11 PASS (libro mayor y simulación), registradas en el documento 46.
- No se ha desplegado nada ni se ha contactado con proveedores externos.


## Actualización y supersesión — auditoría final

Este informe es histórico y cubre la revisión documental inicial del 2026-12-03. La auditoría más reciente y el estado real del prototipo, UI, GitHub Actions, staging, decisiones técnicas y gates se registran en 50_FINAL_REPOSITORY_AUDIT_2026-12-02.md. Las decisiones NC-067–NC-073 y la línea base docs 48–49 prevalecen sobre referencias anteriores a Godot-first, motor abierto, fase solo documental o ausencia de aplicación web. No borrar el registro histórico: leerlo junto al documento 50.
