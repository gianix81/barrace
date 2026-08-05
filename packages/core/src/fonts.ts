/** Unica fonte di verità per i nomi famiglia, usata da web e server.
 *  I file corrispondenti stanno in packages/core/assets/fonts/. */
export const FONTS = {
  display: 'Space Grotesk',  // titoli, etichetta periodo, valori (tabularità gestita dal renderer)
  body: 'Inter',             // etichette, sottotitoli, watermark
  mono: 'Space Grotesk',
} as const;

export interface FontFile {
  file: string;      // nome file in assets/fonts
  family: string;
  weight: number;
}

export const FONT_FILES: FontFile[] = [
  { file: 'SpaceGrotesk-Regular.ttf', family: FONTS.display, weight: 400 },
  { file: 'SpaceGrotesk-Bold.ttf', family: FONTS.display, weight: 700 },
  { file: 'Inter-Regular.ttf', family: FONTS.body, weight: 400 },
  { file: 'Inter-Bold.ttf', family: FONTS.body, weight: 700 },
];

/** Costruisce la stringa ctx.font in modo identico su entrambi gli host. */
export function fontString(weight: 400 | 700, sizePx: number, family: string): string {
  return `${weight} ${Math.round(sizePx)}px "${family}"`;
}
