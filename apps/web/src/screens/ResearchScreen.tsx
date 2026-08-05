import { useState } from 'react';
import {
  buildPrompt, buildPeriods,
  type WizardAnswers, type Granularity,
} from '../data/promptBuilder.ts';
import {
  getWizardAnswers, setWizardAnswers, getWizardStep, setWizardStep, markPromptGenerated,
} from '../state/wizard.ts';

const TOPIC_EXAMPLES = [
  'I social network più usati nel mondo',
  'Le auto elettriche più vendute in Europa',
  'I canali YouTube italiani con più iscritti',
  'Le aziende con più capitalizzazione in borsa',
];

const METRIC_PRESETS = [
  'Utenti attivi mensili',
  'Visite mensili al sito',
  'Fatturato annuo (€)',
  'Follower / iscritti',
  'Unità vendute',
  'Download totali',
];

const GRANULARITIES: { id: Granularity; label: string; hint: string }[] = [
  { id: 'annuale', label: 'Annuale', hint: 'un valore per anno' },
  { id: 'trimestrale', label: 'Trimestrale', hint: 'quattro valori per anno' },
  { id: 'mensile', label: 'Mensile', hint: 'dodici valori per anno' },
  { id: 'settimanale', label: 'Settimanale', hint: 'per periodi brevi' },
];

const STEPS = 5;

export function ResearchScreen({ onOpenPaste }: { onOpenPaste: () => void }) {
  const [answers, setAnswersState] = useState<WizardAnswers>(getWizardAnswers());
  const [step, setStepState] = useState(getWizardStep());
  const [copied, setCopied] = useState(false);

  const setAnswers = (patch: Partial<WizardAnswers>) => {
    const next = { ...getWizardAnswers(), ...patch };
    setWizardAnswers(next);
    setAnswersState(next);
  };
  const setStep = (s: number) => {
    setWizardStep(s);
    setStepState(s);
    setCopied(false);
    // Raggiunto il risultato: l'import saprà riconoscere il CSV di ritorno.
    if (s >= STEPS) markPromptGenerated();
  };

  const periodCount = buildPeriods(answers).length;
  const canProceed =
    step === 0 ? answers.topic.trim().length > 2 :
    step === 1 ? answers.metric.trim().length > 1 :
    step === 2 ? answers.startYear <= answers.endYear :
    true;

  const copyPrompt = async () => {
    const text = buildPrompt(answers);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      navigator.vibrate?.(10);
    } catch {
      // Fallback: selezione manuale del testo nel riquadro
      const pre = document.querySelector('.prompt-box');
      if (pre) {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    }
  };

  const sharePrompt = async () => {
    try {
      await navigator.share?.({ title: 'Prompt BarRace', text: buildPrompt(answers) });
    } catch { /* annullato dall'utente */ }
  };

  if (step >= STEPS) {
    return (
      <div className="screen-body">
        <div className="wizard-head">
          <h2 className="wizard-title">Prompt pronto</h2>
        </div>
        <p className="hint">
          Incollalo nel tuo LLM (Claude, ChatGPT, Gemini…). Ti risponderà con il CSV
          già pronto: torna qui e usalo in <strong>Dati → Incolla dati</strong>.
        </p>
        <pre className="prompt-box">{buildPrompt(answers)}</pre>
        <div className="wizard-actions">
          <button type="button" className="btn btn-primary btn-big" onClick={() => void copyPrompt()}>
            {copied ? 'Copiato ✓' : 'Copia prompt'}
          </button>
          {'share' in navigator && (
            <button type="button" className="btn" onClick={() => void sharePrompt()}>Condividi</button>
          )}
          <button type="button" className="btn" onClick={onOpenPaste}>Apri Incolla dati</button>
          <button type="button" className="btn" onClick={() => setStep(STEPS - 1)}>Modifica risposte</button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen-body">
      <div className="wizard-head">
        <h2 className="wizard-title">
          {step === 0 && 'Di cosa parla la classifica?'}
          {step === 1 && 'Che dati servono?'}
          {step === 2 && 'Quale periodo?'}
          {step === 3 && 'Ogni quanto un valore?'}
          {step === 4 && 'Ultimi dettagli'}
        </h2>
        <div className="step-dots" aria-label={`Passo ${step + 1} di ${STEPS}`}>
          {Array.from({ length: STEPS }, (_, i) => (
            <span key={i} className={'dot' + (i === step ? ' dot-active' : i < step ? ' dot-done' : '')} />
          ))}
        </div>
      </div>

      {step === 0 && (
        <>
          <label className="field">
            <span>Argomento</span>
            <textarea
              rows={3}
              className="paste-area"
              placeholder="es. I siti AI più visitati nel mondo"
              value={answers.topic}
              onChange={(e) => setAnswers({ topic: e.target.value })}
            />
          </label>
          <div className="chips">
            {TOPIC_EXAMPLES.map((t) => (
              <button key={t} type="button" className="chip" onClick={() => setAnswers({ topic: t })}>{t}</button>
            ))}
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <div className="chips">
            {METRIC_PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                className={'chip' + (answers.metric === m ? ' chip-active' : '')}
                onClick={() => setAnswers({ metric: m })}
              >
                {m}
              </button>
            ))}
          </div>
          <label className="field">
            <span>Oppure scrivila tu</span>
            <input
              type="text"
              placeholder="es. Tonnellate di CO₂ emesse"
              value={answers.metric}
              enterKeyHint="next"
              onChange={(e) => setAnswers({ metric: e.target.value })}
            />
          </label>
        </>
      )}

      {step === 2 && (
        <div className="year-row">
          <label className="field">
            <span>Dall'anno</span>
            <input
              type="number" inputMode="numeric" min={1900} max={2100}
              value={answers.startYear}
              onChange={(e) => setAnswers({ startYear: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            <span>All'anno</span>
            <input
              type="number" inputMode="numeric" min={1900} max={2100}
              value={answers.endYear}
              onChange={(e) => setAnswers({ endYear: Number(e.target.value) })}
            />
          </label>
        </div>
      )}
      {step === 2 && answers.startYear > answers.endYear && (
        <p className="hint hint-error">L'anno di inizio deve venire prima di quello di fine.</p>
      )}

      {step === 3 && (
        <>
          <div className="option-cards">
            {GRANULARITIES.map((g) => (
              <button
                key={g.id}
                type="button"
                className={'option-card' + (answers.granularity === g.id ? ' option-card-active' : '')}
                onClick={() => setAnswers({ granularity: g.id })}
              >
                <strong>{g.label}</strong>
                <small>{g.hint}</small>
              </button>
            ))}
          </div>
          <p className="hint">
            Con queste scelte: <strong>{periodCount} periodi</strong>
            {periodCount > 80 && ' — sono tanti: meglio accorciare il periodo o allargare la granularità.'}
          </p>
        </>
      )}

      {step === 4 && (
        <>
          <div className="option-cards">
            <button
              type="button"
              className={'option-card' + (!answers.cumulative ? ' option-card-active' : '')}
              onClick={() => setAnswers({ cumulative: false })}
            >
              <strong>Valori del periodo</strong>
              <small>quanto vale ogni voce in quel periodo</small>
            </button>
            <button
              type="button"
              className={'option-card' + (answers.cumulative ? ' option-card-active' : '')}
              onClick={() => setAnswers({ cumulative: true })}
            >
              <strong>Progressivi</strong>
              <small>totale cumulato che cresce nel tempo</small>
            </button>
          </div>
          <label className="field">
            <span>Voci in classifica: {answers.topN}</span>
            <input
              type="range" min={5} max={15} step={1}
              value={answers.topN}
              onChange={(e) => setAnswers({ topN: Number(e.target.value) })}
            />
          </label>
        </>
      )}

      <div className="wizard-nav">
        {step > 0 ? (
          <button type="button" className="btn" onClick={() => setStep(step - 1)}>Indietro</button>
        ) : <span />}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canProceed}
          onClick={() => setStep(step + 1)}
        >
          {step === STEPS - 1 ? 'Genera prompt' : 'Avanti'}
        </button>
      </div>
    </div>
  );
}
