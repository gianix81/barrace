import { useSyncExternalStore } from 'react';
import type { Project } from '@core/types.ts';

/** Stato dell'export a livello modulo: sopravvive al cambio di tab
 *  (il componente si smonta, il job continua). */

export interface JobState {
  status: 'running' | 'done' | 'error';
  phase: string;
  progress: number;
  error?: string;
  failedImages?: string[];
}

export interface ExportState {
  jobId: string | null;
  job: JobState | null;
  startError: string | null;
}

let state: ExportState = { jobId: null, job: null, startError: null };
let source: EventSource | null = null;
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

export async function startExport(project: Project, exportFrames: boolean): Promise<void> {
  source?.close();
  set({ jobId: null, job: null, startError: null });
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
