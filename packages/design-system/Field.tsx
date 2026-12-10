import type { JSX, ReactNode } from 'react';

export interface FieldControlProps {
  readonly id: string;
  readonly 'aria-describedby'?: string;
  readonly 'aria-invalid'?: boolean;
}

export interface FieldProps {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly error?: string | null;
  readonly children: (control: FieldControlProps) => ReactNode;
}

export function Field({ id, label, hint, error, children }: FieldProps): JSX.Element {
  const hintId = hint === undefined ? undefined : `${id}-hint`;
  const errorId = error === null || error === undefined ? undefined : `${id}-error`;
  const describedBy = [hintId, errorId].filter((value) => value !== undefined).join(' ');

  return (
    <div className="nc-field">
      <label className="nc-field__label" htmlFor={id}>
        {label}
      </label>
      <div className="nc-field__control">
        {children({
          id,
          ...(describedBy === '' ? {} : { 'aria-describedby': describedBy }),
          ...(error === null || error === undefined ? {} : { 'aria-invalid': true }),
        })}
      </div>
      {hint !== undefined && (
        <p className="nc-field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error !== null && error !== undefined && (
        <p className="nc-field__error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
