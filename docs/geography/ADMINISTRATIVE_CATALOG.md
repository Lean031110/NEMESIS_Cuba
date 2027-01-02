# Catálogo administrativo

## Contenido

| Nivel | Cantidad | Códigos |
| --- | ---: | --- |
| País | 1 | sin código; `metadata.isoAlpha2 = CU` |
| Provincias | 15 | `21`–`35` |
| Municipio especial | 1 | `4001` |
| Municipios de provincia | 167 | cuatro dígitos |
| Municipios totales | 168 | 167 + 4001 |

La lista se sincroniza desde la referencia ONEI validada del repositorio:
`tools/world-content/reference/cuba-administrative/cuba-administrative.json`.
Esa referencia **no contiene geometría**, población ni área; solo la división
político-administrativa con fuente, fecha de consulta y confianza.

## Identificadores

- `id`: slug estable derivado del nombre oficial con acentos plegados. Ejemplo:
  `cu-santiago-de-cuba-songo-la-maya`.
- `administrativeCode`: dos dígitos para provincia y cuatro para municipio.
- `parentId`: provincia para un municipio; `cu` para provincias y para la Isla
  de la Juventud.
- El nombre nunca se usa como clave. Cambiar el nombre visible no rompe ids.

## Sincronización y hash

`tools/geography/sync-administrative.mjs` copia únicamente id, tipo, código,
nombre y padre; después calcula SHA-256 sobre la proyección ordenada por id.

```bash
node tools/geography/sync-administrative.mjs          # reescribe
node tools/geography/sync-administrative.mjs --check  # detecta deriva
```

Hash actual del catálogo: `b880cdc85ebd3b49f1dd7887f02029ec457b1e186b71966c59840f69c6a8a37e`.

El paquete comprueba el hash al cargar. Si el archivo generado cambia sin
regenerar el hash, el módulo lanza un error explícito y todas las pruebas
fallan.

## Capitales

Cada territorio tiene una capital administrativa declarada en el generador de
la referencia. La capital se usa para:

- jerarquizar la red nacional de carreteras y tren;
- asignar el tipo `provincial-capital` o `metropolis`;
- ordenar rutas de referencia.

La ubicación de la capital en el mapa es `GAME_GENERATED`; no es una coordenada
real.

## Validaciones

`auditAdministrativeCatalog()` comprueba:

- 16 territorios de primer nivel;
- 15 provincias y un municipio especial;
- 168 municipios sin ids ni códigos duplicados;
- padre existente y del tipo correcto;
- códigos de cuatro dígitos;
- capital dentro del territorio;
- hash sin deriva.

Estas comprobaciones se ejecutan en `tests/administrative.test.ts` y dentro de
la auditoría nacional.

## Añadir o corregir un municipio

1. Corregir la referencia ONEI en `tools/world-content/reference/` mediante su
   generador; no editar el JSON a mano.
2. Ejecutar `node tools/geography/sync-administrative.mjs`.
3. Ejecutar `npm run geography:generate`.
4. Ejecutar `npm run test:geography`.

El nuevo municipio recibe automáticamente localidad, semilla, escena y entrada
en el manifiesto. No hay que tocar el motor.
