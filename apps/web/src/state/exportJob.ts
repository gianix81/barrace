import { useSyncExternalStore } from 'react';
import type { Project } from '@core/types.ts';
import { runBrowserExport } from '../export/browserExport.ts';
import { isStandalone } from '../standalone.ts';

/** Stato dell'export a livello modulo: sopravvive al cambio di tab
 *  (il componente si smonta, il job continua). Due pipeline:
 *  - server: MP4 via ffmpeg (qualità piena, musica, frame per periodo)
 *  - browser: WebCodecs, nessun server richiesto (Vercel, file singolo) */

export type ExportMode = 'server' | 'browser';

export interface JobState {
  status: 'running' | 'done' | 'error';
  phase: string;
  progress: number;
  error?: string;
  failedImages?: string[];
}

export interface BrowserResult {
  videoUrl: string;
  finalUrl: string;
  coverUrl: string;
}

export interface ExportState {
  mode: ExportMode | null;   // null = rilevamento in corso
  jobId: string | null;      // solo pipeline server
  job: JobState | null;
  browserResult: BrowserResult | null;
  startError: string | null;
}

let state: ExportState = { mode: null, jobId: null, job: null, browserResult: null, startError: null };
let source: EventSource | null = null;
let detecting: Promise<ExportMode> | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<ExportState>): void {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

export function subscribeExport(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getExportState(): ExportState {
  return state;
}

export function useExportState(): ExportState {
  return useSyncExternalStore(subscribeExport, getExportState);
}

/** Server disponibile → 'server', altrimenti 'browser'. ?export=web forza il browser. */
export function detectMode(): Promise<ExportMode> {
  if (state.mode) return Promise.resolve(state.mode);
  if (detecting) return detecting;
  detecting = (async (): Promise<ExportMode> => {
    let mode: ExportMode = 'browser';
    const forced = new URLSearchParams(location.search).get('export') === 'web';
    if (!forced && !isStandalone) {
      try {
        const res = await fetch('/api/health', { signal: AbortSignal.timeout(2500) });
        if (res.ok) mode = 'server';
      } catch { /* nessun server: pipeline browser */ }
    }
    set({ mode });
    return mode;
  })();
  return detecting;
}

function revokeBrowserResult(): void {
  const r = state.browserResult;
  if (r) {
    URL.revokeObjectURL(r.videoUrl);
    URL.revokeObjectURL(r.finalUrl);
    URL.revokeObjectURL(r.coverUrl);
  }
}

export async function startExport(project: Project, exportFrames: boolean): Promise<void> {
  const mode = await detectMode();
  source?.close();
  revokeBrowserResult();
  set({ jobId: null, job: null, browserResult: null, startError: null });

  if (mode === 'browser') {
    set({ job: { status: 'running', phase: 'codifica nel browser', progress: 0 } });
    try {
      const result = await runBrowserExport(project, (p) => {
        set({ job: { status: 'running', phase: 'codifica nel browser', progress: p } });
      });
      set({
        job: { status: 'done', phase: 'fatto', progress: 1 },
        browserResult: {
          videoUrl: URL.createObjectURL(result.video),
          finalUrl: URL.createObjectURL(result.finalPng),
          coverUrl: URL.createObjectURL(result.coverPng),
        },
      });
      navigator.vibrate?.(10);
    } catch (err) {
      set({ job: { status: 'error', phase: 'errore', progress: 0, error: (err as Error).message } });
    }
    return;
  }

  try {
    const res = await fetch('/api/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, exportFrames }),
    });
    const data = (await res.json()) as { jobId?: string; error?: string };
    if (!res.ok || !data.jobId) {
      set({ startError: data.error ?? 'Il server non risponde. Verifica che sia avviato (npm run dev).' });
      return;
    }
    set({ jobId: data.jobId, job: { status: 'running', phase: 'preparazione', progress: 0 } });
    source = new EventSource(`/api/render/${data.jobId}/events`);
    source.onmessage = (ev) => {
      const job = JSON.parse(ev.data) as JobState;
      const wasRunning = state.job?.status === 'running';
      set({ job });
      if (job.status !== 'running') {
        source?.close();
        source = null;
        if (job.status === 'done' && wasRunning) navigator.vibrate?.(10);
      }
    };
    source.onerror = () => { /* connessione persa: resta l'ultimo stato ricevuto */ };
  } catch {
    set({ startError: 'Il server non risponde. Verifica che sia avviato (npm run dev).' });
  }
}
