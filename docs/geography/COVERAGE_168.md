# Cobertura de los 168 municipios

## Resultado

- Territorios de primer nivel: **16 / 16**.
- Municipios registrados: **168 / 168**.
- Municipios con localidad representativa: **168 / 168**.
- Municipios con escena generada y validada: **168 / 168**.
- Paquetes provinciales de escena: **16 / 16**.
- Edificios: **4 257**.
- Calles: **11 307**.
- Edificios con interior: **3 451**.

Manifiesto: `f64cfa7c944e1df4adbb62b7390b92c2c41ac1799de260122fe488213e679334`.

## Por provincia

| Código | Territorio | Municipios | Edificios | Calles | Interiores |
| --- | --- | ---: | ---: | ---: | ---: |
| 21 | Pinar del Río | 11 | 274 | 735 | 225 |
| 22 | Artemisa | 11 | 285 | 773 | 232 |
| 23 | La Habana | 15 | 382 | 1 003 | 312 |
| 24 | Mayabeque | 11 | 279 | 749 | 225 |
| 25 | Matanzas | 13 | 333 | 882 | 274 |
| 26 | Villa Clara | 13 | 332 | 854 | 267 |
| 27 | Cienfuegos | 8 | 208 | 546 | 168 |
| 28 | Sancti Spíritus | 8 | 200 | 529 | 163 |
| 29 | Ciego de Ávila | 10 | 258 | 666 | 210 |
| 30 | Camagüey | 13 | 336 | 894 | 274 |
| 31 | Las Tunas | 8 | 210 | 548 | 168 |
| 32 | Holguín | 14 | 360 | 953 | 290 |
| 33 | Granma | 13 | 285 | 806 | 231 |
| 34 | Santiago de Cuba | 9 | 237 | 637 | 189 |
| 35 | Guantánamo | 10 | 252 | 662 | 201 |
| 4001 | Isla de la Juventud | 1 | 26 | 70 | 22 |

## Cómo se comprueba

1. `coverageReport()` genera los 168 paquetes, los valida y suma totales.
2. `verifyNationalManifest()` comprueba 16 provincias, 168 entradas, hashes y
   escenas.
3. `auditNationalGeography()` comprueba grafo nacional, rutas de referencia,
   aislamiento marítimo y rutas vacías.
4. `npm run geography:check` compara los artefactos con el código.

Evidencia de la última ejecución local:

```
coverage true 168/168
audit true 0 problemas
```

## Qué significa “representación”

Cada municipio tiene:

- registro administrativo;
- ancla nacional;
- tipo de asentamiento;
- perfil ambiental;
- localidad con nombre;
- paquete con calles, manzanas, edificios, servicios, interiores y portales;
- escena exportable;
- nodo en la red nacional;
- semilla, versión y hash.

No significa que la trama reproduzca calles reales. Es una representación de
juego `GAME_GENERATED`.

## Municipios y variación

Los 168 paquetes no son copias:

- hay ocho tipos de asentamiento;
- los tamaños van de pueblos pequeños a la metrópolis de La Habana;
- los perfiles combinan costa, interior, montaña, industria y ruralidad;
- las semillas cambian nombres, cantidades y distribución;
- los hashes son únicos.

## Regenerar

```bash
npm run geography:generate
npm run test:geography
```

Si se añade o corrige un municipio en la referencia ONEI, este proceso lo
incorpora sin editar el motor.
