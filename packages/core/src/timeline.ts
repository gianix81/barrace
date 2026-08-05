import type { Project, FrameState, BarState, RaceConfig } from './types.ts';
import { entityColor } from './color.ts';
import { formatPeriod } from './format.ts';

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function framesPerPeriod(config: Pick<RaceConfig, 'fps' | 'secondsPerPeriod'>): number {
  return Math.max(1, Math.round(config.fps * config.secondsPerPeriod));
}

export function totalFrames(project: Project): number {
  const fpp = framesPerPeriod(project.config);
  const hold = Math.round(project.config.holdLastSeconds * project.config.fps);
  const transitions = Math.max(0, project.periods.length - 1) * fpp;
  return Math.max(1, transitions + Math.max(1, hold));
}

/** Rank (0 = primo) di ogni entità nel periodo i; -1 se assente (valore null). */
function ranksAt(project: Project, i: number): number[] {
  const order: { idx: number; v: number }[] = [];
  project.entities.forEach((ent, idx) => {
    const v = ent.values[i];
    if (v != null && Number.isFinite(v)) order.push({ idx, v });
  });
  order.sort((a, b) => b.v - a.v || a.idx - b.idx);
  const ranks = new Array<number>(project.entities.length).fill(-1);
  order.forEach((o, rank) => { ranks[o.idx] = rank; });
  return ranks;
}

function maxAt(project: Project, i: number): number {
  let max = 0;
  for (const ent of project.entities) {
    const v = ent.values[i];
    if (v != null && v > max) max = v;
  }
  return max;
}

export function frameStateAt(project: Project, frame: number): FrameState {
  const cfg = project.config;
  const P = project.periods.length;
  const fpp = framesPerPeriod(cfg);
  const total = totalFrames(project);
  const clamped = Math.max(0, Math.min(frame, total - 1));

  let i = Math.floor(clamped / fpp);
  let t = (clamped % fpp) / fpp;
  // Coda finale (hold) e progetti con un solo periodo: ultimo stato con t = 1.
  if (P <= 1) { i = 0; t = 1; }
  else if (i >= P - 1) { i = P - 2; t = 1; }
  const j = Math.min(i + 1, P - 1);
  const e = easeInOutCubic(t);

  const ranksI = ranksAt(project, i);
  const ranksJ = ranksAt(project, j);
  const topN = Math.max(1, cfg.topN);
  const offscreenSlot = topN + 0.6;

  const bars: BarState[] = [];
  project.entities.forEach((ent, idx) => {
    const vi = ent.values[i];
    const vj = ent.values[j];
    if (vi == null && vj == null) return;
    const ri = ranksI[idx];
    const rj = ranksJ[idx];
    const inI = ri >= 0 && ri < topN;
    const inJ = rj >= 0 && rj < topN;
    if (!inI && !inJ) return;

    const value = lerp(vi ?? 0, vj ?? vi ?? 0, e);
    const slot = lerp(inI ? ri : offscreenSlot, inJ ? rj : offscreenSlot, e);
    const opacity = inI && inJ ? 1 : inJ ? e : 1 - e;
    if (opacity <= 0.001) return;

    bars.push({
      id: ent.id,
      name: ent.name,
      color: entityColor(ent.color, idx, cfg.theme),
      imageUrl: ent.imageUrl,
      value,
      slot,
      opacity,
    });
  });
  bars.sort((a, b) => a.slot - b.slot);

  const maxValue = Math.max(1e-9, lerp(maxAt(project, i), maxAt(project, j), e));
  const labelPeriod = project.periods[t < 0.5 ? i : j] ?? '';

  return {
    bars,
    maxValue,
    periodLabel: formatPeriod(labelPeriod, cfg.dateFormat),
    periodProgress: total > 1 ? clamped / (total - 1) : 1,
  };
}

/** Etichetta "2023 → 2026" per la copertina. */
export function periodRangeLabel(project: Project): string {
  const p = project.periods;
  if (p.length === 0) return '';
  const first = formatPeriod(p[0], project.config.dateFormat);
  const last = formatPeriod(p[p.length - 1], project.config.dateFormat);
  return first === last ? first : `${first} → ${last}`;
}

/** Nomi delle entità con valori tutti null: escluse dal grafico, da segnalare nella UI. */
export function emptyEntities(project: Project): string[] {
  return project.entities
    .filter((e) => e.values.every((v) => v == null))
    .map((e) => e.name);
}
