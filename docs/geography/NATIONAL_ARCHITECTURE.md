# Arquitectura geográfica nacional

## Jerarquía única

```
CUBA
└── 15 provincias + 1 municipio especial
    └── 168 municipios
        └── 168 localidades representativas
            └── distritos y barrios
                └── manzanas y sectores
                    └── calles y vías
                        └── parcelas y edificios
                            └── accesos
                                └── interiores
```

Cada nivel referencia a su padre por `parentId`. Los ids son estables y no
dependen del nombre visible. Los códigos administrativos (`21`, `3008`, `4001`)
también son estables y se conservan en todos los niveles.

## Separación obligatoria de datos

| Clase | Uso en este paquete | Ejemplo |
| --- | --- | --- |
| `ADMINISTRATIVE_REFERENCE` | Ids, códigos, nombres y jerarquía. | `3008` → Camagüey. |
| `REAL_REFERENCE` | No se usa geometría real en producción. | Reservado para futuras capas con licencia resuelta. |
| `GAME_GENERATED` | Silueta, provincias, calles, edificios, interiores, rutas. | Semilla + hash del municipio. |
| `TEST_ONLY` | Escena piloto histórica del barrio y sus pruebas. | `apps/web/src/game/territory/pilotScene.ts`. |

Las tramas urbanas no se presentan como cartografía oficial. El atlas público
lleva un aviso visible y cada escena declara `synthetic: true` y procedencia
`GAME_GENERATED`.

## Módulos y dependencias

```
administrative ──► national/catalog ──► settlement/generator ──► coverage
       │                  │                    │                    │
       │                  │                    ├─► settlement/validate
       │                  │                    ├─► settlement/sceneExport
       │                  │                    └─► streaming/partition
       │                  │
       └──────────► navigation/nationalNetwork ──► nationalValidation
                              │
                        navigation/graph
```

- La geometría no importa Phaser ni Fastify.
- `sceneExport` adapta el paquete a la escena compartida; no crea estilos.
- La API solo lee el paquete; no acepta geometría del cliente.
- El motor no se edita para añadir una localidad: se añade una plantilla o se
  regenera con otra semilla.

## Invariantes

1. El servidor es la autoridad sobre territorios, escenas, rutas y accesos.
2. El cliente no calcula saldos, permisos ni estados de publicación.
3. Una zona costera no convierte toda la provincia en playa: el perfil se decide
   por zona.
4. La red terrestre no cruza agua sin un tramo de ferri declarado.
5. Ningún edificio se superpone a otro ni invade la calzada.
6. Todo edificio interactivo tiene acceso y punto exterior de salida.
7. Los paquetes son deterministas: misma entrada, mismo hash.
8. Las migraciones históricas no se reescriben; este paquete no necesita
   migración para funcionar en lectura.
9. Los datos geográficos no contienen secretos ni credenciales.

## Límites actuales

- La escena Phaser jugable sigue usando el barrio piloto `TEST_ONLY`. El puente
  de streaming está implementado y probado, pero no sustituye aún el montaje de
  `GameView`.
- El movimiento autoritativo existente no conoce municipios: usa zonas. La API
  geográfica planifica rutas y sirve escenas, pero no mueve personajes.
- No se ha certificado FPS en hardware físico; las mediciones son de Node y
  Chromium del entorno de desarrollo.
