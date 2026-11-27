export const MAX_MOVEMENT_CENTS = 99_999_999_999;
export const MAX_TOTAL_CENTS = Number.MAX_SAFE_INTEGER;

export function parseUsdToCents(input: string): number | null {
  const value = input.trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return cents >= 1 && cents <= MAX_MOVEMENT_CENTS ? cents : null;
}

const usdInteger = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function formatUsd(cents: number, showPositive = false): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError('El importe debe ser un entero seguro en céntimos.');
  const absolute = BigInt(Math.abs(cents));
  const whole = usdInteger.format(absolute / 100n);
  const fraction = String(absolute % 100n).padStart(2, '0');
  const sign = cents < 0 ? '-' : cents > 0 && showPositive ? '+' : '';
  return `${sign}$${whole}.${fraction}`;
}
