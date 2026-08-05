import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import type { Project } from '../../../packages/core/src/types.ts';
import { runRenderJob, type RenderProgress } from './render.ts';
import { registerImageRoutes, OUT_DIR } from './images.ts';
import { buildZip, type ZipEntry } from './zip.ts';

// Variabile dedicata: un generico PORT arriva spesso dall'ambiente ed entrerebbe
// in conflitto con la porta di Vite.
const PORT = Number(process.env.BARRACE_PORT ?? 8787);

interface Job {
  id: string;
  dir: string;
  status: 'running' | 'done' | 'error';
  phase: RenderProgress['phase'];
  progress: number;
  error?: string;
  files?: string[];
  failedImages?: string[];
  listeners: Set<(ev: object) => void>;
}

const jobs = new Map<string, Job>();

function emit(job: Job): void {
  const ev = {
    status: job.status,
    phase: job.phase,
    progress: job.progress,
    error: job.error,
    files: job.files,
    failedImages: job.failedImages,
  };
  for (const l of job.listeners) l(ev);
}

const app = express();
app.use(express.json({ limit: '30mb' }));

registerImageRoutes(app);

app.post('/api/render', (req: Request, res: Response) => {
  const { project, exportFrames } = (req.body ?? {}) as { project?: Project; exportFrames?: boolean };
  if (!project || !Array.isArray(project.periods) || !Array.isArray(project.entities) || !project.config) {
    res.status(400).json({ error: 'Progetto mancante o incompleto' });
    return;
  }
  if (project.periods.length === 0 || project.entities.length === 0) {
    res.status(400).json({ error: 'Servono almeno un periodo e una voce per esportare' });
    return;
  }
  const id = Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
  const dir = path.join(OUT_DIR, id);
  const job: Job = { id, dir, status: 'running', phase: 'preparazione', progress: 0, listeners: new Set() };
  jobs.set(id, job);

  runRenderJob(project, dir, (p) => {
    job.phase = p.phase;
    job.progress = p.progress;
    emit(job);
  }, { exportFrames: !!exportFrames })
    .then((out) => {
      job.status = 'done';
      job.progress = 1;
      job.files = out.files;
      job.failedImages = out.failedImages;
      emit(job);
    })
    .catch((err: Error) => {
      job.status = 'error';
      job.error = err.message;
      emit(job);
      console.error(`[render ${id}]`, err);
    });

  res.json({ jobId: id });
});

function getJob(req: Request, res: Response): Job | null {
  const job = jobs.get(String(req.params.jobId));
  if (!job) {
    res.status(404).json({ error: 'Job non trovato' });
    return null;
  }
  return job;
}

app.get('/api/render/:jobId/events', (req: Request, res: Response) => {
  const job = getJob(req, res);
  if (!job) return;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  const send = (ev: object) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
  send({ status: job.status, phase: job.phase, progress: job.progress, error: job.error, files: job.files, failedImages: job.failedImages });
  job.listeners.add(send);
  req.on('close', () => job.listeners.delete(send));
});

app.get('/api/render/:jobId/file', (req: Request, res: Response) => {
  const job = getJob(req, res);
  if (!job) return;
  const file = path.join(job.dir, 'video.mp4');
  if (!fs.existsSync(file)) { res.status(404).json({ error: 'Video non ancora pronto' }); return; }
  res.download(file, 'barrace.mp4');
});

app.get('/api/render/:jobId/asset/:name', (req: Request, res: Response) => {
  const job = getJob(req, res);
  if (!job) return;
  const name = String(req.params.name);
  // whitelist: solo file generati dal job, nessun path traversal
  const ok = ['final.png', 'cover.png', 'project.json'].includes(name) || /^frame-\d{4}\.png$/.test(name);
  const file = ['final.png', 'cover.png', 'project.json'].includes(name)
    ? path.join(job.dir, name)
    : path.join(job.dir, 'frames', name);
  if (!ok || !fs.existsSync(file)) { res.status(404).json({ error: 'File non trovato' }); return; }
  res.download(file, name);
});

app.get('/api/render/:jobId/zip', (req: Request, res: Response) => {
  const job = getJob(req, res);
  if (!job) return;
  if (job.status !== 'done' || !job.files) { res.status(409).json({ error: 'Job non ancora completato' }); return; }
  const entries: ZipEntry[] = [];
  for (const rel of job.files) {
    const file = path.join(job.dir, rel);
    if (fs.existsSync(file)) entries.push({ name: rel.replace(/\\/g, '/'), data: fs.readFileSync(file) });
  }
  const zip = buildZip(entries);
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="barrace.zip"' });
  res.send(zip);
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`BarRace server su http://localhost:${PORT}`);
});
