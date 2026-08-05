import { DEFAULT_ANSWERS, buildPeriods, type WizardAnswers, type Granularity } from '../data/promptBuilder.ts';
import type { ParsedDataset } from '../data/parseCsv.ts';
import { updateProject } from './project.ts';

/** Risposte del wizard Ricerca, persistite in localStorage: sopravvivono a
 *  cambio di tab, reload e sessioni successive sullo stesso dispositivo. */

const KEY = 'barrace:wizard:v1';

interface Stored {
  answers: WizardAnswers;
  promptGenerated: boolean;
}

function loadStored(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Stored;
      if (parsed && parsed.answers) return parsed;
    }
  } catch { /* storage assente o corrotto */ }
  return { answers: { ...DEFAULT_ANSWERS }, promptGenerated: false };
}

const stored = loadStored();
let answers: WizardAnswers = stored.answers;
let promptGenerated = stored.promptGenerated;
let step = 0;

function persist(): void {
  try { localStorage.setItem(KEY, JSON.stringify({ answers, promptGenerated })); } catch { /* pieno */ }
}

export function getWizardAnswers(): WizardAnswers {
  return answers;
}

export function setWizardAnswers(next: WizardAnswers): void {
  answers = next;
  persist();
}

export function getWizardStep(): number {
  return step;
}

export function setWizardStep(s: number): void {
  step = s;
}

export function markPromptGenerated(): void {
  promptGenerated = true;
  persist();
}

const DATE_FORMAT: Record<Granularity, 'raw' | 'monthYear' | 'year'> = {
  annuale: 'year',
  trimestrale: 'raw',
  mensile: 'monthYear',
  settimanale: 'raw',
};

/** Formato data dedotto dalla forma stessa dei periodi importati:
 *  funziona anche se il prompt è stato generato su un altro dispositivo. */
export function detectDateFormat(periods: string[]): 'raw' | 'monthYear' | 'year' {
  if (periods.length === 0) return 'raw';
  if (periods.every((p) => /^\d{4}$/.test(p.trim()))) return 'year';
  if (periods.every((p) => /^\d{4}[-/.]\d{1,2}$/.test(p.trim()))) return 'monthYear';
  return 'raw';
}

function applyWizardMetaIfMatching(periods: string[]): boolean {
  if (!promptGenerated || !answers.topic.trim() || periods.length === 0) return false;
  const expected = buildPeriods(answers);
  const matches =
    periods.length === expected.length &&
    periods[0] === expected[0] &&
    periods[periods.length - 1] === expected[expected.length - 1];
  if (!matches) return false;
  updateProject((p) => ({
    ...p,
    title: answers.topic.trim(),
    subtitle: answers.metric.trim() || undefined,
    config: {
      ...p.config,
      topN: answers.topN,
      dateFormat: DATE_FORMAT[answers.granularity],
    },
  }));
  return true;
}

/** Da chiamare dopo ogni import CSV riuscito. In ordine di priorità:
 *  1. righe "# titolo:" / "# metrica:" incluse nel CSV (cross-dispositivo)
 *  2. risposte del wizard se i periodi corrispondono
 *  Sempre: formato data dedotto dai periodi e numeri a unità singola.
 *  Ritorna true se il titolo è stato risolto: altrimenti la UI lo chiede. */
export function applyImportMeta(dataset: ParsedDataset): boolean {
  const wizardApplied = applyWizardMetaIfMatching(dataset.periods);
  updateProject((p) => ({
    ...p,
    title: dataset.title?.trim() || p.title,
    subtitle: dataset.subtitle?.trim() ?? p.subtitle,
    sources: dataset.sources?.trim() || p.sources,
    config: {
      ...p.config,
      valueFormat: 'plain',
      dateFormat: detectDateFormat(dataset.periods),
    },
  }));
  return !!dataset.title?.trim() || wizardApplied;
}
