# QA visual

## 1. Cola de revisión

```
PENDING_REVIEW → APPROVED → INTEGRATED
       │             ▲
       │             └── corrección aplicada
       ├→ NEEDS_REVISION
       └→ REJECTED
```

En el manifiesto los valores son minúsculas (`pending_review`, `approved`,
`needs_revision`, `rejected`, `integrated`). **Ningún script aprueba.** El
importador prepara propuestas; una persona mueve el estado.

Criterio de `approved`: arte final, licencia verificada, proyección correcta,
ancla confirmada, sin errores de análisis y sin duplicado sin resolver.

## 2. Qué se revisa en una entrega

1. **Proyección**: 3/4 oblicua, no isométrica, no vista frontal.
2. **Escala**: coherencia con 16 px de tile y personaje 16×32.
3. **Resolución**: píxeles nítidos, sin antialias ni alfa intermedio.
4. **Paleta**: dentro de la provisional o desviación justificada por escrito.
5. **Sombras**: dirección y longitud coherentes con `shadow.azimuthDeg` de la
   tabla día/noche.
6. **Anclas**: pies en el centro inferior; sin salto entre variantes.
7. **Transparencia**: fondo limpio; sin halo ni franja opaca.
8. **Nombres y dimensiones**: id estable, medidas declaradas = medidas reales.
9. **Variantes**: misma escala, mismo ancla, misma familia de color.

## 3. Herramientas

| Salida | Ruta | Uso |
| --- | --- | --- |
| Informe de lote | `assets/reports/ingest-report.json` | Hallazgos por archivo |
| Hoja de contacto | `assets/reports/contact-sheet.png` | Revisión visual rápida |
| Propuestas de arte | `assets/reports/staged-art-entries.json` | Fusionar tras aprobar |
| Propuestas de licencia | `assets/reports/proposed-registry-entries.json` | Verificar autoría |
| Galería procedural | `artifacts/assets/showcase/` | Composición de prueba |

La composición nocturna de `showcase/` usa la muestra `night` real de
`apps/web/src/game/assets/data/day-night.json` y compone el color con el mismo
modelo que la capa de Phaser (rectángulo con alfa). Los edificios se apoyan en el
borde de la acera, nunca dentro del asfalto.

Las miniaturas de revisión usan `decimateNearest`: reducen por décimas sin
interpolar, para que el revisor vea píxeles reales y no un suavizado que oculte
defectos.

## 4. Composición de prueba

`npm run assets:generate` produce una escena con terreno, vegetación, edificios
de varias clases, calle con autotiles y una vista nocturna. El objetivo es
detectar recursos que «parecen de otro juego»: escala distinta, sombra
incoherente, paleta ajena.

Regla: una composición que se ve bien no aprueba nada por sí sola; una que se ve
mal bloquea la aprobación hasta explicarla.

## 5. Accesibilidad y rendimiento

- El arte no introduce texto en imagen: las etiquetas siguen siendo HTML/Phaser
  con contraste medido por axe.
- No se generan partículas ni luces que bajen de 30 fps en móvil.
- La capa de tinte es un objeto; las farolas son N objetos pequeños. Si una
  escena supera el presupuesto, se agrupan por zona.

## 6. Registro de decisiones

Toda excepción («este sprite toca el borde a propósito») se anota en el informe
del lote con su motivo. Sin motivo escrito, el aviso sigue abierto.
