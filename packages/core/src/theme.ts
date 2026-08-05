import type { ThemeName } from './types.ts';

export interface Theme {
  name: ThemeName;
  label: string;
  bgTop: string;
  bgBottom: string;
  text: string;
  /** testo secondario (sottotitolo, watermark) */
  subtext: string;
  /** accento per progress bar e dettagli */
  accent: string;
  /** traccia di fondo dietro le barre, molto tenue */
  track: string;
}

export const THEMES: Record<ThemeName, Theme> = {
  midnight: {
    name: 'midnight',
    label: 'Midnight',
    bgTop: '#0B0F1A',
    bgBottom: '#131A2E',
    text: '#E8ECF5',
    subtext: '#8B94AC',
    accent: '#5B8CFF',
    track: 'rgba(232,236,245,0.06)',
  },
  paper: {
    name: 'paper',
    label: 'Paper',
    bgTop: '#F7F4EE',
    bgBottom: '#EDE8DE',
    text: '#1A1814',
    subtext: '#6E675C',
    accent: '#C25E1E',
    track: 'rgba(26,24,20,0.06)',
  },
  signal: {
    name: 'signal',
    label: 'Signal',
    bgTop: '#08110D',
    bgBottom: '#0F1F17',
    text: '#EAFFF4',
    subtext: '#7FA894',
    accent: '#37E393',
    track: 'rgba(234,255,244,0.06)',
  },
};

export function getTheme(name: ThemeName): Theme {
  return THEMES[name] ?? THEMES.midnight;
}
