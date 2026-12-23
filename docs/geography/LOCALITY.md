<!-- coderabbit-ai-generated:v1 -->

# Crear y empaquetar una localidad

Desde la raíz con Node 22 o superior, en un directorio de trabajo sin datos de producción:

```sh
node tools/world-content/scripts/locality.mjs template /tmp/lugar.json
node tools/world-content/scripts/locality.mjs check /tmp/lugar.json
node tools/world-content/scripts/locality.mjs pack /tmp/lugar.json /tmp/lugar-v1
node --test tools/world-content/tests/geo-locality.test.mjs
```

La plantilla usa la rejilla y una huella de las pruebas, marcadas como sintéticas. Las coordenadas de referencia no son evidencia sobre una ciudad. Para un nuevo módulo, sustituir por completo las features, el origen, las fuentes y los identificadores. Usar territoryId municipal del catálogo, bundleId estable y contentVersion semántica. El límite por entrada es 32 MiB. Separar módulos más grandes por zonas y comprobar la continuidad entre ellos antes de habilitarlos.

Las geometrías de entrada son GeoJSON en EPSG:4326 (longitud, latitud). El marco local del paquete convierte a metros; no usar esos números directamente como coordenadas de pantalla. Declarar sourceNodeIds compartidos para cruces reales, tags de circulación, procedencia por feature y transformaciones por fuente. La vía solo sirve para rutas si el grafo la admite. Los interiores y recursos visuales requieren planos y licencias independientes y no se infieren de la huella.

Los paquetes que no son íntegramente sintéticos pasan la validación de producción. Rechazar elementos en cuarentena, ausencia de red peatonal, componentes aislados y portales rotos. Revisar advertencias, atribución, restricciones y validación de campo antes de distribuir. El comando no realiza esa aprobación.

La salida no sobrescribe archivos. bundle.json es para el servidor, no se descarga completo en el cliente. manifest.json se escribe al final y enumera archivos, hash canónico, vecinos y nivel de detalle. Rechazar directorios sin manifiesto. Conservar la versión anterior al actualizar y cargar solo las teselas necesarias por sceneId mediante createSceneStore. Ninguna operación modifica el registro nacional ni autoriza movimiento entre localidades. release permanece en false.
