import type { ImageLike } from '@core/types.ts';

/** Cache immagini per la preview. Le immagini remote passano SEMPRE dal proxy
 *  del backend: senza header CORS il canvas si "sporca" e l'export visuale salta. */

const ready = new Map<string, HTMLImageElement>();
const loading = new Set<string>();
const failed = new Set<string>();
const listeners = new Set<() => void>();
// Snapshot stabile per useSyncExternalStore: stessa reference finché non cambia.
let failedSnapshot: string[] = [];

import { isStandalone } from '../standalone.ts';

export function displayUrl(original: string): string {
  if (original.startsWith('/api/') || original.startsWith('data:') || original.startsWith('blob:')) return original;
  // Senza server (file singolo) si tenta il caricamento diretto: gli host con
  // CORS aperto (es. Wikimedia) funzionano, gli altri cadono sull'iniziale.
  if (isStandalone) return original;
  return `/api/img?url=${encodeURIComponent(original)}`;
}

export function requestImage(original: string): void {
  if (!original || ready.has(original) || loading.has(original) || failed.has(original)) return;
  loading.add(original);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    loading.delete(original);
    ready.set(original, img);
    notify();
  };
  img.onerror = () => {
    loading.delete(original);
    failed.add(original);
    notify();
  };
  img.src = displayUrl(original);
}

/** Riprova un URL fallito (es. dopo una correzione). */
export function retryImage(original: string): void {
  failed.delete(original);
  requestImage(original);
}

export function readyImages(): Map<string, ImageLike> {
  return ready;
}

export function failedImages(): string[] {
  return failedSnapshot;
}

export function isImageReady(original: string): boolean {
  return ready.has(original);
}

/** True finché l'immagine è in caricamento (né pronta né fallita). */
export function isImagePending(original: string): boolean {
  return loading.has(original);
}

export function onImagesChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(): void {
  failedSnapshot = [...failed];
  for (const l of listeners) l();
}
