import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createCanvas } from '@napi-rs/canvas';
import ffmpegPath from 'ffmpeg-static';
import type { Project, RenderDeps } from '../../../packages/core/src/types.ts';
import { frameStateAt, totalFrames, framesPerPeriod, periodRangeLabel } from '../../../packages/core/src/timeline.ts';
import { renderFrame } from '../../../packages/core/src/renderer.ts';
import { FONTS } from '../../../packages/core/src/fonts.ts';
import { registerFonts } from './fonts.ts';
import { preloadImages, BLOB_DIR } from './images.ts';

export interface RenderProgress {
  phase: 'preparazione' | 'video' | 'immagini' | 'fatto';
  progress: number; // 0..1 complessivo
}

export interface RenderOutput {
  files: string[];       // path relativi a outDir
  failedImages: string[];
}

function resolveMusicPath(bgMusic: string | undefined): string | null {
  if (!bgMusic) return null;
  if (fs.existsSync(bgMusic)) return bgMusic;
  const blobPath = path.join(BLOB_DIR, bgMusic);
  if (fs.existsSync(blobPath)) return blobPath;
  return null;
}

/** Normalizza il config: dimensioni pari (obbligatorie per yuv420p) e numeri sani. */
function sanitizeProject(project: Project): Project {
  const cfg = { ...project.config };
  cfg.height = Math.max(2, Math.round(cfg.height / 2) * 2);
  cfg.fps = cfg.fps === 60 ? 60 : 30;
  cfg.topN = Math.max(1, Math.min(20, Math.round(cfg.topN || 10)));
  cfg.secondsPerPeriod = Math.min(5, Math.max(0.1, cfg.secondsPerPeriod || 0.6));
  cfg.holdLastSeconds = Math.min(10, Math.max(0, cfg.holdLastSeconds ?? 2.5));
  return { ...project, config: cfg };
}

export async function runRenderJob(
  rawProject: Project,
  outDir: string,
  onProgress: (p: RenderProgress) => void,
  opts: { exportFrames?: boolean } = {},
): Promise<RenderOutput> {
  registerFonts();
  const project = sanitizeProject(rawProject);
  const { width, height, fps } = project.config;

  fs.mkdirSync(outDir, { recursive: true });
  onProgress({ phase: 'preparazione', progress: 0 });

  const { images, failed } = await preloadImages(project);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const deps: RenderDeps = { ctx: ctx as never, images, fonts: FONTS };
  const total = totalFrames(project);

  // ---------------------------------------------------------------- video
  const outPath = path.join(outDir, 'video.mp4');
  const musicPath = resolveMusicPath(project.config.bgMusic);
  const args = [
    '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgba',
    '-s', `${width}x${height}`, '-r', String(fps),
    '-i', 'pipe:0',
    ...(musicPath ? ['-i', musicPath] : []),
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',        // OBBLIGATORIO: senza, iOS e molti player non riproducono
    '-movflags', '+faststart',
    ...(musicPath ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []),
    outPath,
  ];
  if (!ffmpegPath) throw new Error('ffmpeg-static non ha un binario per questa piattaforma');
  const ff = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });

  let stderrTail = '';
  ff.stderr.on('data', (d: Buffer) => {
    stderrTail = (stderrTail + d.toString()).slice(-8192);
  });
  const closed = new Promise<void>((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg è uscito con codice ${code}.\n${stderrTail}`));
    });
  });
  // Evita crash da EPIPE se ffmpeg muore mentre scriviamo: l'errore vero arriva da `closed`.
  ff.stdin.on('error', () => { /* gestito da closed */ });

  for (let f = 0; f < total; f++) {
    const state = frameStateAt(project, f);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    renderFrame(deps, project, state);
    const data = ctx.getImageData(0, 0, width, height).data;
    const buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    // BACKPRESSURE: senza questa attesa, su clip lunghe la RAM esplode.
    if (!ff.stdin.write(buf)) {
      await new Promise<void>((r) => ff.stdin.once('drain', () => r()));
    }
    if (f % 15 === 0) onProgress({ phase: 'video', progress: 0.85 * (f / total) });
  }
  ff.stdin.end();
  await closed;
  onProgress({ phase: 'immagini', progress: 0.86 });

  // ------------------------------------------------- frame e immagini finali
  const files = ['video.mp4'];
  const renderStill = async (frame: number, cover: boolean): Promise<Buffer> => {
    const state = frameStateAt(project, frame);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    renderFrame(deps, project, state, cover ? { cover: { rangeLabel: periodRangeLabel(project) } } : undefined);
    return canvas.encode('png');
  };

  fs.writeFileSync(path.join(outDir, 'final.png'), await renderStill(total - 1, false));
  files.push('final.png');
  fs.writeFileSync(path.join(outDir, 'cover.png'), await renderStill(total - 1, true));
  files.push('cover.png');

  if (opts.exportFrames) {
    const framesDir = path.join(outDir, 'frames');
    fs.mkdirSync(framesDir, { recursive: true });
    const fpp = framesPerPeriod(project.config);
    for (let p = 0; p < project.periods.length; p++) {
      const frame = Math.min(p * fpp, total - 1);
      const name = `frames/frame-${String(p).padStart(4, '0')}.png`;
      fs.writeFileSync(path.join(outDir, name), await renderStill(frame, false));
      files.push(name);
      onProgress({ phase: 'immagini', progress: 0.86 + 0.13 * (p / project.periods.length) });
    }
  }

  fs.writeFileSync(path.join(outDir, 'project.json'), JSON.stringify(project, null, 2));
  files.push('project.json');

  onProgress({ phase: 'fatto', progress: 1 });
  return { files, failedImages: failed };
}
