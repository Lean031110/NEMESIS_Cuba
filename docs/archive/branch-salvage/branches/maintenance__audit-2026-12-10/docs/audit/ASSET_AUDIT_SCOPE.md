# Alcance de la auditoría de assets visuales (Fase V) — 2026-12-10

**Estado:** SPECIFIED. No iniciada.
**Rama protegida:** `art/visual-foundation-pack-2026-12-04` (PR #2, Draft).
**Regla:** esta rama **no se fusiona** en `main` durante la operación principal. Su auditoría es una fase independiente; su finalización tampoco autoriza la fusión.

## 1. Inventario conocido

| Métrica | Valor |
|---|---|
| Archivos exclusivos frente a `main` | 890 |
| Archivos de media (PNG, SVG, etc.) | 794 |
| Recursos declarados en `assets/catalog/ASSET_CATALOG.json` | 844 |
| Estados del catálogo | `PROPOSAL`, `CONCEPT`, `IN_PROGRESS`, `IMPLEMENTATION_READY`, `REVIEW_REQUIRED`, `APPROVED` |
| Procedencia general declarada | pipeline artístico original del proyecto |
| Licencia general declarada | titular del proyecto (`NOTICE.md`, `THIRD_PARTY_NOTICES.md`) |

El catálogo incluye, entre otros: emblema de marca en varios tamaños, sprites de personajes, tilesets, fachadas, interiores, vegetación, vehículos, mobiliario urbano, iconos, fondos y efectos.

## 2. Herramientas disponibles en el entorno de auditoría

Comprobado el 2026-12-10:

- ImageMagick: **no instalado**.
- Pillow: **no instalado**.
- GIMP, Krita, Aseprite, LibreSprite: **no instalados**.
- Navegador Chromium/Playwright: instalado (para renderizado y capturas).
- Docker: disponible.

Para la Fase V se podrá instalar Pillow (MIT) y, si hace falta, ImageMagick (licencia compatible) o GIMP (GPL) **solo si el titular lo autoriza**. No se instala software de pago ni se depende de servicios externos de pago.

## 3. Método obligatorio

1. **Inventario completo:** ruta, formato, dimensiones, tamaño, canales alfa, frames, uso declarado en el catálogo y referencias en el código.
2. **Inspección visual individual:** abrir cada recurso a resolución real; no sustituirla por una hoja de contacto. Las hojas de contacto son solo una ayuda de comparación.
3. **Validación técnica:** formato, dimensiones, transparencia, perfiles de color, escalado, frames repetidos/ausentes, alineación de spritesheets, costuras entre tiles y errores de carga.
4. **Renderizado real:** comprobar cómo se ve en el juego o en el motor, no solo en un editor.
5. **Clasificación por recurso:** `APROBADA`, `CORREGIBLE`, `RECREAR`, `RECHAZADA`, `PENDIENTE`.
6. **Registro de licencias:** asset, autor, URL original, licencia, uso comercial, modificaciones y archivo de licencia.
7. **Conservación de originales:** toda versión corregida se guarda aparte; no se sustituye silenciosamente un recurso en uso.

## 4. Criterios visuales

- Calidad del pixel art, resolución, proporciones y escala coherente.
- Paleta, iluminación, sombras, contornos y transparencias.
- Píxeles aislados, artefactos, frames repetidos o ausentes.
- Coherencia entre direcciones y poses; alineación de spritesheets.
- Costuras entre tiles y compatibilidad con el estilo general.
- Legibilidad a la escala real de juego (móvil y escritorio).
- Identidad cubana creíble y variada, sin estereotipos turísticos ni copia de sprites protegidos.

## 5. Licencias

- Prioridad: CC0 o dominio público comprobado.
- No se incorpora un recurso gratuito sin verificar su licencia concreta.
- No se mezcla la licencia del repositorio con licencias de terceros.
- Se conservan avisos y atribuciones.
- Si no se puede demostrar el derecho de uso, el recurso no se incorpora.

## 6. Entregables de la Fase V

- `docs/audit/ASSET_INVENTORY.md` con las 844 entradas y su estado.
- `docs/audit/ASSET_LICENSE_REGISTER.md` con procedencia y licencia.
- Hojas de contacto por categoría y capturas de renderizado.
- Informe de recursos `CORREGIBLE`/`RECREAR`/`RECHAZADA` con prioridad e impacto.
- Propuesta de biblioteca gráfica original cubana (referencias, paletas, proporciones, composición), sin copiar obras protegidas.

## 7. Bloqueos y decisiones

- Requiere decisión del titular sobre el uso de herramientas de edición y sobre el destino de los assets no aprobados.
- Requiere confirmar la licencia de cualquier recurso de terceros que se quiera incorporar.
- No se fusiona la rama de assets en `main` como resultado de esta fase.
