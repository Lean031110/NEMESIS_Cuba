# 54 — Laboratorio de simulación económica, balance y estrés

**Estado:** VERIFIED como herramienta experimental (66 pruebas PASS, typecheck limpio, campaña regenerada). No es una economía aprobada ni un modelo predictivo. Rama `feature/economy-simulation-lab`, sin fusionar.
**Versión del motor:** 1.1.0 (auditoría de corrección; ver §12).
**Fecha:** 2026-12-03.
**Ámbito:** herramienta local de investigación; no es backend, no se despliega.
**Autorización:** NC-074. **Resultados:** documento 55.
**Registro de parámetros:** documento 44. Ningún valor de este documento está aprobado.

## 1. Propósito

El laboratorio existe para responder preguntas antes de que las sufra el jugador:

- ¿La economía produce, consume, ahorra y recauda sin romper la contabilidad?
- ¿Qué choque quiebra primero: la Tesorería, la banca, las empresas o los hogares?
- ¿La inflación se estabiliza o entra en espiral?
- ¿Los circuitos NEM y CUP-R pueden contaminar el CUP o dar ventaja?
- ¿Las remesas, el crédito o las recompensas se pueden duplicar?
- ¿El sistema aguanta 1, 3 y 5 años?

No decide si un parámetro es correcto. Detecta rangos peligrosos y deja evidencia reproducible para que el propietario y el registro 44 decidan.

## 2. Conflicto de fase y resolución

`AGENTS.md` mantiene el gate **RESEARCH AND DESIGN ONLY** para el juego. La orden del propietario de construir este laboratorio es una autorización explícita y acotada, registrada como **NC-074**:

- se permite crear `tools/economy-lab/` y sus documentos 54/55;
- no se modifica `main`, `packages/`, `apps/`, `services/` ni el CI compartido;
- no se despliega, no se fusiona el PR y no se activan funciones del juego;
- todos los valores son `TEST_ONLY` y el estado del registro 44 no cambia (NC-075).

Fuera de esta autorización, el gate sigue vigente.

## 3. Arquitectura

```text
CLI
 ├─ escenarios (catálogo, suite, sensibilidad, benchmark)
 ├─ motor diario (fases, shocks, conciliación, hallazgos)
 │   ├─ hogares ─ consumo, empleo, ahorro, NEM/CUP-R
 │   ├─ empresas ─ producción, precios, quiebras
 │   ├─ mercados ─ escasez, logística, importación
 │   ├─ energía ─ generación, demanda, cobertura
 │   ├─ banca ─ reservas, depósitos, préstamos
 │   ├─ Tesorería ─ impuestos, salarios, compras, transferencias
 │   └─ monetario ─ remesas, CADECA, separación de circuitos
 └─ informes (JSON, CSV, Markdown)
```

Sin dependencias de ejecución. TypeScript sobre Node 24 con *type stripping*; solo `typescript` y `@types/node` como dependencias de desarrollo.

### Convención temporal (explícita)

- El día `d` ocupa el intervalo semiabierto de minutos `[d·1440, (d+1)·1440)`.
- Un evento con minuto `M` se aplica al comenzar el día `⌊M/1440⌋`; ningún evento del día siguiente altera las fases de hoy.
- `shock_start` en el día S y `shock_end` en S+D ⇒ el choque está activo exactamente los días S…S+D−1 (D días completos).
- Las ventanas de remesa son semiabiertas: `[inicio, inicio + ventana)`.
- Las políticas mensuales se aplican al comenzar los días 30, 60, …
- El motor solo admite `tickMinutes = 1440`: las fórmulas diarias (nómina, precios, IPC, anualización) no están definidas para ticks sub-diarios y la configuración lo rechaza.

### Fases de un día simulado

1. Reloj y ciclos (`America/Havana`).
2. Remesas y ventanas de recogida.
3. Producción y compras de insumos.
4. Mercados: precios, ventas, inventario y demanda no cubierta.
5. Energía: generación, reparto y apagones.
6. Salarios privados y públicos, impuestos y transferencias.
7. Consumo de hogares, ahorro, NEM/CUP-R.
8. Banca: reservas, liquidez y préstamos.
9. Quiebras y reasignación de empleo.
10. Conciliación, métricas y hallazgos.

## 4. Modelo contable

- **Dinero entero** en unidades menores (centavos). Nunca `float` para saldos.
- **Doble partida** con saldos con signo: cada asiento tiene débito y crédito; una transacción no cuadrada se rechaza.
- **Moneda por cuenta**: el libro rechaza mezclar CUP, NEM y CUP-R en una misma transacción.
- **Cuentas de emisión** (`sys:cup:issued`, `sys:nem:issued`, `sys:cupr:issued`) pueden ser negativas; representan emisión neta.
- **Agentes individuales** en arrays tipados; **contabilidad agregada** por región × nivel (free/premium) conciliada cada día contra los agentes.
- **Préstamos fondeados** con reservas existentes: el crédito no crea CUP.
- **Ahorro** con cuatro asientos: efectivo −, ahorro +, reservas del banco +, pasivo de depósitos −.
- **Caja de Tesorería** derivada del libro, sin contador paralelo.
- **Atomicidad**: `post()` valida la transacción completa, calcula los saldos resultantes y comprueba la conservación por moneda **antes** de escribir. Un rechazo no altera saldos, secuencia ni historial.
- **Inmutabilidad**: asientos, líneas y metadatos se congelan; los consumidores no pueden reescribir el historial. El reverso es un asiento compensatorio idempotente.
- **Precisión**: `mulBp`, `applyRate`, `simpleInterest`, `allocate` y `midpoint` usan BigInt cuando el producto intermedio supera `Number.MAX_SAFE_INTEGER`, y validan el resultado antes de devolverlo.
- **Idempotencia**: la identidad de una operación incluye moneda, motivo, minuto, asientos y metadatos. Las remesas usan clave (hogar, ciclo) y la bodega (hogar, semana); repetir no duplica.
- **Liquidación premium exacta**: NEM destruido = suma de descuentos; CUP-R emitido = suma de créditos; el tope por ciclo se aplica y el gasto cosmético se reparte con resto mayor.
- **Cartera de préstamos**: la fuente de verdad es el objeto `Loan` del banco; los espejos de la empresa se sincronizan y se concilian cada día.

## 5. Circuitos

| Circuito | Fuente | Uso | Regla |
|---|---|---|---|
| CUP | salarios, ventas, remesas, Tesorería | consumo, impuestos, ahorro | libre dentro del juego |
| NEM | recompensas y compra premium | artículos cosméticos y ocio premium | no se convierte en CUP; solo NEM→CUP-R |
| CUP-R | conversión de NEM | ocio y cosméticos | nunca CUP-R→CUP; no da ventaja directa ni indirecta |

El laboratorio comprueba que las operaciones NEM/CUP-R no alteran el CUP de los hogares y que el intento de fuga CUP-R→CUP se bloquea sin romper la contabilidad.

## 6. Formación de precios

Precio objetivo = coste unitario × (1 + margen + colusión) × factor de escasez, con suavizado y **guardia anti-espiral** de 300 bp diarios. La cobertura objetivo es de 7 días; la escasez se mueve entre 0,6 y 4. El coste unitario reparte el coste sobre una base mínima de capacidad (20 %) para que una caída de producción no dispare el precio sin límite.

La inflación anualizada se calcula **después del arranque** (primer 30 días en horizontes ≥ 90 días). El arranque se reporta aparte porque es un ajuste de nivel inicial, no una tendencia.

## 7. Escenarios (36)

| Categoría | Escenarios |
|---|---|
| Población (6) | baseline, población pequeña/mediana/grande, crecimiento rápido, abandono masivo |
| Trabajo (3) | desempleo generalizado, quiebra del mayor empleador, quiebras múltiples |
| Suministro (3) | coste de materias primas, interrupción del transporte, desabastecimiento de alimentos |
| Energía (1) | apagones regionales |
| Mercado (5) | acaparamiento, monopolio regional, especulación, colusión, divergencia regional |
| Fiscal (3) | evasión, recompensas excesivas, pérdida de liquidez de Tesorería |
| Banca (2) | pánico bancario, crédito y morosidad |
| Monetario (4) | dependencia de remesas, emisión excesiva, menos fuentes, más sumideros |
| Premium (3) | multicuenta, repetición de recompensas, fuga CUP-R |
| Combinado (3) | crisis combinada, recuperación, fiscalidad equilibrada |
| Horizonte (3) | 1, 3 y 5 años |

Cada escenario define días, población, choques y expectativa. La suite permite `--scenarios all`, semillas múltiples y horizontes forzados. Cuando se acorta el horizonte, un choque programado más allá del final se desactiva (no se rechaza la ejecución) y el informe lo refleja: esos escenarios no ejercitan su choque en la suite de 90 días y se ejecutan aparte con su horizonte completo.

## 8. Métricas

- **Monetarias:** M1, emisión, precios por sector, IPC, inflación de arranque y anualizada, velocidad.
- **Hogares:** empleo, ingresos, consumo cubierto, ahorro, Gini, pobreza relativa.
- **Empresas:** producción, ventas, inventario, coste unitario, quiebras, mora.
- **Instituciones:** caja y brecha de Tesorería, reservas y liquidez bancaria, emisión del BCN.
- **Regionales:** divergencia de precios, empleo y cobertura.
- **Premium:** NEM/CUP-R gastado, intentos bloqueados, neutralidad sobre CUP.
- **Hallazgos:** `INFLATION_BREAKER`, `TREASURY_SHORTFALL`, `BANK_LIQUIDITY`, `FOOD_SCARCITY`, `HIGH_UNEMPLOYMENT`, `FIRM_BANKRUPTCY`, `WAGE_ARREARS`, `CUPR_LEAK_BLOCKED`, `INVARIANT_FAILURE`, entre otros.

## 9. Invariantes y pruebas

| Invariante | Prueba |
|---|---|
| Débitos = créditos tras **cada** asiento y por moneda | unit + property + integración + auditoría |
| Un asiento rechazado no altera saldos, secuencia ni historial | auditoría |
| Ninguna transacción mezcla monedas | unit + fuzz |
| No se permite sobregiro en carteras normales | unit |
| Aritmética de tipos cerca del límite entero no pierde precisión | auditoría |
| No se inventa inventario | unit + escenarios |
| La cobertura de alimentos no suma producción ya inventariada | integración |
| Una entrega de bodega por hogar y semana | unit + integración |
| Remesa sin duplicación, por ciclo y con RNG propio | unit + integración |
| NEM destruido = CUP-R emitido en CADECA, con tope | auditoría |
| La cartera del banco y los espejos de la empresa concilian | auditoría + escenario |
| Mora, impago y castigo existen y son observables | escenario `credit-default` |
| Intereses de ahorro desactivados | unit + configuración |
| CUP-R no se convierte en CUP | unit + escenario |
| NEM/CUP-R no alteran el CUP de hogares | integración |
| Conciliación de efectivo, ahorro y agregados | integración + fuzz |
| Misma configuración y semilla ⇒ misma serie | determinismo + regresión + `resultHash` |
| El crédito no crea CUP | escenario |
| Un choque de D días dura exactamente D días | auditoría |

Tipos de prueba: unitarias, de propiedad (500 casos), fuzz (6 configuraciones extremas), integración (45 días y escenarios), determinismo, regresión dorada y rendimiento. La suite completa son **66 pruebas**.

## 10. Rendimiento y cobertura

| Medida | Resultado |
|---|---|
| 1 000 agentes × 5 días | 0,33 s (66 µs/agente-día) |
| 10 000 agentes × 5 días | 0,43 s (8,6 µs/agente-día) |
| 100 000 agentes × 5 días | 2,94 s (5,9 µs/agente-día), 2 401 entradas de libro, conciliación correcta, +169 MB de heap |
| Cobertura de líneas | 93,33 % global |
| Cobertura de ramas | 74,20 % global |
| Cobertura de funciones | 89,62 % global |
| Motor (`simulation.ts`) | 91,02 % líneas / 70,06 % ramas |
| Libro (`ledger.ts`) | 90,75 % líneas / 84,91 % ramas |
| Banca (`bank.ts`) | 91,94 % líneas / 79,63 % ramas |
| Dinero (`money.ts`) | 94,39 % líneas / 82,19 % ramas |
| CADECA (`exchange.ts`) | 92,92 % líneas / 53,70 % ramas |

La cobertura es un indicador, no un sustituto de las invariantes. El objetivo de 95 % en módulos críticos **no se alcanzó en el motor ni en el libro**; la brecha está documentada como límite y no se maquilla con pruebas triviales.

## 11. Límites

- Sin checkpoint/restauración serializada. La repetición se apoya en semilla + configuración + orden determinista.
- Sin LLM, sin `Math.random`, sin tiempo real.
- La anualización en ventanas cortas de estrés es sensible; se reporta junto al arranque.
- El benchmark es de un proceso Node de un solo hilo; no mide concurrencia de servidor.
- Los resultados no validan jugabilidad, legalidad ni economía real.
- El escenario de colusión muestra inflación anualizada extrema porque el choque dura 90 días y los precios suben cerca del límite diario; es una señal de estrés, no una predicción.

## 12. Auditoría de la versión 1.1.0

La primera entrega compilaba y sus pruebas pasaban, pero varias de ellas validaban
premisas incorrectas. La auditoría releyó cada módulo, reprodujo los defectos con
pruebas nuevas y corrigió la causa. Ningún cambio se hizo para que una prueba
pasara: cuando el comportamiento cambió, se actualizó la prueba dorada **después**
de verificar conservación, conciliación y determinismo, y se explicó el motivo.

| Defecto encontrado | Cómo se reprodujo | Corrección |
|---|---|---|
| El libro validaba cada asiento pero podía mutar antes de detectar un descuadre; la conservación se comprobaba después de escribir | `tests/unit/audit.test.ts`: rechazo con saldos, secuencia e historial intactos | Validación completa y conservación proyectada antes de mutar; asientos y metadatos congelados |
| La idempotencia ignoraba minuto y metadatos | reutilizar el mismo `id` con otro minuto o `meta` | identidad completa; cualquier diferencia se rechaza |
| `mulBp`/`applyRate`/`allocate` lanzaban o perdían precisión cerca del límite entero | casos con `Number.MAX_SAFE_INTEGER` | aritmética BigInt con validación del resultado |
| Conversión NEM→CUP-R: se cotizaba un total, se descontaba otro y se acreditaba un tercero; `perCycleCapCupr` no se usaba | 1, 2, 3, 7 y 101 agentes con importes no divisibles | `settlePremiumConversion` reparte NEM y CUP-R con resto mayor; el tope recorta la conversión; totales del libro = sumas de agentes |
| La banca no actualizaba `bank.loans`; la mora y el impago no existían; `bankNplBp` siempre era 0 | escenario `credit-default` sin ningún impago | ciclo solicitud→evaluación→desembolso→amortización→mora→impago→castigo; la cartera es la fuente de verdad y se concilia con las empresas |
| Los atrasos de un préstamo se sumaban completos cada día: la obligación incluía los atrasos previos y el impago volvía a añadirlos, con crecimiento exponencial | `credit-default` reportó 132.614.391.385,68 CUP castigados frente a un M1 de 2,6 millones | solo entra en atrasos la parte impagada del periodo; el interés impagado se traslada a atrasos y se cierra el devengo del día; prueba que exige atrasos lineales en 20 días sin pago |
| Los choques se drenaban hasta el final del día: un evento del día 30 afectaba al día 29 | choques de 1, 2 y 30 días comparando coberturas diarias exactas | convención `[d·1440, (d+1)·1440)`; los eventos se aplican al comenzar su día |
| `unmetFoodUnits` contaba hogares que no compraron nada y la necesidad se medía antes de comprar | escenario de escasez con comida disponible | se compra solo lo que falta tras la despensa; se miden unidades no cubiertas y unidades sin existencias por separado |
| La cobertura de alimentos sumaba la producción dos veces (ya estaba en el inventario) | inspección de `minCoverageDays` | cobertura = inventario / demanda |
| La demanda no satisfecha se sumaba una vez por nivel (free/premium) y por empresa | dos perfiles con y sin premium divergían en CUP | se calcula una vez por región y sector y se reparte entre empresas |
| Las remesas agregaban varios ciclos en un solo cobro y usaban una única marca por hogar | varias ventanas por día y multicuenta | clave (hogar, ciclo), ventana semiabierta, presupuesto reservado antes de publicar y RNG propio |
| La nómina, las remesas y la bodega mutaban saldos antes de publicar el asiento | revisión de todas las llamadas a `#post()` | se publica primero y se acredita después; si el asiento falla no se mueve nada |
| El coste de importación no coincidía con el precio cotizado y el coste unitario ignoraba los insumos | compra local/importada con choque de insumos | importe debitado = cantidad × precio cotizado; coste unitario incluye insumos consumidos (media móvil) |
| La energía empresarial usaba la cobertura agregada, no la asignada a empresas | apagones con hogares prioritarios | la producción usa `firmCoverage` del despacho |
| `laborForceShareBp` no se usaba; la inactividad se contaba como desempleo | recuento de fuerza laboral | participación determinista por hogar; inactivos excluidos del desempleo |
| El desempleo podía ser negativo en horizontes largos: los ocupados contaban a menores y jubilados que ya no estaban en la fuerza laboral | `long-3y` con −0,37 % y `long-5y` con −1,00 % | `employedCount` filtra por fuerza laboral activa; prueba de 800 días que exige 0 ≤ desempleo ≤ 100 % |
| La validación de configuración cubría seis campos | configuración con tick 720, tasas negativas o BANK-001 activo | validación completa de enteros, rangos, fechas, ciclos y parámetros DISABLED |
| El catálogo `credit-default` no producía ni medía un impago | ejecución del escenario | perfil con capital escaso, plazo corto, tasa alta y colapso de demanda; produce mora, castigos y NPL observable |

### Qué sigue siendo una aproximación

- La red eléctrica es agregada por región: no hay flujo físico ni topología.
- Los préstamos se fondean con un fondo existente; no hay creación bancaria ni mercado interbancario.
- La reestructuración de préstamos existe como función pero no se activa en ningún escenario.
- No hay checkpoint serializado todavía: la reproducibilidad es semilla + configuración + orden.
- La medición de precios usa una cesta fija; no modela sustitución de consumo.

## 13. Criterios de aceptación

| Criterio | Estado |
|---|---|
| Rama independiente y PR sin fusionar | cumple |
| 3 circuitos separados y CUP-R sin ventaja | cumple y probado |
| Dinero entero y doble partida | cumple |
| Determinismo reproducible | cumple (regresión dorada) |
| ≥ 30 escenarios de estrés | cumple (36) |
| Semillas múltiples y horizontes 1/3/5 años | cumple (suite y ejecuciones completas) |
| Métricas monetarias, hogares, empresas, instituciones, regionales y premium | cumple |
| Exportación JSON/CSV/Markdown | cumple |
| Benchmarks 1k/10k/100k | cumple |
| Invariantes con unit/property/integración/determinismo/regresión/rendimiento | cumple |
| Cobertura ≥ 85 % general | PENDIENTE DE RECONCILIACIÓN: §10 reporta 93,33 % y esta tabla decía 93,48 %; regenerar cobertura antes de afirmar cifra única |
| Cobertura ≥ 95 % en módulos críticos | **no alcanzado** (ver §10; brecha documentada, sin maquillar) |
| Ningún parámetro marcado APPROVED | cumple |

## 14. Reproducción

```bash
cd tools/economy-lab
npm install
npx tsc -p tsconfig.json
node --test tests/all.test.ts
node src/cli/main.ts suite --scenarios all --seeds 20261203 --days 90 --out reports/examples
```

Los informes de la campaña están en `tools/economy-lab/reports/examples/`. Los resultados se interpretan en el documento 55.

## 15. Alcance frente a economía nacional aprobada — 2026-12-04

Este laboratorio es una herramienta parcial de análisis y pruebas, no la implementación de la economía nacional de doc 56. No incluye todavía todos los motores nacionales: snapshot multi-almacén, catálogo amplio, recetas/fábricas y propiedad/arrendamientos, logística completa, mercados multicanal, clases dinámicas y comercio exterior con puertos/divisas.

Los resultados siguen TEST_ONLY. No son parámetros de producción ni evidencia de que el mundo esté completo. La diferencia de cobertura de §10/§13 debe resolverse regenerando el informe en el entorno de ejecución.
