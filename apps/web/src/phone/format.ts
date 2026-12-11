export function formatMinor(value: number, currency = 'CUP'): string {
  const amount = value / 100;
  return `${new Intl.NumberFormat('es-CU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)} ${currency}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-CU').format(value);
}

export function shortId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

export function relativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const delta = Date.now() - date.getTime();
  if (delta < 60_000) return 'ahora';
  if (delta < 3_600_000) return `hace ${Math.floor(delta / 60_000)} min`;
  if (delta < 86_400_000) return `hace ${Math.floor(delta / 3_600_000)} h`;
  return date.toLocaleDateString('es-CU', { day: 'numeric', month: 'short' });
}

export function havanaTime(date = new Date()): string {
  return date.toLocaleTimeString('es-CU', {
    timeZone: 'America/Havana',
    hour: '2-digit',
    minute: '2-digit',
  });
}
