import type { JSX } from 'react';
import { cx } from './cx';

export interface ToggleProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly hint?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
  disabled = false,
  className,
}: ToggleProps): JSX.Element {
  return (
    <div className={cx('nc-toggle-field', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className="nc-toggle"
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="nc-toggle__track" aria-hidden="true">
          <span className="nc-toggle__thumb" />
        </span>
        <span className="nc-toggle__label">{label}</span>
      </button>
      {hint !== undefined && <p className="nc-toggle__hint">{hint}</p>}
    </div>
  );
}
