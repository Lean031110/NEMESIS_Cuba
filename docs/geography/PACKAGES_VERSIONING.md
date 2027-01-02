# Paquetes, publicación y versionado

## Formatos

| Formato | Constante | Contenido |
| --- | --- | --- |
| `nemesis.settlement/1` | `SETTLEMENT_FORMAT` | Paquete municipal completo. |
| `nemesis.national-geography/1` | `NATIONAL_MANIFEST_FORMAT` | Manifiesto de 168 municipios. |
| `nemesis.settlement-scenes/1` | literal en `sceneExport.ts` | 16 paquetes provinciales de escena. |
| `nemesis.geographic-atlas/1` | `ATLAS_FORMAT` | Atlas nacional. |

## Versiones

- `GEOGRAPHY_CONTENT_VERSION`: versión del contenido publicado.
- `GENERATOR_VERSION`: versión del generador. Cambia cuando cambia una regla de
  layout, nombres, edificios o interiores.
- `hash`: SHA-256 de la proyección canónica del paquete.
- `manifestHash`: SHA-256 del manifiesto sin su propio hash.
- `contentHash` de un bundle de escenas: SHA-256 del bundle sin su hash.
- `contentHash` de un sector: `sha256(hashDelPaquete + "|" + sectorId)`.

## Artefactos

```
packages/geography/data/
├── national-manifest.json
├── atlas.json
├── coverage-report.json
└── scenes/
    ├── 21.json … 35.json
    └── 4001.json
```

Los JSON de `data/` y `administrative.generated.ts` están excluidos de Prettier:
su formato lo fija el generador. CI comprueba igualdad byte a byte con
`npm run geography:check`.

## Regeneración

```bash
npm run build -w @nemesis/geography
node tools/geography/generate.mjs --write
npm run test:geography
```

En CI solo se ejecuta `--check`; nunca se reescriben artefactos en el job.

## Compatibilidad

- Añadir un campo opcional a un registro no cambia el formato.
- Cambiar el significado de un campo obligatorio exige subir el formato.
- Cambiar el layout exige subir `GENERATOR_VERSION` y regenerar todos los hashes.
- Los paquetes provinciales se pueden regenerar y sustituir de forma
  independiente; el manifiesto nacional se recalcula al final.
- Un paquete retirado se elimina de `data/scenes` y del manifiesto; el resto no
  cambia.
- Los ids de municipio, escena y sector son estables entre versiones.

## Despliegue

- La web importa el atlas estático y los paquetes provinciales bajo demanda.
- La API sirve municipio, escena y sector con `ETag` y caché inmutable.
- El paquete no necesita migración de base de datos para lectura.
- Un cambio de contenido invalida la caché por el nuevo `ETag`.

## Paquete independiente

`@nemesis/geography` es un workspace privado. Se puede construir, probar,
versionar y retirar sin tocar el motor de juego. Sus dependencias de ejecución
son cero; solo usa la biblioteca estándar de Node y TypeScript.
