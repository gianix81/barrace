import type { ThemeName } from '@core/types.ts';
import { THEMES } from '@core/theme.ts';
import { useProject, setConfig, setTitle, setSubtitle, setSources } from '../state/project.ts';

export function StyleScreen() {
  const project = useProject();
  const cfg = project.config;

  return (
    <div className="screen-body">
      <label className="field">
        <span>Titolo</span>
        <input type="text" value={project.title} enterKeyHint="next" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="field">
        <span>Sottotitolo</span>
        <input type="text" value={project.subtitle ?? ''} enterKeyHint="next" onChange={(e) => setSubtitle(e.target.value)} />
      </label>
      <label className="field">
        <span>Fonti (in calce al video)</span>
        <input
          type="text" value={project.sources ?? ''} enterKeyHint="next"
          placeholder="es. UNRAE, ACEA · stime 2025-2026"
          onChange={(e) => setSources(e.target.value)}
        />
      </label>

      <div className="field">
        <span>Tema</span>
        <div className="theme-grid">
          {(Object.keys(THEMES) as ThemeName[]).map((name) => {
            const t = THEMES[name];
            return (
              <button
                key={name}
                type="button"
                className={'theme-card' + (cfg.theme === name ? ' theme-card-active' : '')}
                style={{ background: `linear-gradient(180deg, ${t.bgTop}, ${t.bgBottom})`, color: t.text }}
                onClick={() => setConfig({ theme: name })}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="field">
        <span>Barre visibili: {cfg.topN}</span>
        <input
          type="range" min={3} max={15} step={1} value={cfg.topN}
          onChange={(e) => setConfig({ topN: Number(e.target.value) })}
        />
      </label>
      <label className="field">
        <span>Velocità: {cfg.secondsPerPeriod.toFixed(1)}s per periodo</span>
        <input
          type="range" min={0.3} max={2} step={0.1} value={cfg.secondsPerPeriod}
          onChange={(e) => setConfig({ secondsPerPeriod: Number(e.target.value) })}
        />
      </label>
      <label className="field">
        <span>Pausa finale: {cfg.holdLastSeconds.toFixed(1)}s</span>
        <input
          type="range" min={0} max={6} step={0.5} value={cfg.holdLastSeconds}
          onChange={(e) => setConfig({ holdLastSeconds: Number(e.target.value) })}
        />
      </label>

      <label className="field">
        <span>Formato dei valori</span>
        <select value={cfg.valueFormat} onChange={(e) => setConfig({ valueFormat: e.target.value as typeof cfg.valueFormat })}>
          <option value="compact">Compatto (1,2 Mrd)</option>
          <option value="plain">Intero (1.234.567)</option>
          <option value="currency">Valuta (€ 1.234)</option>
          <option value="percent">Percentuale (12,3%)</option>
        </select>
      </label>
      <label className="field">
        <span>Suffisso valore</span>
        <input
          type="text" placeholder='es. " visite"' value={cfg.valueSuffix ?? ''}
          onChange={(e) => setConfig({ valueSuffix: e.target.value || undefined })}
        />
      </label>
      <label className="field">
        <span>Formato del periodo</span>
        <select value={cfg.dateFormat} onChange={(e) => setConfig({ dateFormat: e.target.value as typeof cfg.dateFormat })}>
          <option value="monthYear">Mese e anno (lug 2023)</option>
          <option value="year">Solo anno (2023)</option>
          <option value="raw">Come scritto (2023-07)</option>
        </select>
      </label>

      <label className="field">
        <span>Watermark</span>
        <input
          type="text" placeholder="@iltuoaccount" value={cfg.watermark ?? ''}
          onChange={(e) => setConfig({ watermark: e.target.value || undefined })}
        />
      </label>
      <label className="field field-toggle">
        <span>Progress bar</span>
        <input
          type="checkbox" className="toggle" checked={cfg.showProgressBar}
          onChange={(e) => setConfig({ showProgressBar: e.target.checked })}
        />
      </label>
    </div>
  );
}
