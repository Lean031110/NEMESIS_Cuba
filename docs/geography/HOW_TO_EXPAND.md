# Cómo ampliar el mundo

Todo lo siguiente se hace **sin editar el motor**. Si una operación exige tocar
el generador, es una extensión del sistema compartido y debe llevar pruebas y
subida de `GENERATOR_VERSION`.

## Añadir un municipio

1. Corregir la referencia ONEI con su generador:
   `node tools/world-content/reference/cuba-administrative/build-reference.mjs`.
2. Sincronizar el catálogo: `node tools/geography/sync-administrative.mjs`.
3. Regenerar: `npm run geography:generate`.
4. Verificar: `npm run test:geography`.

El municipio recibe ancla, localidad, escena, semilla, hash, portales y entrada
en el manifiesto. No se escribe ningún mapa a mano.

## Crear una ciudad o un pueblo nuevo

Un asentamiento nuevo es un municipio nuevo. Para cambiar su carácter:

- el **tipo** sale de `settlementTypeFor()` en `national/catalog.ts` (capital,
  ciudad media, pueblo, comunidad rural, costa, industria);
- el **perfil ambiental** sale de la ubicación y el relieve;
- la **variante** se cambia con `generateSettlement(id, { seed })` para obtener
  otra trama reproducible sin cambiar el id.

Si se quiere fijar una variante canónica distinta, se cambia la semilla de
ubicación del municipio en el catálogo nacional, se sube `GENERATOR_VERSION` y
se regenera. El hash cambia; el id no.

## Añadir un barrio

Los barrios (distritos) se generan por plantilla:

- `DISTRICTS_BY_SIZE` decide cuántos hay;
- el generador los reparte en cuadrícula dentro del suelo;
- `districtName()` produce nombres reproducibles.

Para un barrio planificado con nombre y uso propios, se amplía la plantilla del
tipo de asentamiento con distritos explícitos y se añade la prueba de
determinismo. No se crea una variante visual local ni un estilo por página.

## Añadir una carretera nacional

En `navigation/nationalNetwork.ts`, añadir un `RouteLink` a
`nationalRouteLinks()` con:

- `from` y `to` (ids de municipio);
- `kind` (`road`, `train`, `ferry`, `air`);
- `distance`, `minutes`, `modes`;
- `name` visible.

Después:

```bash
npm run test:geography
npm run bench:geography
```

La auditoría nacional comprobará que el grafo sigue conexo y que ninguna ruta
terrestre cruza agua sin ferri.

## Añadir un edificio o servicio

1. Añadir el arquetipo a `ARCHETYPE_SPECS` en `settlement/buildings.ts` con
   categoría, tamaño, interactividad, servicios, horario y perfiles.
2. Si es interactivo, añadir su plantilla a `INTERIOR_TEMPLATES`.
3. Mapear el arquetipo a un prefab compartido en `settlement/sceneExport.ts`.
4. Si es esencial, añadirlo a `ESSENTIAL_SERVICES`.
5. Añadir prueba de acceso, interior y proyección.
6. Subir `GENERATOR_VERSION` y regenerar.

No se crea un tipo de edificio distinto por ciudad.

## Añadir un interior

- Un interior pertenece a un edificio interactivo.
- El plano se genera con el mismo esquema: pasillo, habitaciones, puertas,
  `spawn` y `exit`.
- Para un plano especial (hospital, escuela, banco), se añade una plantilla en
  `INTERIOR_TEMPLATES` y se referencia desde el arquetipo.
- El validador exige que la huella coincida, que no haya solapes y que la
  puerta exterior sea única y bidireccional.

## Añadir un medio de transporte

1. Añadir el modo a `ACCESS_MODES` en `types.ts`.
2. Declarar su velocidad y accesibilidad en las plantillas de calle.
3. Añadir el tipo de arista/transporte en el grafo.
4. Declarar sus enlaces nacionales (`ferry`, `air`, etc.).
5. Añadir pruebas de ruta y de restricción.
6. Subir el formato si cambia el contrato de datos.

## Añadir una localidad sin tocar el motor

La vía soportada es la administrativa: una localidad nueva entra como municipio
nuevo en la referencia ONEI. Si se trata de una localidad de prueba, se usa el
fixture `TEST_ONLY` del paquete de pruebas, nunca el catálogo de producción.

## Coste de regeneración

Generar los 168 paquetes y el manifiesto tarda menos de un segundo en el entorno
de desarrollo. La regeneración es global y determinista: si solo cambia una
provincia, los demás hashes permanecen iguales y el diff de `data/` muestra solo
los archivos afectados.

## Lista de verificación de una ampliación

- [ ] El id es estable y no depende del nombre visible.
- [ ] El paquete valida sin errores.
- [ ] La escena se proyecta sin `blockingFindings`.
- [ ] Hay acceso y salida para cada edificio interactivo.
- [ ] La red nacional sigue conexa.
- [ ] Los artefactos se regeneraron y `--check` pasa.
- [ ] Hay prueba nueva que falla sin el cambio.
- [ ] La documentación y la matriz de trazabilidad se actualizaron.
