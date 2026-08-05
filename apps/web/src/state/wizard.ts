import { DEFAULT_ANSWERS, buildPeriods, type WizardAnswers, type Granularity } from '../data/promptBuilder.ts';
import { updateProject } from './project.ts';

/** Risposte del wizard Ricerca, a livello modulo: sopravvivono al cambio di
 *  tab e permettono di riconoscere il CSV di ritorno dall'LLM. */

let answers: WizardAnswers = { ...DEFAULT_ANSWERS };
let step = 0;
let promptGenerated = false;

export function getWizardAnswers(): WizardAnswers {
  return answers;
}

export function setWizardAnswers(next: WizardAnswers): void {
  answers = next;
}

export function getWizardStep(): number {
  return step;
}

export function setWizardStep(s: number): void {
  step = s;
}

export function markPromptGenerated(): void {
  promptGenerated = true;
}

const DATE_FORMAT: Record<Granularity, 'raw' | 'monthYear' | 'year'> = {
  annuale: 'year',
  trimestrale: 'raw',
  mensile: 'monthYear',
  settimanale: 'raw',
};

/** Se i periodi importati corrispondono a quelli chiesti dal wizard, il CSV è
 *  la risposta dell'LLM: titolo, sottotitolo, topN e formato data si allineano
 *  da soli alle risposte date. */
export function applyWizardMetaIfMatching(periods: string[]): boolean {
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
      valueFormat: 'plain',   // numeri a unità singola (1.234.567), non compattati
    },
  }));
  return true;
}
