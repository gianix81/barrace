import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type { Project, RenderDeps } from '@core/types.ts';
import { frameStateAt, totalFrames, periodRangeLabel } from '@core/timeline.ts';
import { renderFrame, LOGICAL_WIDTH } from '@core/renderer.ts';
import { FONTS } from '@core/fonts.ts';
import { readyImages, requestImage, isImagePending } from '../data/imageCache.ts';

/** Export MP4 interamente nel browser via WebCodecs: stesso renderer del core,
 *  quindi stessa parità con la preview. Nessun server richiesto — funziona
 *  anche sull'app deployata come sito statico (Vercel). */

export interface BrowserExportResult {
  video: Blob;
  finalPng: Blob;
  coverPng: Blob;
}

export function browserExportSupported(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

async function pickCodec(width: number, height: number, fps: number, bitrate: number): Promise<string | null> {
  // High 5.1 → High 4.0 → Main → Baseline: il primo supportato vince.
  const candidates = ['avc1.640033', 'avc1.640028', 'avc1.4d0028', 'avc1.42e01f'];
  for (const codec of candidates) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({ codec, width, height, framerate: fps, bitrate });
      if (supported) return codec;
    } catch { /* candidato non valido su questo browser */ }
  }
  return null;
}

async function waitForImages(project: Project, timeoutMs: number): Promise<void> {
  const urls = project.entities.map((e) => e.imageUrl).filter((u): u is string => !!u);
  for (const u of urls) requestImage(u);
  const started = Date.now();
  while (urls.some((u) => isImagePending(u)) && Date.now() - started < timeoutMs) {
    await new Promise((r) => setTimeout(r, 100));
  }
}

function toPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob fallito'))), 'image/png');
  });
}

export async function runBrowserExport(
  project: Project,
  onProgress: (p: number) => void,
): Promise<BrowserExportResult> {
  if (!browserExportSupported()) {
    throw new Error('Questo browser non supporta la codifica video. Servono Chrome/Edge recenti, Android moderno o iOS 16.4+.');
  }
  const width = LOGICAL_WIDTH;
  const { height, fps } = project.config;
  const bitrate = fps === 60 ? 14_000_000 : 10_000_000;

  const codec = await pickCodec(width, height, fps, bitrate);
  if (!codec) {
    throw new Error('Nessun profilo H.264 supportato da questo browser per questa risoluzione.');
  }

  onProgress(0.01);
  await waitForImages(project, 8000);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D non disponibile');
  const deps: RenderDeps = { ctx: ctx as never, images: readyImages(), fonts: FONTS };

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encoderError = e instanceof Error ? e : new Error(String(e)); },
  });
  encoder.configure({ codec, width, height, framerate: fps, bitrate });

  const total = totalFrames(project);
  const frameDuration = Math.round(1_000_000 / fps);
  for (let f = 0; f < total; f++) {
    if (encoderError) throw encoderError;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    renderFrame(deps, project, frameStateAt(project, f));
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round((f * 1_000_000) / fps),
      duration: frameDuration,
    });
    encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
    frame.close();
    // Backpressure: non accumulare frame in coda all'encoder.
    while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    if (f % 10 === 0) {
      onProgress(0.02 + 0.9 * (f / total));
      // Un respiro alla UI: la pagina resta reattiva durante l'export.
      await new Promise((r) => setTimeout(r));
    }
  }
  await encoder.flush();
  if (encoderError) throw encoderError;
  muxer.finalize();
  const video = new Blob([target.buffer], { type: 'video/mp4' });

  // Frame finale e cover, a piena risoluzione, con lo stesso renderer.
  const still = async (cover: boolean): Promise<Blob> => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    renderFrame(
      deps, project, frameStateAt(project, total - 1),
      cover ? { cover: { rangeLabel: periodRangeLabel(project) } } : undefined,
    );
    return toPngBlob(canvas);
  };
  onProgress(0.95);
  const finalPng = await still(false);
  const coverPng = await still(true);
  onProgress(1);

  return { video, finalPng, coverPng };
}
