# Muestras maestras — NÉMESIS CUBA

> **Estado: REVIEW_REQUIRED.** Nada está aprobado (orden §15: «no extiendas
> automáticamente una dirección artística deficiente a todos los recursos»).
> Punto de entrada: `hojas-contacto/hoja-maestra-muestras.png`.

Estas muestras establecen el estándar visual propuesto para la reconstrucción
de toda la biblioteca. Se generan con los editables de `tools/art/`
(reproducibles con Pillow). Comparar con la biblioteca anterior NO aprobada.

## Contenido

| Carpeta | Muestra | Qué revisar |
|---|---|---|
| `identidad/` | 3 conceptos (ventanita, tocororo, malecón) + favicon dedicado + lockups | ¿Cuál representa vida/barrio/Cuba sin leer el nombre? Comparar con legado `brand/logos/nemesis-cuba-logo-800.png` |
| `personajes/` | Jugador por capas (guayabera), vendedor, estudiante; GIF idle/andar (normal y lento); atlas con animaciones separadas | Siluetas distintas, capas alineadas, zancada sin zapatos flotantes |
| `vehiculos/` | Almendrón y Lada top-down 3/4 + variantes + SVG + metadatos | ¿Se identifican por silueta? Colisión/pivote documentados |
| `arquitectura/` | Kit modular (45 piezas) + 3 edificios de épocas | Arcos, columnas, rejas, balcones, tejas, muros envejecidos |
| `escenas/` | Calle cubana completa + interior de vivienda | Integración real de recursos, escala, vida |
| `ui/` | Teléfono 360×800 + app Trabajo | Textos legibles sin solapes (doc 47 §2.3), botones táctiles 44-48 px |
| `clima/` | Pruebas de mezcla: ciclo, noche+lluvia+relámpago, niebla | La escena se ve debajo; relámpago con forma; lluvia de trazos finos |

## Reglas de la casa

- PNG con alfa 0 real fuera de la silueta (verificar sobre fondos de comprobación).
- Escalado entero nearest-neighbor; prohibido blur/interpolación/antialiasing.
- Los overlays climáticos tienen alfa real y BlendMode NORMAL (`assets/clima/clima-guide.json`).
- La tipografía pixelada solo para el logotipo y decoración; la UI usa sans-serif
  del sistema (base 16 px, mínimo 12 px, sin mayúsculas continuas) — doc 47 §2.3.
- Política de aceptación: 8 criterios 0-5, mínimo 4 en cada uno, sin defecto técnico
  crítico, composición superada, fuente editable y procedencia clara (orden §19).
