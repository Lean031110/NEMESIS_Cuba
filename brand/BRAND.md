# Identidad visual oficial — NÉMESIS CUBA

**Vigente desde:** 2026-12-25 · **Decisión:** NC-107.  
**Lema:** «El mundo que recuerda».

## Recursos oficiales únicos

| Uso | Archivo |
|---|---|
| Emblema principal de marca | [logos/nemesis-cuba-logo.png](logos/nemesis-cuba-logo.png) |
| Icono de aplicación y favicon | [apps/web/public/icon.svg](../apps/web/public/icon.svg) |
| Imagen para compartir / Open Graph | [apps/web/public/og-image.svg](../apps/web/public/og-image.svg) |

El emblema PNG es la fuente gráfica única: una palma cubana bajo un sol caribeño, rodeada por mar, vegetación y arquitectura colonial. Las versiones SVG de la aplicación y de la imagen social son envoltorios de presentación que reutilizan el mismo archivo PNG; no son logotipos alternativos.

## Concepto

- **Palma:** identidad cubana, naturaleza y vida cotidiana.
- **Sol:** continuidad del tiempo y el ciclo del mundo.
- **Mar:** territorio y conexión entre comunidades.
- **Arquitectura caribeña:** barrios, viviendas y espacios compartidos.
- **Pixel art:** coherencia con el lenguaje gráfico del videojuego.

La marca comunica un mundo donde cada persona construye una vida y deja una historia. No representa una institución estatal, un banco real ni una entidad oficial.

## Paleta de marca

| Color | Hex | Uso |
|---|---|---|
| Caribe profundo | `#0D2F38` | Fondo y contraste |
| Azul petróleo | `#103C43` | Profundidad y mar |
| Turquesa | `#0E7E9A` | Agua y acentos |
| Oro solar | `#F2A31A` | Sol y luz |
| Crema | `#F2E9D6` | Arquitectura y contraste |
| Verde palma | `#63A405` | Follaje |
| Coral | `#D66E52` | Acentos cálidos |

La paleta de marca no sustituye los tokens de interfaz de `packages/design-system/tokens.css`. Los controles React siguen obedeciendo el sistema de diseño compartido.

## Reglas obligatorias

1. `brand/logos/nemesis-cuba-logo.png` es el único emblema oficial.
2. `apps/web/public/icon.svg` y `apps/web/public/og-image.svg` reutilizan el mismo PNG; no pueden introducir otro símbolo.
3. Conservar proporciones, transparencia, colores y nitidez pixel-art. Al escalar, usar nearest-neighbor y evitar blur.
4. No añadir monogramas NC, coronas, escudos, mascotas, textos internos ni símbolos secundarios.
5. No crear logotipos por provincia, municipio, módulo, evento o agente.
6. No redibujar el símbolo con otra geometría ni generar variantes independientes sin una nueva decisión expresa del propietario.
7. La marca es distinta de los sprites y prefabs de gameplay: no usarla como textura repetida de edificios.
8. No copiar marcas, sprites, mapas, interfaz o elementos reconocibles de TheoTown ni de otros juegos.

## Retirada de marcas anteriores

Quedan **retirados y vetados para uso activo** el logotipo anterior generado por código, el PNG `nemesis-cuba-logo-800.png`, el icono geométrico con la letra N y cualquier variante paralela anterior. Se eliminan del árbol de producción vigente. Las referencias dentro de snapshots o ramas archivadas se conservan únicamente como evidencia histórica y no son recursos autorizados.

Cualquier sustitución futura requiere decisión explícita del propietario, actualización coordinada de todos los puntos de uso y revisión en tamaños reales de aplicación, favicon y README.
