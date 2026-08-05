import type { Project, Entity } from '@core/types.ts';

/** Dataset di esempio deterministico: chi apre l'app vede un'animazione entro 5 secondi. */

interface Seed {
  name: string;
  color: string;
  base: number;      // valore iniziale (milioni di visite)
  growth: number;    // crescita mensile
  wobble: number;    // oscillazione
  fromPeriod?: number; // entra in scena da questo indice (prima: null)
}

const SEEDS: Seed[] = [
  { name: 'ChatGPT', color: '#10A37F', base: 980, growth: 1.055, wobble: 0.05 },
  { name: 'Gemini', color: '#4E8CF9', base: 120, growth: 1.11, wobble: 0.08, fromPeriod: 2 },
  { name: 'Claude', color: '#D97757', base: 45, growth: 1.13, wobble: 0.07, fromPeriod: 1 },
  { name: 'Copilot', color: '#9B6BFF', base: 210, growth: 1.06, wobble: 0.06 },
  { name: 'Perplexity', color: '#20B8CD', base: 28, growth: 1.14, wobble: 0.09, fromPeriod: 3 },
  { name: 'Midjourney', color: '#E8B93C', base: 310, growth: 1.015, wobble: 0.1 },
  { name: 'DeepL', color: '#0F2B46', base: 260, growth: 1.02, wobble: 0.04 },
  { name: 'Character.AI', color: '#E5578A', base: 190, growth: 1.045, wobble: 0.12 },
];

function makePeriods(): string[] {
  const periods: string[] = [];
  for (let y = 2023; y <= 2024; y++) {
    for (let m = 1; m <= 12; m++) periods.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return periods;
}

export function sampleProject(): Project {
  const periods = makePeriods();
  const entities: Entity[] = SEEDS.map((s, idx) => ({
    id: `sample-${idx}`,
    name: s.name,
    color: s.color,
    values: periods.map((_, i) => {
      if (s.fromPeriod != null && i < s.fromPeriod) return null;
      const t = i - (s.fromPeriod ?? 0);
      const v = s.base * Math.pow(s.growth, t) * (1 + s.wobble * Math.sin(t * 1.7 + idx));
      return Math.round(v * 1e6);
    }),
  }));
  return {
    title: 'I siti AI più visitati',
    subtitle: 'Visite mensili stimate · dati di esempio',
    sources: 'dati di esempio generati',
    periods,
    entities,
    config: {
      width: 1080,
      height: 1920,
      fps: 30,
      secondsPerPeriod: 0.6,
      holdLastSeconds: 2.5,
      topN: 8,
      valueFormat: 'plain',
      dateFormat: 'monthYear',
      theme: 'midnight',
      showProgressBar: true,
    },
  };
}
