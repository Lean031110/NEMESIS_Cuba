/** Informes Markdown legibles para el propietario y el equipo. */

import { formatCup, formatCupr } from '../core/money.ts';
import type { ScenarioSummary } from '../metrics/types.ts';
import type { SimulationResult } from '../engine/simulation.ts';
import type { ScenarioDefinition } from '../scenarios/catalog.ts';
import { listParameters } from '../parameters/registry.ts';
import { ENGINE_VERSION, SCENARIO_CATALOG_VERSION } from '../version.ts';
import { configHash, resultHash } from './json.ts';

function bp(value: number): string {
  return `${(value / 100).toFixed(2)} %`;
}


export function scenarioReport(result: SimulationResult, definition: ScenarioDefinition): string {
  const s = result.summary;
  const lines: string[] = [];
  lines.push(`# Escenario: ${definition.name}`);
  lines.push('');
  lines.push(
    `**ID:** \`${definition.id}\` · **Semilla:** ${s.seed} · **Horizonte:** ${s.days} días · **Hogares:** ${s.households}`,
  );
  lines.push(
    `**Motor:** ${ENGINE_VERSION} · **Catálogo:** ${SCENARIO_CATALOG_VERSION} · **configHash:** \`${configHash(result)}\` · **resultHash:** \`${resultHash(result)}\``,
  );
  lines.push('');
  lines.push(definition.description);
  lines.push('');
  lines.push(
    '> Todos los valores monetarios son ficticios y los parámetros son TEST_ONLY. Este informe no afirma que la economía real de Cuba funcione así ni que el juego esté balanceado.',
  );
  lines.push('');
  lines.push('## 1. Resultado general');
  lines.push('');
  lines.push('| Indicador | Valor |');
  lines.push('|---|---|');
  lines.push(`| Conciliación contable | ${s.reconciles ? 'CUADRA' : 'FALLA'} |`);
  lines.push(`| Tiempo de ejecución | ${(s.runtimeMs / 1000).toFixed(2)} s |`);
  lines.push(`| Índice de precios final | ${(s.endCpi / 10_000).toFixed(3)} (base 1,000) |`);
  lines.push(`| Inflación de arranque (primer 10 %) | ${bp(s.warmupInflationBp)} |`);
  lines.push(`| Inflación anualizada tras arranque | ${bp(s.annualInflationBp)} |`);
  lines.push(`| M1 inicial → final | ${formatCup(s.m1Start)} → ${formatCup(s.m1End)} |`);
  lines.push(`| Crecimiento anualizado de M1 | ${bp(s.m1GrowthBpYear)} |`);
  lines.push(`| CUP emitido neto | ${formatCup(s.issuedNet)} |`);
  lines.push(`| Fuentes / sumideros | +${formatCup(s.sourcesCup)} / −${formatCup(s.sinksCup)} |`);
  lines.push(
    `| Desempleo medio / máximo | ${bp(s.avgUnemploymentBp)} / ${bp(s.maxUnemploymentBp)} |`,
  );
  lines.push(`| Ingreso mediano medio | ${formatCup(s.avgMedianIncome)} |`);
  lines.push(
    `| Gini medio / final | ${s.avgGini === null ? 'n/d' : s.avgGini.toFixed(3)} / ${s.giniEnd === null ? 'n/d' : s.giniEnd.toFixed(3)} |`,
  );
  lines.push(`| Unidades de comida no cubiertas | ${s.foodMissedUnits} |`);
  lines.push(`| Cobertura mínima de alimentos | ${s.minCoverageDays.toFixed(2)} días |`);
  lines.push(`| Cobertura eléctrica mínima | ${bp(s.minEnergyCoverageBp)} |`);
  lines.push(
    `| Empresas activas | ${s.firmsEnd} de ${s.firmsStart} (${s.bankruptcies} quiebras) |`,
  );
  lines.push(
    `| Tesorería inicial → final | ${formatCup(s.treasuryStart)} → ${formatCup(s.treasuryEnd)} |`,
  );
  lines.push(`| Cobertura de nómina pública | ${s.treasuryCoverageDays} días |`);
  lines.push(
    `| Recaudación / nómina pública / compras | ${formatCup(s.taxRevenueTotal)} / ${formatCup(s.publicWagesTotal)} / ${formatCup(s.procurementTotal)} |`,
  );
  lines.push(
    `| Remesas pagadas / presupuesto restante | ${formatCup(s.remittanceTotal)} / ${formatCup(s.remittanceBudgetLeft)} |`,
  );
  lines.push(
    `| Depósitos / liquidez / mora del banco | ${formatCup(s.bankDepositsEnd)} / ${bp(s.bankLiquidityBp)} / ${bp(s.bankNplBp)} |`,
  );
  lines.push(`| Préstamos castigados (impago) | ${formatCup(s.bankWriteOffs)} |`);
  lines.push(
    `| CUP-R convertido / gastado | ${formatCupr(s.premiumCuprConverted)} / ${formatCupr(s.premiumCuprSpent)} |`,
  );
  lines.push(
    `| Ventaja CUP de hogares premium | ${s.premiumCupAdvantageBp === null ? 'n/d' : bp(s.premiumCupAdvantageBp)} |`,
  );
  lines.push('');
  lines.push('## 2. Hallazgos');
  lines.push('');
  if (s.findings.length === 0) {
    lines.push('Sin hallazgos registrados.');
  } else {
    lines.push('| Severidad | Código | Mensaje | Evidencia |');
    lines.push('|---|---|---|---|');
    for (const finding of s.findings) {
      lines.push(
        `| ${finding.severity} | ${finding.code} | ${finding.message} | ${finding.evidence.replace(/\|/g, '\\|')} |`,
      );
    }
  }
  lines.push('');
  lines.push('## 3. Serie mensual');
  lines.push('');
  lines.push('| Día | Precio alimento | IPC | M1 | Tesorería | Desempleo | Gini | Cobertura |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const snapshot of result.series) {
    if (snapshot.day !== 0 && snapshot.day % 30 !== 0) continue;
    lines.push(
      `| ${snapshot.day} | ${formatCup(snapshot.foodPrice)} | ${(snapshot.cpi / 10_000).toFixed(3)} | ${formatCup(snapshot.m1)} | ${formatCup(snapshot.treasuryCash)} | ${bp(snapshot.unemploymentBp)} | ${snapshot.gini === null ? 'n/d' : snapshot.gini.toFixed(3)} | ${snapshot.minCoverageDays.toFixed(2)} d |`,
    );
  }
  lines.push('');
  lines.push('## 4. Qué intentaba romper y qué se observó');
  lines.push('');
  for (const expectation of definition.expectations) lines.push(`- ${expectation}`);
  lines.push('');
  lines.push('## 5. Límites del resultado');
  lines.push('');
  lines.push(
    '- El escenario usa agentes sintéticos con reglas fijas; no modela comportamiento humano real.',
  );
  lines.push(
    '- La contabilidad es agregada por región y nivel, aunque los saldos individuales se concilian en cada tick.',
  );
  lines.push(
    '- Los préstamos se fondean con reservas existentes: no hay creación de dinero por crédito.',
  );
  lines.push(
    '- Los impuestos, salarios, precios y tarifas son valores TEST_ONLY; ningún resultado es una decisión de producción.',
  );
  lines.push(
    '- Los precios se forman por coste + escasez suavizada; no hay mercado de subastas ni expectativas racionales.',
  );
  lines.push('');
  lines.push('## 6. Reproducción');
  lines.push('');
  lines.push('```bash');
  lines.push(`cd tools/economy-lab`);
  lines.push(`npm run sim -- --scenario ${definition.id} --seed ${s.seed} --days ${s.days}`);
  lines.push('```');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

export function comparisonReport(
  rows: readonly { summary: ScenarioSummary; name: string }[],
  seeds: readonly number[],
): string {
  const lines: string[] = [];
  lines.push('# Comparación de escenarios');
  lines.push('');
  lines.push(
    `Motor ${ENGINE_VERSION} · catálogo ${SCENARIO_CATALOG_VERSION}. Semillas: ${seeds.join(', ')}. Cada fila es la media de las semillas ejecutadas.`,
  );
  lines.push('');
  lines.push(
    '| Escenario | Inflación anual | Arranque | M1 final | Desempleo medio | Tesorería final | Quiebras | Gini medio | Conciliación | Hallazgos críticos |',
  );
  lines.push('|---|---|---|---|---|---|---|---|---|');
  for (const row of rows) {
    const s = row.summary;
    const critical = s.findings.filter((finding) => finding.severity === 'critical').length;
    lines.push(
      `| ${row.name} | ${bp(s.annualInflationBp)} | ${bp(s.warmupInflationBp)} | ${formatCup(s.m1End)} | ${bp(s.avgUnemploymentBp)} | ${formatCup(s.treasuryEnd)} | ${s.bankruptcies} | ${s.avgGini === null ? 'n/d' : s.avgGini.toFixed(3)} | ${s.reconciles ? 'sí' : 'NO'} | ${critical} |`,
    );
  }
  lines.push('');
  lines.push('## Parámetros pendientes usados en modo experimental');
  lines.push('');
  lines.push('| ID | Estado | Valor de prueba | Procedencia |');
  lines.push('|---|---|---|---|');
  for (const parameter of listParameters()) {
    lines.push(
      `| ${parameter.id} | ${parameter.status} | ${parameter.testOnlyValue === null ? 'n/d' : parameter.testOnlyValue} | ${parameter.provenance} |`,
    );
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

export function methodReport(): string {
  return `# Modelo económico del laboratorio

## 1. Circuitos
CUP se modela como dinero de curso interno con libro de doble partida. NEM y CUP-R
tienen libros separados; la única conexión es la conversión NEM → CUP-R de CADECA,
que no toca ninguna cuenta CUP. No existe ruta CUP-R → CUP.

## 2. Ecuaciones principales
- Producción: \`Q = min(trabajadores × productividad × cobertura_energía, insumos_disponibles / coeficiente)\`.
- Precio: \`p_{t+1} = p_t + α (p* − p_t)\`, con \`p* = coste_unitario × (1 + margen) × escasez\`.
- Escasez: \`(cobertura_objetivo / cobertura_actual)^(elasticidad/2)\`, acotada a [0,6; 4].
- Nómina privada: \`min(salario, caja_disponible / trabajadores) × trabajadores\`.
- Recaudación: \`base_declarada × tasa\`, con \`base_declarada = base × (1 − evasión)\`.
- M1: efectivo de hogares + efectivo de empresas. M2: M1 + ahorro.
- IPC: suma ponderada de precios relativos de alimentos, bienes, servicios, transporte y vivienda.
- Gini: fórmula estándar sobre efectivo + ahorro por agente.

## 3. Alternativas descartadas
- Subasta de tâtonnement pura: oscila con retardos de producción y no converge.
- Precio fijo administrado: oculta escasez y desabastecimiento.
- Modelo de reserva fraccionaria: no está aprobado y complica la conservación; se fondean préstamos con reservas existentes.

## 4. Agregación
Los agentes se simulan individualmente (hasta 100.000 en pruebas) y la contabilidad
se agrega por región y nivel free/premium. Cada tick verifica que la suma de saldos
individuales coincide con el saldo del lote contable.
`;
}
