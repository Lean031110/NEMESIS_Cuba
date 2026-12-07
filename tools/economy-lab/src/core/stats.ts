/** Utilidades estadísticas deterministas para métricas del laboratorio. */

export function sortedCopy(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

export function quantile(values: readonly number[], q: number): number {
  if (values.length === 0) return 0;
  if (q < 0 || q > 1) throw new RangeError('cuantil fuera de [0,1]');
  const sorted = sortedCopy(values);
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const low = sorted[lower] ?? 0;
  const high = sorted[upper] ?? low;
  return low + (high - low) * (position - lower);
}

export function median(values: readonly number[]): number {
  return quantile(values, 0.5);
}

export function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, value) => acc + value, 0) / values.length;
}

/**
 * Coeficiente de Gini sobre valores no negativos.
 * 0 = igualdad perfecta, 1 = concentración total. Devuelve null si la suma es 0.
 */
export function gini(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  for (const value of values)
    if (value < 0) throw new RangeError('Gini exige valores no negativos');
  const sorted = sortedCopy(values);
  const total = sorted.reduce((acc, value) => acc + value, 0);
  if (total === 0) return null;
  let weighted = 0;
  for (let i = 0; i < sorted.length; i += 1) weighted += (i + 1) * (sorted[i] ?? 0);
  const n = sorted.length;
  return (2 * weighted) / (n * total) - (n + 1) / n;
}

/** Índice de Herfindahl-Hirschman normalizado (0..1) sobre cuotas. */
export function hhiNormalized(shares: readonly number[]): number | null {
  if (shares.length === 0) return null;
  const total = shares.reduce((acc, share) => acc + share, 0);
  if (total <= 0) return null;
  let sumSquares = 0;
  for (const share of shares) {
    const fraction = share / total;
    sumSquares += fraction * fraction;
  }
  if (shares.length === 1) return 0;
  return (sumSquares - 1 / shares.length) / (1 - 1 / shares.length);
}

export function coefficientOfVariation(values: readonly number[]): number | null {
  const avg = mean(values);
  if (avg === 0 || values.length === 0) return null;
  const variance = values.reduce((acc, value) => acc + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance) / Math.abs(avg);
}

/** Percentiles seleccionados para informes de distribución. */
export function distributionSummary(values: readonly number[]): {
  count: number;
  mean: number;
  median: number;
  p10: number;
  p90: number;
  p99: number;
  max: number;
  gini: number | null;
} {
  return {
    count: values.length,
    mean: mean(values),
    median: median(values),
    p10: quantile(values, 0.1),
    p90: quantile(values, 0.9),
    p99: quantile(values, 0.99),
    max: values.length === 0 ? 0 : Math.max(...values),
    gini: gini(values),
  };
}
