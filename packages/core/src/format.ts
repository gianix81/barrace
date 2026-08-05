import type { RaceConfig } from './types.ts';

/** Formattazione deterministica, senza Intl: deve essere identica su browser e Node. */

/** 1234567.8 → "1.234.568" (stile italiano), decimals opzionali con virgola. */
export function formatNumber(n: number, decimals = 0): string {
  if (!Number.isFinite(n)) return '0';
  const neg = n < 0;
  const fixed = Math.abs(n).toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  let out = '';
  for (let i = 0; i < intPart.length; i++) {
    const fromEnd = intPart.length - i;
    out += intPart[i];
    if (fromEnd > 1 && (fromEnd - 1) % 3 === 0) out += '.';
  }
  if (decPart) out += ',' + decPart;
  return (neg ? '-' : '') + out;
}

function compact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e9) return formatNumber(n / 1e9, abs >= 1e10 ? 0 : 1) + ' Mrd';
  if (abs >= 1e6) return formatNumber(n / 1e6, abs >= 1e7 ? 0 : 1) + ' M';
  if (abs >= 1e4) return formatNumber(n / 1e3, 0) + ' k';
  return formatNumber(n, 0);
}

export function formatValue(n: number, config: Pick<RaceConfig, 'valueFormat' | 'valueSuffix'>): string {
  let out: string;
  switch (config.valueFormat) {
    case 'compact': out = compact(n); break;
    case 'currency': out = '€ ' + formatNumber(n, 0); break;
    case 'percent': out = formatNumber(n, 1) + '%'; break;
    default: out = formatNumber(n, 0);
  }
  return out + (config.valueSuffix ?? '');
}

const MONTHS_IT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/** "2023-07" → "lug 2023" (monthYear) | "2023" (year) | invariato (raw). */
export function formatPeriod(period: string, dateFormat: RaceConfig['dateFormat']): string {
  if (dateFormat === 'raw') return period;
  const m = period.match(/^(\d{4})[-/.](\d{1,2})/);
  if (dateFormat === 'monthYear') {
    if (m) {
      const month = MONTHS_IT[Math.max(0, Math.min(11, parseInt(m[2], 10) - 1))];
      return `${month} ${m[1]}`;
    }
    return period;
  }
  // year
  const y = period.match(/\d{4}/);
  return y ? y[0] : period;
}
