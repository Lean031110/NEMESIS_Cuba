import type { JSX } from 'react';

export type MeterTone = 'energy' | 'success' | 'warning' | 'danger' | 'info';

export interface MeterProps {
  readonly label: string;
  readonly value: number;
  readonly max?: number;
  readonly tone?: MeterTone;
  readonly hint?: string;
  readonly testId?: string;
}

export function Meter({
  label,
  value,
  max = 100,
  tone = 'info',
  hint,
  testId,
}: MeterProps): JSX.Element {
  const safeMax = max > 0 ? max : 100;
  const clamped = Math.min(safeMax, Math.max(0, Number.isFinite(value) ? value : 0));
  const percent = Math.round((clamped / safeMax) * 100);
  const fillClass =
    tone === 'energy'
      ? 'nc-meter__fill nc-meter__fill--energy'
      : tone === 'info'
        ? 'nc-meter__fill'
        : `nc-meter__fill nc-meter__fill--${tone}`;

  return (
    <div className="nc-meter" data-testid={testId}>
      <div className="nc-meter__head">
        <span className="nc-meter__label">{label}</span>
        <span className="nc-meter__value">
          {Math.round(clamped)}/{safeMax}
        </span>
      </div>
      <div
        className="nc-meter__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={Math.round(clamped)}
        aria-valuetext={`${Math.round(clamped)} de ${safeMax}${hint === undefined ? '' : `, ${hint}`}`}
      >
        <div className={fillClass} style={{ width: `${percent}%` }} />
      </div>
      {hint !== undefined && <p className="nc-field__hint">{hint}</p>}
    </div>
  );
}
