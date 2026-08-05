import { useEffect, useRef, useState } from 'react';
import { useProject, setConfig } from '../state/project.ts';
import { useExportState, startExport, detectMode } from '../state/exportJob.ts';
import { browserExportSupported } from '../export/browserExport.ts';

interface Preset {
  id: string;
  label: string;
  note: string;
  height: number;
  fps: 30 | 60;
}

const PRESETS: Preset[] = [
  { id: 'tiktok', label: 'TikTok / Reels / Shorts', note: '1080×1920 · 30fps', height: 1920, fps: 30 },
  { id: 'feed', label: 'Feed 4:5', note: '1080×1350 · 30fps', height: 1350, fps: 30 },
  { id: 'square', label: 'Quadrato', note: '1080×1080 · 30fps', height: 1080, fps: 30 },
  { id: 'smooth', label: 'Alta fluidità', note: '1080×1920 · 60fps', height: 1920, fps: 60 },
];

export function ExportScreen() {
  const project = useProject();
  const { mode, jobId, job, browserResult, startError } = useExportState();
  const [exportFrames, setExportFrames] = useState(false);
  const [musicName, setMusicName] = useState<string | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);
  const musicRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void detectMode(); }, []);

  const activePreset = PRESETS.find((p) => p.height === project.config.height && p.fps === project.config.fps);
  const serverMode = mode === 'server';
  const browserOk = browserExportSupported();

  return (
    <div className="screen-body">
      {mode === 'browser' && (
        <div className="banner banner-warn">
          {browserOk ? (
            <p>
              Nessun server collegato: l'export avviene direttamente nel browser.
              Stessa qualità visiva; la musica di sottofondo e i frame per periodo
              richiedono l'app completa in locale (npm run dev).
            </p>
          ) : (
            <p>
              Questo browser non supporta la codifica video. Usa Chrome/Edge recenti,
              Android moderno o iOS 16.4+, oppure l'app completa in locale (npm run dev).
            </p>
          )}
        </div>
      )}

      <div className="field">
        <span>Preset</span>
        <div className="preset-grid">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={'preset-card' + (activePreset?.id === p.id ? ' preset-card-active' : '')}
              onClick={() => setConfig({ height: p.height, fps: p.fps })}
            >
              <strong>{p.label}</strong>
              <small>{p.note}</small>
            </button>
          ))}
        </div>
      </div>

      {serverMode && (
        <label className="field field-toggle">
          <span>Anche i frame PNG per periodo</span>
          <input type="checkbox" className="toggle" checked={exportFrames} onChange={(e) => setExportFrames(e.target.checked)} />
        </label>
      )}

      {serverMode && (
        <div className="field">
          <span>Musica di sottofondo (opzionale)</span>
          <input
            ref={musicRef} type="file" accept="audio/*" hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setMusicError(null);
              try {
                const res = await fetch('/api/upload', {
                  method: 'POST',
                  headers: { 'Content-Type': file.type || 'audio/mpeg' },
                  body: file,
                });
                if (!res.ok) throw new Error();
                const data = (await res.json()) as { id: string };
                setConfig({ bgMusic: data.id });
                setMusicName(file.name);
              } catch {
                setMusicError('Caricamento musica non riuscito. Riprova con un altro file.');
              }
              e.target.value = '';
            }}
          />
          {project.config.bgMusic ? (
            <div className="music-row">
              <span className="music-name">{musicName ?? 'Traccia caricata'}</span>
              <button type="button" className="btn btn-small" onClick={() => { setConfig({ bgMusic: undefined }); setMusicName(null); }}>
                Rimuovi
              </button>
            </div>
          ) : (
            <button type="button" className="btn" onClick={() => musicRef.current?.click()}>Scegli traccia audio</button>
          )}
          {musicError && <small className="hint hint-error">{musicError}</small>}
        </div>
      )}

      <button
        type="button"
        className="btn btn-primary btn-big"
        disabled={mode === null || (mode === 'browser' && !browserOk) || job?.status === 'running'}
        onClick={() => void startExport(project, exportFrames)}
      >
        {mode === null ? 'Preparazione…' : job?.status === 'running' ? 'Esportazione in corso…' : 'Esporta video'}
      </button>

      {startError && <div className="banner" role="alert"><p>{startError}</p></div>}

      {job && (
        <div className="export-status">
          {job.status === 'running' && (
            <>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${Math.round(job.progress * 100)}%` }} />
              </div>
              <p className="hint">{job.phase} · {Math.round(job.progress * 100)}%</p>
            </>
          )}
          {job.status === 'error' && (
            <div className="banner" role="alert">
              <p>Export fallito: {job.error}</p>
            </div>
          )}
          {job.status === 'done' && (
            <div className="export-done">
              <p className="done-title">Video pronto</p>
              <div className="download-list">
                {browserResult ? (
                  <>
                    <a className="btn btn-primary" href={browserResult.videoUrl} download="barrace.mp4">Scarica video (.mp4)</a>
                    <a className="btn" href={browserResult.finalUrl} download="final.png">Frame finale (.png)</a>
                    <a className="btn" href={browserResult.coverUrl} download="cover.png">Cover (.png)</a>
                  </>
                ) : jobId ? (
                  <>
                    <a className="btn btn-primary" href={`/api/render/${jobId}/file`} download>Scarica video (.mp4)</a>
                    <a className="btn" href={`/api/render/${jobId}/asset/final.png`} download>Frame finale (.png)</a>
                    <a className="btn" href={`/api/render/${jobId}/asset/cover.png`} download>Cover (.png)</a>
                    <a className="btn" href={`/api/render/${jobId}/zip`} download>Scarica tutto (.zip)</a>
                  </>
                ) : null}
              </div>
              {job.failedImages && job.failedImages.length > 0 && (
                <p className="hint hint-error">
                  Loghi non caricati nell'export: {job.failedImages.join(', ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
