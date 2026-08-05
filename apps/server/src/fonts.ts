import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GlobalFonts } from '@napi-rs/canvas';
import { FONT_FILES } from '../../../packages/core/src/fonts.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FONTS_DIR = path.resolve(here, '../../../packages/core/assets/fonts');

let registered = false;

/** Registra gli stessi identici file font usati dal browser. Da chiamare all'avvio. */
export function registerFonts(): void {
  if (registered) return;
  registered = true;
  for (const f of FONT_FILES) {
    const p = path.join(FONTS_DIR, f.file);
    if (!fs.existsSync(p)) {
      throw new Error(`Font mancante: ${p}. Esegui il download dei font in packages/core/assets/fonts.`);
    }
    GlobalFonts.registerFromPath(p, f.family);
  }
}
