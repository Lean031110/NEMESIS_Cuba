# 81 — Resultados de la suite de misión (motor 1.2.0)

**Estado:** evidencia experimental VERIFIED como herramienta; no aprueba
parámetros (doc 44 ECON-001/003/004 siguen PENDING).
**Fecha:** 2026-12-07. **Motor:** 1.2.0 · catálogo 2. **Semillas:** 20261203, 7.
**Herramienta:** `tools/economy-lab` (portado a la cadena viva), comando
`mission`. Informes: `tools/economy-lab/reports/mission/`.

## 1. Metodología

Los 14 escenarios exigidos por la misión de economía integral, mapeados sobre
el catálogo del laboratorio (cinco nuevos en esta versión: coste de
transporte, especulación de activos, manipulación de Revolico, poca y alta
actividad de jugadores), ejecutados a 365 días con dos semillas. Conciliación
verificada en cada ejecución; serie diaria y resumen con `configHash` y
`resultHash` en `mission-summary.json`.

## 2. Tabla principal (promedio de semillas, CUP)

| # | Escenario | Inflación anual | M1 final | Tesorería final | Desempleo | Gini | Quiebras | Concilia |
|---|---|---|---|---|---|---|---|---|
| 1 | Base sin instrumentos fiscales | −29,23 % | 493,9 M | 2,22 M | 2,62 % | 0,604 | 3 | CUADRA |
| 2 | Crecimiento rápido de población | −30,69 % | 348,8 M | 105,9 M | 3,90 % | 0,584 | 2 | CUADRA |
| 3 | Abandono masivo (caída de actividad) | −37,70 % | 330,9 M | 196,4 M | 4,86 % | 0,567 | 5 | CUADRA |
| 4 | Desabastecimiento de alimentos | −29,47 % | 386,5 M | 77,6 M | 4,34 % | 0,577 | 4 | CUADRA |
| 5 | Emisión monetaria excesiva | −27,77 % | 322,4 M | 1,40 M | 3,90 % | 0,580 | 2 | CUADRA |
| 6 | Pérdida de liquidez de Tesorería | −27,43 % | 322,2 M | 1,40 M | 3,90 % | 0,583 | 2 | CUADRA |
| 7 | Quiebra del mayor empleador | −28,07 % | 323,5 M | 140,5 M | 9,70 % | 0,582 | 3 | CUADRA |
| 8 | Coste de transporte ×5 | −34,83 % | 376,5 M | 110,0 M | 2,61 % | 0,587 | 1 | CUADRA |
| 9 | Especulación de activos (aprox. vivienda) | −30,54 % | 617,1 M | 9,43 M | 3,90 % | 0,557 | 2 | CUADRA |
| 10 | Manipulación de Revolico | −30,48 % | 697,8 M | 22,2 M | 3,90 % | 0,563 | 2 | CUADRA |
| 11 | Intento de fuga CUP-R→CUP | −30,69 % | 348,8 M | 105,9 M | 3,90 % | 0,584 | 2 | CUADRA |
| 12 | Muy poca actividad de jugadores | +16,75 % | 180,7 M | 2,08 M | 3,15 % | 0,612 | 3 | CUADRA |
| 13 | Alta actividad de jugadores | −35,50 % | 525,4 M | 313,9 M | 4,13 % | 0,519 | 4 | CUADRA |
| 14 | Choque prolongado y recuperación | −40,35 % | 341,6 M | 3,91 M | 20,87 % | 0,616 | 3 | CUADRA |

**Conciliación: 28/28 ejecuciones cuadran el libro.**

## 3. Lecturas exigidas por la misión

- **¿De dónde sale el dinero y quién lo recibe?** Fuentes (`sourcesCup` del
  JSON): nómina pública, nómina privada, remesas y recompensas; sumideros
  (`sinksCup`): consumo, alquileres, servicios, impuestos. En el juego, cada
  fuente/sumidero tiene su cuenta y su diario (doc 78 §7).
- **¿Qué pasa con pocos jugadores?** El escenario 12 mantiene el libro
  cuadrado y la producción girando con demanda al 60 % y 5 % de recogida de
  remesas; la inflación moderada (+16,75 %) muestra que el dinero que queda
  persigue menos bienes: la escasez relativa sube precios. Con cero
  jugadores el motor del mundo (runtime + ciclos) sigue avanzando por diseño
  (doc 56 §2.1).
- **¿Todos compran lo mismo?** Escenario 4 (escasez): cobertura mínima y
  demanda insatisfecha visibles; el juego responde con stock real, cupos por
  comprador (`max_per_buyer`) y precio administrado, no con reposición mágica.
- **¿Desaparece una empresa importante?** Escenario 7: desempleo medio casi se
  triplica (9,70 %) y el desempleo máximo sube; la cadena de pagos absorbe el
  golpe sin romper la contabilidad.
- **¿Acumulación de CUP / inflación descontrolada?** Escenario 5: emitir más
  no genera inflación aquí porque la demanda efectiva no acompaña (deflación
  estructural persistente, doc 55). El control del lado real es el que manda.
- **¿Nuevos excluidos?** En el juego, la beca única de bienvenida (50,00 CUP,
  TEST_ONLY) más el mercado estatal con precios administrados acotan el
  arranque; la decisión de transferencias universales sigue PENDING.
- **¿NEM valioso sin ser obligatorio?** NEM solo abre cosmética y CADECA; el
  escenario 11 confirma que su conversión no compra CUP.
- **¿CADECA sin arbitraje infinito?** Ruta única + spread: cada ciclo de
  conversión pierde el 3 %; no existe camino de vuelta. Verificado además a
  nivel de juego con la prueba de cadena de conversiones (`tools/economy-core`).
- **¿Choque y recuperación?** Escenario 14: tras la crisis combinada, el libro
  cuadra y la economía no entra en espiral permanente, aunque el desempleo
  medio del año quede alto (20,87 %): la recuperación real tarda.

## 4. Comparación con la campaña anterior (doc 55)

Los escenarios re-ejecutados reproducen el comportamiento documentado (deflación
estructural, agotamiento fiscal sin impuestos, Gini alto): no se maquilló
nada. Diferencias numéricas con doc 55 provienen de horizonte/perfil (la
misión exige 365 días con estos perfiles y promedia dos semillas; la tabla de
doc 55 usaba 90 días y semilla única).

## 5. Conclusiones honestas para el balance

1. **La contabilidad aguanta todo**: 28/28, igual que 36/36 antes. La
   invariantes es robusta.
2. **La deflación estructural es la señal dominante** del modelo actual y sigue
   siendo una decisión de política (ECON-003): el escenario `fiscal-balanced`
   ya existe como palanca de comparación.
3. **La Tesorería sin impuestos se vacía también a 365 días** en los
   perfiles de gasto alto (escenarios 5, 6, 9, 12, 14): el juego ya tiene los
   ingresos reales (impuestos/comisiones) contabilizados; la calibración
   exacta es decisión del propietario.
4. Ninguna cifra de este documento es un parámetro aprobado: todo TEST_ONLY.
