import type { Project, FrameState, RenderDeps, RenderOptions, CanvasLike, BarState } from './types.ts';
import { getTheme } from './theme.ts';
import { lighten, hexToRgb } from './color.ts';
import { formatValue } from './format.ts';
import { fontString } from './fonts.ts';

export const LOGICAL_WIDTH = 1080;

const M = 48;               // margine esterno
const HEADER_TOP = 66;
const HEADER_H = 180;       // zona alta riservata
const LABEL_W = 240;        // colonna nomi a sinistra (fino a due righe)
const VALUE_RESERVE = 230;  // spazio a destra per logo sporgente + valore intero

/** roundRect scritto a mano: ctx.roundRect non è garantito su tutti gli host. */
function roundRectPath(ctx: CanvasLike, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasLike, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Cifre tabulari fatte a mano: ogni cifra occupa una cella a larghezza fissa
 *  (la più larga tra 0-9). I font statici di Google hanno cifre proporzionali
 *  di default e il canvas non può attivare la feature OpenType `tnum`: senza
 *  questo, i numeri che salgono "ballano" lateralmente. */
function measureTabular(ctx: CanvasLike, text: string): { width: number; digitW: number } {
  let digitW = 0;
  for (const d of '0123456789') digitW = Math.max(digitW, ctx.measureText(d).width);
  let width = 0;
  for (const ch of text) {
    width += ch >= '0' && ch <= '9' ? digitW : ctx.measureText(ch).width;
  }
  return { width, digitW };
}

/** Disegna testo con cifre in celle fisse. Richiede textAlign = 'left'. */
function fillTabularText(ctx: CanvasLike, text: string, x: number, y: number): void {
  const { digitW } = measureTabular(ctx, text);
  let cx = x;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    if (ch >= '0' && ch <= '9') {
      ctx.fillText(ch, cx + (digitW - w) / 2, y);
      cx += digitW;
    } else {
      ctx.fillText(ch, cx, y);
      cx += w;
    }
  }
}

function textContrastColor(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#14161C' : '#FFFFFF';
}

interface Layout {
  W: number; H: number;
  chartTop: number; chartBottom: number;
  barX: number; trackW: number;
  rowH: number;
  periodSize: number;
}

function computeLayout(project: Project): Layout {
  const W = LOGICAL_WIDTH;
  const H = project.config.height;
  const periodSize = Math.max(64, Math.min(116, H * 0.058));
  const chartTop = HEADER_TOP + HEADER_H;
  const chartBottom = H - (periodSize + 72);
  const barX = M + LABEL_W + 18;
  const trackW = W - barX - M - VALUE_RESERVE;
  const topN = Math.max(1, project.config.topN);
  const rowH = (chartBottom - chartTop) / topN;
  return { W, H, chartTop, chartBottom, barX, trackW, rowH, periodSize };
}

function drawBackground(deps: RenderDeps, layout: Layout, project: Project): void {
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, 0, layout.H);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, layout.W, layout.H);
  // Vignettatura molto leggera
  const vig = ctx.createRadialGradient(
    layout.W / 2, layout.H * 0.45, layout.H * 0.28,
    layout.W / 2, layout.H * 0.5, layout.H * 0.85,
  );
  const edge = theme.name === 'paper' ? 'rgba(60,50,30,0.10)' : 'rgba(0,0,0,0.26)';
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, edge);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, layout.W, layout.H);
  ctx.restore();
}

function drawHeader(deps: RenderDeps, layout: Layout, project: Project, opts?: RenderOptions): void {
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  const maxWidth = layout.W - M * 2;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Titolo: display bold, max 2 righe, auto-shrink.
  const startSize = opts?.cover ? 76 : 58;
  let size = startSize;
  let lines: string[] = [project.title];
  for (; size >= 30; size -= 2) {
    ctx.font = fontString(700, size, deps.fonts.display);
    lines = wrapLines(ctx, project.title, maxWidth);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= maxWidth)) break;
  }
  if (lines.length > 2) lines = lines.slice(0, 2);
  ctx.fillStyle = theme.text;
  let y = HEADER_TOP + size;
  for (const line of lines) {
    ctx.fillText(line, M, y);
    y += size * 1.14;
  }

  if (project.subtitle) {
    ctx.font = fontString(400, 28, deps.fonts.body);
    ctx.fillStyle = theme.subtext;
    ctx.fillText(project.subtitle, M, y + 6);
  }
  ctx.restore();
}

function drawBar(
  deps: RenderDeps, layout: Layout, project: Project, bar: BarState, maxValue: number,
): void {
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  const { barX, trackW, rowH } = layout;

  const barH = rowH * 0.68;
  const y = layout.chartTop + bar.slot * rowH + (rowH - barH) / 2;
  const logoD = rowH * 0.62;
  const logoR = logoD / 2;

  ctx.save();
  ctx.globalAlpha = bar.opacity;

  // Barra
  const width = Math.max(barH * 0.5, trackW * Math.max(0, bar.value) / Math.max(1e-9, maxValue));
  roundRectPath(ctx, barX, y, width, barH, barH * 0.26);
  const grad = ctx.createLinearGradient(barX, 0, barX + width, 0);
  grad.addColorStop(0, bar.color);
  grad.addColorStop(1, lighten(bar.color, 0.12));
  ctx.fillStyle = grad;
  ctx.fill();

  const endX = barX + width;
  const cy = y + barH / 2;

  // Nome, a sinistra della barra: fino a due righe, così i nomi lunghi
  // restano leggibili per intero invece di rimpicciolirsi e troncarsi.
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  let nameSize = Math.max(19, Math.min(29, rowH * 0.21));
  let lines: string[] = [bar.name];
  for (; nameSize >= 17; nameSize -= 1) {
    ctx.font = fontString(700, nameSize, deps.fonts.body);
    lines = wrapLines(ctx, bar.name, LABEL_W);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= LABEL_W)) break;
  }
  if (lines.length > 2) {
    lines = lines.slice(0, 2);
    let last = lines[1];
    while (last.length > 1 && ctx.measureText(last + '…').width > LABEL_W) last = last.slice(0, -1);
    lines[1] = last + '…';
  }
  const nameLineH = nameSize * 1.12;
  const nameY0 = cy - ((lines.length - 1) * nameLineH) / 2;
  ctx.fillStyle = theme.text;
  lines.forEach((l, i) => ctx.fillText(l, barX - 18, nameY0 + i * nameLineH));
  ctx.restore();

  // Logo: cerchio in fondo alla barra
  const img = bar.imageUrl ? deps.images.get(bar.imageUrl) : undefined;
  ctx.save();
  if (img && img.width > 0 && img.height > 0) {
    ctx.beginPath();
    ctx.arc(endX, cy, logoR, 0, Math.PI * 2);
    ctx.clip();
    const scale = logoD / Math.min(img.width, img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, endX - dw / 2, cy - dh / 2, dw, dh);
  } else {
    // Fallback: cerchio pieno con l'iniziale
    ctx.beginPath();
    ctx.arc(endX, cy, logoR, 0, Math.PI * 2);
    ctx.fillStyle = bar.color;
    ctx.fill();
    ctx.font = fontString(700, logoD * 0.44, deps.fonts.display);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textContrastColor(bar.color);
    const initial = Array.from(bar.name.trim())[0]?.toUpperCase() ?? '?';
    ctx.fillText(initial, endX, cy + logoD * 0.03);
  }
  ctx.restore();

  // Bordo del logo, 3px del colore dell'entità
  ctx.save();
  ctx.beginPath();
  ctx.arc(endX, cy, logoR, 0, Math.PI * 2);
  ctx.strokeStyle = bar.color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Valore, subito dopo il logo, cifre tabulari
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const text = formatValue(bar.value, project.config);
  let valueSize = Math.max(22, Math.min(38, rowH * 0.26));
  ctx.font = fontString(700, valueSize, deps.fonts.display);
  const maxValueW = layout.W - (endX + logoR + 14) - 12;
  while (valueSize > 20 && measureTabular(ctx, text).width > maxValueW) {
    valueSize -= 1;
    ctx.font = fontString(700, valueSize, deps.fonts.display);
  }
  ctx.fillStyle = theme.text;
  fillTabularText(ctx, text, endX + logoR + 14, cy);
  ctx.restore();

  ctx.restore();
}

/** Ritorna il bordo sinistro dell'etichetta: le fonti non devono invaderla. */
function drawPeriodLabel(deps: RenderDeps, layout: Layout, project: Project, state: FrameState, opts?: RenderOptions): number {
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  const text = opts?.cover ? opts.cover.rangeLabel : state.periodLabel;
  if (!text) return layout.W - M;
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  let size = layout.periodSize;
  ctx.font = fontString(700, size, deps.fonts.display);
  const maxW = layout.W - M * 2;
  while (size > 34 && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = fontString(700, size, deps.fonts.display);
  }
  const width = ctx.measureText(text).width;
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = theme.text;
  ctx.fillText(text, layout.W - M, layout.H - 44);
  ctx.restore();
  return layout.W - M - width;
}

function drawProgressBar(deps: RenderDeps, layout: Layout, project: Project, state: FrameState): void {
  if (!project.config.showProgressBar) return;
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = theme.text;
  ctx.fillRect(0, layout.H - 4, layout.W, 4);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, layout.H - 4, layout.W * Math.max(0, Math.min(1, state.periodProgress)), 4);
  ctx.restore();
}

function drawWatermark(deps: RenderDeps, layout: Layout, project: Project): void {
  const text = project.config.watermark?.trim();
  if (!text) return;
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.font = fontString(400, 26, deps.fonts.body);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.text;
  // Se ci sono le fonti in calce, il watermark sale sopra di loro.
  ctx.fillText(text, M, layout.H - (project.sources?.trim() ? 86 : 24));
  ctx.restore();
}

function drawSources(deps: RenderDeps, layout: Layout, project: Project, periodLeftEdge: number): void {
  const text = project.sources?.trim();
  if (!text) return;
  const { ctx } = deps;
  const theme = getTheme(project.config.theme);
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.font = fontString(400, 24, deps.fonts.body);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.text;
  const full = /^font[ei]\b/i.test(text) ? text : `Fonti: ${text}`;
  // Fino a due righe, nello spazio reale a sinistra dell'etichetta del periodo.
  const maxW = Math.max(260, Math.min(layout.W * 0.6, periodLeftEdge - M - 28));
  let lines = wrapLines(ctx, full, maxW);
  if (lines.length > 2) {
    lines = lines.slice(0, 2);
    let last = lines[1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1).trimEnd();
    lines[1] = last + '…';
  }
  const lineH = 30;
  const y0 = layout.H - 18 - (lines.length - 1) * lineH;
  lines.forEach((l, i) => ctx.fillText(l, M, y0 + i * lineH));
  ctx.restore();
}

/** Disegna uno stato del grafico sulla tela logica 1080 × config.height.
 *  Chi ospita scala con ctx.setTransform prima di chiamare. */
export function renderFrame(deps: RenderDeps, project: Project, state: FrameState, opts?: RenderOptions): void {
  const layout = computeLayout(project);
  drawBackground(deps, layout, project);
  drawHeader(deps, layout, project, opts);

  // Barre dall'ultima alla prima: le sovrapposizioni nei sorpassi hanno l'ordine giusto.
  for (let k = state.bars.length - 1; k >= 0; k--) {
    drawBar(deps, layout, project, state.bars[k], state.maxValue);
  }

  const periodLeftEdge = drawPeriodLabel(deps, layout, project, state, opts);
  drawProgressBar(deps, layout, project, state);
  drawSources(deps, layout, project, periodLeftEdge);
  // In copertina l'etichetta dell'intervallo occupa tutta la base: niente watermark.
  if (!opts?.cover) drawWatermark(deps, layout, project);
}
