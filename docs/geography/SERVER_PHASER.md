# Servidor y Phaser

## Autoridad

El servidor es la autoridad. En esta entrega controla y sirve:

- qué territorios y municipios existen;
- qué escena canónica tiene cada municipio;
- qué sectores existen y su hash;
- qué rutas nacionales son válidas;
- qué edificios son interactivos y qué interiores existen;
- los accesos y salidas válidos (funciones del paquete, listas para el servicio
  de movimiento).

El cliente **no** decide rutas, accesos, permisos ni estado de publicación. La
API rechaza cuerpos con claves extra, modos desconocidos y municipios
inexistentes.

## Endpoints públicos

| Método | Ruta | Respuesta |
| --- | --- | --- |
| GET | `/public/geography/summary` | Versiones, hashes y totales. |
| GET | `/public/geography/provinces` | 16 provincias con polígono y ancla. |
| GET | `/public/geography/provinces/:code` | Provincia y sus municipios. |
| GET | `/public/geography/municipalities/:code` | Manifiesto, portales y servicios. |
| GET | `/public/geography/municipalities/:code/scene` | Escena + interiores. |
| GET | `/public/geography/municipalities/:code/sectors/:column/:row` | Sector. |
| POST | `/public/geography/route` | Plan de ruta. |

Todos son de solo lectura. Ninguno mueve al personaje ni escribe en la base de
datos. No hay migración nueva.

## Integración con Phaser

El puente está en `apps/web/src/game/geography/`:

- `httpSectorLoader.ts` carga sectores con cancelación y verificación;
- `phaserGeography.ts` añade/retira sectores en un renderer estrecho.

Pruebas con renderer falso demuestran:

- se añaden los sectores del anillo;
- no se duplican;
- al desplazarse se retiran los lejanos;
- el canvas y la posición se conservan;
- `dispose` retira todo.

## Estado de integración

La escena jugable actual (`GameView` + `NeighborhoodScene`) sigue montando el
barrio piloto `TEST_ONLY`. El puente geográfico **no está montado todavía** en
ese canvas. Por tanto:

- la carga y descarga de sectores está implementada y probada como módulo;
- la cámara, el reloj mundial y el movimiento existentes no se han tocado;
- sustituir el barrio piloto por una escena municipal requiere una tarea de
  integración separada, con pruebas de dos jugadores y persistencia por zona.

No se declara terminada la integración jugable completa. Se declara terminada
la superficie servidor–paquete–adaptador.

## Movimiento autoritativo

El movimiento actual usa zonas (`worldId`) y posiciones persistidas. La
geografía aporta:

- el grafo y las rutas verificables;
- la validación de accesos;
- los puntos de aparición y salida;
- los sectores.

Para mover un personaje entre municipios faltan:

1. asociar la zona/municipio al personaje en el almacén autoritativo;
2. validar el cruce de portal en el servidor;
3. persistir la transición y la posición;
4. prueba concurrente de dos jugadores.

Eso no se ha simulado ni se ha ocultado con mocks.

## Reloj mundial

El reloj mundial es continuo y no depende de la carga de escenas. El streaming
solo añade o retira geometría; no pausa el reloj ni reinicia el movimiento.

## Seguridad

- Sin credenciales en paquetes ni en respuestas.
- Sin datos personales.
- Sin escritura en base de datos.
- Sin geometría aceptada del cliente.
- `Cache-Control` público solo para artefactos inmutables con hash.
- Los errores no filtran rutas internas ni configuración.
