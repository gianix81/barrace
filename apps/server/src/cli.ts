/** Render da riga di comando, senza UI:
 *  npm run render -- --project ./esempi/ai-sites.json --preset tiktok [--out dir] [--frames] */
import path from 'node:path';
import fs from 'node:fs';
import type { Project } from '../../../packages/core/src/types.ts';
import { runRenderJob } from './render.ts';
import { OUT_DIR } from './images.ts';

const PRESETS: Record<string, { height: number; fps: 30 | 60 }> = {
  tiktok: { height: 1920, fps: 30 },
  feed: { height: 1350, fps: 30 },
  square: { height: 1080, fps: 30 },
  smooth: { height: 1920, fps: 60 },
};

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const projectPath = arg('project');
if (!projectPath) {
  console.error('Uso: npm run render -- --project <file.json> [--preset tiktok|feed|square|smooth] [--out dir] [--frames]');
  process.exit(1);
}

const project = JSON.parse(fs.readFileSync(projectPath, 'utf8')) as Project;
const presetName = arg('preset');
if (presetName) {
  const preset = PRESETS[presetName];
  if (!preset) {
    console.error(`Preset sconosciuto: ${presetName}. Disponibili: ${Object.keys(PRESETS).join(', ')}`);
    process.exit(1);
  }
  project.config = { ...project.config, ...preset };
}

const outDir = arg('out') ?? path.join(OUT_DIR, 'cli-' + new Date().toISOString().replace(/[:.]/g, '-'));
const exportFrames = process.argv.includes('--frames');

const started = Date.now();
runRenderJob(project, outDir, (p) => {
  process.stdout.write(`\r${p.phase} ${(p.progress * 100).toFixed(0)}%   `);
}, { exportFrames })
  .then((out) => {
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`\nFatto in ${secs}s → ${outDir}`);
    for (const f of out.files) console.log('  ' + f);
    if (out.failedImages.length) console.log('Immagini non caricate: ' + out.failedImages.join(', '));
  })
  .catch((err: Error) => {
    console.error('\nExport fallito: ' + err.message);
    process.exit(1);
  });
