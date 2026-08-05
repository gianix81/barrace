import type { ThemeName } from './types.ts';

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (h.length !== 6 || Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Schiarisce un colore mescolandolo verso il bianco. amount 0..1 */
export function lighten(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
}

export function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

const GOLDEN_ANGLE = 137.508;

/** Palette automatica per rotazione di tinta (sequenza aurea).
 *  Saturazione e luminosità fissate per garantire contrasto sul tema attivo. */
export function autoColor(index: number, theme: ThemeName): string {
  const h = (index * GOLDEN_ANGLE + 210) % 360;
  if (theme === 'paper') return hslToHex(h, 0.62, 0.44);
  return hslToHex(h, 0.68, 0.58);
}

/** Colore effettivo di un'entità: quello scelto o quello automatico per indice. */
export function entityColor(color: string | undefined, index: number, theme: ThemeName): string {
  const c = (color ?? '').trim();
  return /^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(c) ? (c.startsWith('#') ? c : `#${c}`) : autoColor(index, theme);
}
