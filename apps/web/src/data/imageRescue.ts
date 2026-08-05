import { getProject, subscribe, updateEntity } from '../state/project.ts';
import { failedImages, requestImage, onImagesChange } from './imageCache.ts';

/** Salvagente immagini: gli LLM inventano spesso URL Wikimedia inesistenti.
 *  Quando l'immagine di una voce manca o non si carica, cerchiamo da soli
 *  l'immagine della pagina Wikipedia col nome della voce e aggiorniamo il
 *  progetto: così anche l'export usa la stessa immagine (parità garantita). */

const attempted = new Set<string>();
let running = false;
let started = false;

interface WikiSearchPage {
  index?: number;
  thumbnail?: { source?: string };
}

/** Ricerca full-text di Wikipedia (it → en): trova l'articolo giusto anche se
 *  il nome della voce non coincide alla lettera col titolo della pagina. */
async function wikiImageFor(name: string): Promise<string | null> {
  const term = name.trim();
  for (const lang of ['it', 'en']) {
    try {
      const params = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: term,
        gsrlimit: '3',
        gsrnamespace: '0',
        prop: 'pageimages',
        piprop: 'thumbnail',
        pithumbsize: '480',
        format: 'json',
        origin: '*',
      });
      const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params.toString()}`);
      if (!res.ok) continue;
      const data = (await res.json()) as { query?: { pages?: Record<string, WikiSearchPage> } };
      const pages = Object.values(data.query?.pages ?? {})
        .sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
      for (const page of pages) {
        if (page.thumbnail?.source) return page.thumbnail.source;
      }
    } catch { /* rete assente: si riproverà con la lingua successiva */ }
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
