type Setting =
  | 'TICK_MS'
  | 'METABOLISM_ENERGY_DECAY_PER_HOUR'
  | 'METABOLISM_SATIETY_DECAY_PER_HOUR'
  | 'METABOLISM_HUNGER_GAIN_PER_HOUR';

/** Keep the authoritative tick and passive decay identical in both writers. */
export function readMetabolismSettings(
  source: Record<string, string | undefined>,
  report: (issue: { field: Setting; message: string }) => void,
) {
  function integer(field: Setting, fallback: number, min: number, max: number) {
    const raw = source[field];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    if (
      !Number.isSafeInteger(value) ||
      value < min ||
      value > max ||
      String(value) !== raw.trim()
    ) {
      report({ field, message: `se esperaba un entero entre ${min} y ${max}, recibido: ${raw}` });
      return fallback;
    }
    return value;
  }
  const satietyField =
    source['METABOLISM_SATIETY_DECAY_PER_HOUR'] === undefined &&
    source['METABOLISM_HUNGER_GAIN_PER_HOUR'] !== undefined
      ? 'METABOLISM_HUNGER_GAIN_PER_HOUR'
      : 'METABOLISM_SATIETY_DECAY_PER_HOUR';
  return {
    tickMs: integer('TICK_MS', 60_000, 1, 86_400_000),
    lifeRates: {
      energyDecayPerHour: integer('METABOLISM_ENERGY_DECAY_PER_HOUR', 3, 0, 20),
      satietyDecayPerHour: integer(satietyField, 4, 0, 20),
    },
  };
}
