export interface Entity {
  id: string;
  name: string;
  imageUrl?: string;   // logo/foto, anche URL remoto o blob caricato (/api/img/blob/<id>)
  color: string;       // hex; stringa vuota = assegna in automatico
  values: (number | null)[];   // stessa lunghezza di periods; null = non presente
}

export type ThemeName = 'midnight' | 'paper' | 'signal';

export interface RaceConfig {
  width: 1080;
  height: number;              // 1920 (9:16) | 1350 (4:5) | 1080 (1:1)
  fps: 30 | 60;
  secondsPerPeriod: number;    // default 0.6
  holdLastSeconds: number;     // default 2.5
  topN: number;                // barre visibili, default 10
  valueFormat: 'plain' | 'compact' | 'currency' | 'percent';
  valueSuffix?: string;
  dateFormat: 'raw' | 'monthYear' | 'year';
  theme: ThemeName;
  watermark?: string;
  showProgressBar: boolean;
  bgMusic?: string;            // id blob o path lato server
}

export interface Project {
  title: string;
  subtitle?: string;
  /** Fonti dei dati, mostrate in piccolo in calce al grafico. */
  sources?: string;
  periods: string[];
  entities: Entity[];
  config: RaceConfig;
}

export interface BarState {
  id: string;
  name: string;
  color: string;
  imageUrl?: string;
  value: number;      // valore interpolato (per il contatore)
  slot: number;       // posizione verticale interpolata, 0 = prima barra
  opacity: number;    // per entrate/uscite
}

export interface FrameState {
  bars: BarState[];   // già filtrate, ordinate per slot crescente
  maxValue: number;   // per la scala X, interpolato
  periodLabel: string;
  periodProgress: number;  // 0..1 sul totale, per la progress bar
}

/** Sottoinsieme di CanvasRenderingContext2D usato dal renderer: compatibile
 *  sia con il canvas del browser sia con @napi-rs/canvas. */
export interface GradientLike {
  addColorStop(offset: number, color: string): void;
}

export interface ImageLike {
  width: number;
  height: number;
}

export interface CanvasLike {
  save(): void;
  restore(): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): GradientLike;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): GradientLike;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  drawImage(img: ImageLike, dx: number, dy: number, dw: number, dh: number): void;
  fillStyle: unknown;
  strokeStyle: unknown;
  font: string;
  textAlign: string;
  textBaseline: string;
  globalAlpha: number;
  lineWidth: number;
}

export interface RenderDeps {
  ctx: CanvasLike;                  // CanvasRenderingContext2D o equivalente napi-rs
  images: Map<string, ImageLike>;   // già caricate e pronte, chiave = imageUrl originale
  fonts: { display: string; body: string; mono: string };
}

export interface RenderOptions {
  /** Modalità copertina: titolo ingrandito, etichetta periodo sostituita dall'intervallo completo. */
  cover?: { rangeLabel: string };
}
