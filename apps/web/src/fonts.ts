import sgRegular from '@fonts/SpaceGrotesk-Regular.ttf';
import sgBold from '@fonts/SpaceGrotesk-Bold.ttf';
import interRegular from '@fonts/Inter-Regular.ttf';
import interBold from '@fonts/Inter-Bold.ttf';
import { FONT_FILES } from '@core/fonts.ts';

const SOURCES: Record<string, string> = {
  'SpaceGrotesk-Regular.ttf': sgRegular,
  'SpaceGrotesk-Bold.ttf': sgBold,
  'Inter-Regular.ttf': interRegular,
  'Inter-Bold.ttf': interBold,
};

/** Carica gli stessi identici file font che il server registra con GlobalFonts.
 *  Da attendere PRIMA del primo render: altrimenti la parità preview/export salta. */
export async function loadFonts(): Promise<void> {
  await Promise.all(FONT_FILES.map(async (f) => {
    const url = SOURCES[f.file];
    if (!url) return;
    const face = new FontFace(f.family, `url(${url})`, { weight: String(f.weight) });
    await face.load();
    document.fonts.add(face);
  }));
  await document.fonts.ready;
}
