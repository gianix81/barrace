import { useSyncExternalStore } from 'react';
import type { Project, Entity, RaceConfig } from '@core/types.ts';
import { sampleProject } from '../data/sample.ts';

const KEY = 'barrace:project:v1';

function isValidProject(p: unknown): p is Project {
  if (!p || typeof p !== 'object') return false;
  const o = p as Project;
  return typeof o.title === 'string' && Array.isArray(o.periods) && Array.isArray(o.entities) && !!o.config;
}

// Migrazione una-tantum: i progetti salvati prima del cambio di default
// passano ai numeri a unità singola (1.234.567 invece di 1,2 Mrd).
const MIGRATE_PLAIN = 'barrace:migrated-plain-v1';

function load(): Project {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidProject(parsed)) {
        if (!localStorage.getItem(MIGRATE_PLAIN)) {
          localStorage.setItem(MIGRATE_PLAIN, '1');
          return { ...parsed, config: { ...parsed.config, valueFormat: 'plain' } };
        }
        return parsed;
      }
    }
  } catch { /* localStorage corrotto o assente */ }
  return sampleProject();
}

let project: Project = load();
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function persist(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(project)); } catch { /* quota piena */ }
  }, 300);
}

export function getProject(): Project {
  return project;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setProject(next: Project): void {
  project = next;
  persist();
  for (const l of listeners) l();
}

export function updateProject(fn: (p: Project) => Project): void {
  setProject(fn(project));
}

export function useProject(): Project {
  return useSyncExternalStore(subscribe, getProject);
}

// ------------------------------------------------------------------ helpers

export function uid(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function setConfig(patch: Partial<RaceConfig>): void {
  updateProject((p) => ({ ...p, config: { ...p.config, ...patch } }));
}

export function setTitle(title: string): void {
  updateProject((p) => ({ ...p, title }));
}

export function setSubtitle(subtitle: string): void {
  updateProject((p) => ({ ...p, subtitle }));
}

export function setSources(sources: string): void {
  updateProject((p) => ({ ...p, sources: sources || undefined }));
}

export function addEntity(): string {
  const id = uid();
  updateProject((p) => ({
    ...p,
    entities: [...p.entities, {
      id,
      name: `Voce ${p.entities.length + 1}`,
      color: '',
      values: p.periods.map(() => null),
    }],
  }));
  return id;
}

export function updateEntity(id: string, patch: Partial<Entity>): void {
  updateProject((p) => ({
    ...p,
    entities: p.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)),
  }));
}

export function setEntityValue(id: string, periodIndex: number, value: number | null): void {
  updateProject((p) => ({
    ...p,
    entities: p.entities.map((e) => {
      if (e.id !== id) return e;
      const values = [...e.values];
      values[periodIndex] = value;
      return { ...e, values };
    }),
  }));
}

export function removeEntity(id: string): void {
  updateProject((p) => ({ ...p, entities: p.entities.filter((e) => e.id !== id) }));
}

export function duplicateEntity(id: string): void {
  updateProject((p) => {
    const idx = p.entities.findIndex((e) => e.id === id);
    if (idx < 0) return p;
    const src = p.entities[idx];
    const copy: Entity = { ...src, id: uid(), name: src.name + ' (copia)', values: [...src.values] };
    const entities = [...p.entities];
    entities.splice(idx + 1, 0, copy);
    return { ...p, entities };
  });
}

export function moveEntity(id: string, delta: number): void {
  updateProject((p) => {
    const idx = p.entities.findIndex((e) => e.id === id);
    const to = idx + delta;
    if (idx < 0 || to < 0 || to >= p.entities.length) return p;
    const entities = [...p.entities];
    const [item] = entities.splice(idx, 1);
    entities.splice(to, 0, item);
    return { ...p, entities };
  });
}

export function moveEntityTo(id: string, to: number): void {
  updateProject((p) => {
    const idx = p.entities.findIndex((e) => e.id === id);
    if (idx < 0) return p;
    const clamped = Math.max(0, Math.min(p.entities.length - 1, to));
    if (clamped === idx) return p;
    const entities = [...p.entities];
    const [item] = entities.splice(idx, 1);
    entities.splice(clamped, 0, item);
    return { ...p, entities };
  });
}

export function addPeriod(label?: string): void {
  updateProject((p) => ({
    ...p,
    periods: [...p.periods, label ?? nextPeriodLabel(p.periods)],
    entities: p.entities.map((e) => ({ ...e, values: [...e.values, null] })),
  }));
}

export function removePeriod(index: number): void {
  updateProject((p) => {
    if (p.periods.length <= 1) return p;
    return {
      ...p,
      periods: p.periods.filter((_, i) => i !== index),
      entities: p.entities.map((e) => ({ ...e, values: e.values.filter((_, i) => i !== index) })),
    };
  });
}

export function renamePeriod(index: number, label: string): void {
  updateProject((p) => ({
    ...p,
    periods: p.periods.map((old, i) => (i === index ? label : old)),
  }));
}

/** "2023-07" → "2023-08"; altrimenti "Periodo N". */
function nextPeriodLabel(periods: string[]): string {
  const last = periods[periods.length - 1];
  const m = last?.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}`;
  }
  const y = last?.match(/^(\d{4})$/);
  if (y) return String(parseInt(y[1], 10) + 1);
  return `Periodo ${periods.length + 1}`;
}

/** Sostituisce dati (periodi + voci) mantenendo il config. */
export function applyDataset(periods: string[], entities: Entity[]): void {
  updateProject((p) => ({ ...p, periods, entities }));
}

export function loadSample(): void {
  setProject(sampleProject());
}
