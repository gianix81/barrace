import { getProject, subscribe, updateEntity } from '../state/project.ts';
import { failedImages, requestImage, onImagesChange } from './imageCache.ts';

/** Salvagente immagini: gli LLM inventano spesso URL Wikimedia inesistenti.
 *  Quando l'immagine di una voce manca o non si carica, cerchiamo da soli
 *  l'immagine della pagina Wikipedia col nome della voce e aggiorniamo il
 *  progetto: così anche l'export usa la stessa immagine (parità garantita). */

const attempted = new Set<string>();
let running = false;
let started = false;

async function wikiImageFor(name: string): Promise<string | null> {
  for (const lang of ['it', 'en']) {
    try {
      const res = await fetch(
        `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.trim())}`,
        { headers: { accept: 'application/json' } },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        thumbnail?: { source?: string };
        originalimage?: { source?: string };
      };
      const src = data.thumbnail?.source ?? data.originalimage?.source;
      if (src) return src;
    } catch { /* rete assente o CORS: si riproverà con la lingua successiva */ }
  }
  return null;
}

async function tick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const failed = new Set(failedImages());
    for (const ent of getProject().entities) {
      const key = `${ent.id}:${ent.name}`;
      if (attempted.has(key)) continue;
      const broken = !!ent.imageUrl && failed.has(ent.imageUrl);
      const missing = !ent.imageUrl;
      if (!broken && !missing) continue;
      if (!ent.name.trim() || /^voce \d+$/i.test(ent.name.trim())) continue;
      attempted.add(key);
      const url = await wikiImageFor(ent.name);
      // La voce potrebbe essere cambiata nel frattempo: ricontrolla.
      const current = getProject().entities.find((e) => e.id === ent.id);
      if (!url || !current || current.name !== ent.name) continue;
      updateEntity(ent.id, { imageUrl: url });
      requestImage(url);
    }
  } finally {
    running = false;
  }
}

/** Da chiamare una volta all'avvio dell'app. */
export function startImageRescue(): void {
  if (started) return;
  started = true;
  subscribe(() => void tick());
  onImagesChange(() => void tick());
  void tick();
}
