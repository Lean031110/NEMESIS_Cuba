import type { JSX } from 'react';

export type IconName =
  | 'coin'
  | 'clock'
  | 'refresh'
  | 'bolt'
  | 'food'
  | 'heart'
  | 'user'
  | 'moon'
  | 'wifi-off'
  | 'alert'
  | 'check'
  | 'compass'
  | 'box';

const PATHS: Record<IconName, JSX.Element> = {
  coin: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v9M9.5 9.5h3.2a2 2 0 0 1 0 4H9.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 5v6h-6" />
    </>
  ),
  bolt: <path d="M13 3 5.5 13H11l-1 8 8-11h-5.5z" />,
  food: (
    <>
      <path d="M5 4v7a3 3 0 0 0 6 0V4M8 4v16" />
      <path d="M16 4c2 0 3 2 3 5s-1 4-3 4v7" />
    </>
  ),
  heart: (
    <path d="M12 20s-7-4.4-7-9.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 7 3.5C19 15.6 12 20 12 20z" />
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  'wifi-off': (
    <>
      <path d="M3 3l18 18" />
      <path d="M8.5 8.5A11 11 0 0 1 21 10M3 10a11 11 0 0 1 3-1.3" />
      <path d="M6.5 13.5a7 7 0 0 1 3.5-1.3M17.5 13.5a7 7 0 0 0-1.5-1" />
      <path d="M9.5 17a4 4 0 0 1 5 0" />
      <circle cx="12" cy="20" r=".8" fill="currentColor" stroke="none" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3 2.8 19.5h18.4z" />
      <path d="M12 9v4.5M12 17h.01" />
    </>
  ),
  check: <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5z" />
    </>
  ),
  box: (
    <>
      <path d="m4 7.5 8-4 8 4-8 4z" />
      <path d="M4 7.5v9l8 4 8-4v-9M12 11.5v9" />
    </>
  ),
};

export interface IconProps {
  readonly name: IconName;
  readonly className?: string;
}

export function Icon({ name, className }: IconProps): JSX.Element {
  return (
    <svg
      className={className === undefined ? 'nc-icon' : `nc-icon ${className}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
