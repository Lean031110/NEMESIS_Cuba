# Producción de activos digitales de marca — NÉMESIS CUBA

**Tipo:** guía técnica complementaria; no es una segunda definición de identidad.  
**Fuente normativa de marca:** [`brand/BRAND.md`](../../brand/BRAND.md).  
**Corte:** 2026-12-28.  
**Alcance:** preparar, exportar, integrar y validar los usos digitales del emblema aprobado.

## 1. Objetivo y precedencia

Esta guía convierte la identidad ya aprobada en criterios de entrega para favicon, icono de aplicación, README, pantalla de carga y piezas digitales. No redefine el nombre, lema, colores, tipografía, proporciones ni el concepto del símbolo. Para cualquiera de esos valores prevalece `brand/BRAND.md`; este documento solo añade controles de integración y aceptación.

El emblema elegido es una palma centrada con el sol detrás, sin letras ni monograma NC. Las variantes históricas, incluido el PNG antiguo que permanece en `main`, no deben reutilizarse como emblema vigente.

## 2. Cadena de producción

1. Partir de un único original maestro aprobado por el propietario. Las exportaciones deben derivarse de ese origen, no redibujarse de manera independiente para cada superficie.
2. Mantener transparencia donde el soporte lo requiera y un contorno legible sobre los fondos aprobados en `brand/BRAND.md`.
3. Evitar artefactos de reescalado: pixel art con nearest-neighbor y escalado entero cuando corresponda. No aplicar rotación, deformación, sombras ni efectos que la guía de marca no autorice.
4. Exportar únicamente variantes que tengan un destino definido y una prueba de uso: favicon, icono de aplicación, README, vista de compartir o pantalla de carga. No inventar un segundo emblema monocromo/de temporada sin aprobación.
5. Conservar el original y las exportaciones con nombres/rutas estables y documentar su origen, formato, dimensiones, transparencia, hash y destino.

## 3. Integración por superficie

| Superficie | Requisito de integración | Validación |
|---|---|---|
| README y documentación | Usar el emblema oficial; texto alternativo identifica el símbolo, no el PNG histórico | Enlaces y render Markdown |
| Favicon | Derivar del mismo original; legible a tamaño pequeño | Inspección en pestaña/navegador |
| Icono de aplicación | Reutilizar el emblema sin añadir letras ajenas | Vista previa y contraste |
| Imagen Open Graph | Mantener jerarquía de marca y metadatos legibles | Vista previa al compartir |
| Pantalla de carga | No retrasar el arranque; respetar el tiempo de carga y accesibilidad | Prueba visual y de carga |
| UI/HUD | No incrustar el logo en botones o etiquetas como decoración repetitiva | Revisión de consistencia |

Los nombres y rutas existentes de `apps/web/public/icon.svg` y `apps/web/public/og-image.svg` son envoltorios de presentación, no autorizan a tratarlos como emblemas alternativos.

## 4. Derechos y distribución

La existencia de un archivo, su generación automática o que sea gratuito no prueban autorización de redistribución. Cada activo que vaya a publicarse debe registrar titular/procedencia, licencia, uso permitido, atribución si procede y aprobación de distribución. Los gates `owner-review-required` y `distributionReady=false` no se pueden saltar mediante renombrado, exportación o empaquetado.

No se copia material gráfico de TheoTown, Stardew Valley, Sunflower Land ni de otras obras. Los nombres de esos productos, cuando aparezcan en documentos de arte, son referencias comparativas, no autorización para extraer recursos.

## 5. Estado de archivos y trabajo pendiente

Al corte 2026-12-28, `brand/BRAND.md` registra el PNG histórico actualmente disponible en `main` y señala que el archivo definitivo de la palma con sol está pendiente en la PR #144. Esta reconciliación incorpora criterios documentales solamente; no integra binarios ni cambia las ramas fuente. No declarar el nuevo emblema desplegado hasta que el archivo aprobado se fusione, se actualicen todas las superficies y se supere la validación de contraste/tamaño.

## 6. Criterios de aceptación

- Un único original maestro aprobado y exportaciones rastreables.
- El emblema conserva palma centrada con sol detrás, sin letras ni monograma.
- Las variantes mantienen transparencia, proporciones, nitidez y contraste de acuerdo con `brand/BRAND.md`.
- No hay rutas rotas ni referencias activas al PNG histórico como marca oficial.
- Todos los destinos digitales definidos se prueban visualmente y se documentan.
- Los derechos y el estado de distribución están registrados y aprobados antes de publicar.

## 7. Fuentes relacionadas

- [Identidad visual — BRand](../../brand/BRAND.md): fuente única para emblema, paleta, tipografía, significado y reglas de uso.
- [VIS-001](../architecture/WORLD_ASSET_AND_HOUSING_VISUAL_RULES.md): prefabs y activos compartidos del mundo.
- [VIS-002](ISOMETRIC_PIXEL_ART_DIRECTION.md): proyección de pixel art del mundo, independiente de la marca.
- [CURRENT_STATUS](../status/CURRENT_STATUS.md): estado real de integración y distribución.
