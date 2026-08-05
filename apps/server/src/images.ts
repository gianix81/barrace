import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { loadImage, type Image } from '@napi-rs/canvas';
import type { Express, Request, Response } from 'express';
import express from 'express';
import type { Project } from '../../../packages/core/src/types.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const OUT_DIR = path.resolve(here, '../out');
export const BLOB_DIR = path.join(OUT_DIR, 'blobs');
const CACHE_DIR = path.join(OUT_DIR, 'cache');

const MAX_BYTES = 5 * 1024 * 1024;
const CACHE_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

for (const dir of [OUT_DIR, BLOB_DIR, CACHE_DIR]) fs.mkdirSync(dir, { recursive: true });

const sha1 = (s: string | Buffer) => crypto.createHash('sha1').update(s).digest('hex');

// ---------------------------------------------------------------- SSRF guard

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  const low = ip.toLowerCase();
  if (low === '::1' || low === '::') return true;
  if (low.startsWith('fc') || low.startsWith('fd')) return true;   // ULA
  if (low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true; // link-local
  if (low.startsWith('::ffff:')) return isPrivateIp(low.slice(7)); // IPv4-mapped
  return false;
}

async function assertSafeUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`URL non valido: ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`Protocollo non consentito: ${url.protocol}`);
  }
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) {
    throw new Error(`Host non consentito: ${host}`);
  }
  const ip = net.isIP(host) ? host : (await dns.lookup(host)).address;
  if (isPrivateIp(ip)) throw new Error(`Indirizzo privato non consentito: ${host}`);
  return url;
}

// ------------------------------------------------------------- fetch + cache

export interface FetchedImage {
  buf: Buffer;
  mime: string;
}

/** Gli LLM inventano percorsi hash upload.wikimedia.org: se l'URL fallisce,
 *  si ritenta con Special:FilePath sul nome file (risolve per nome, senza hash). */
function wikimediaRescueUrl(rawUrl: string): string | null {
  const m = rawUrl.match(/^https?:\/\/upload\.wikimedia\.org\/wikipedia\/[^/]+\/(?:thumb\/)?(?:[0-9a-f]\/[0-9a-f]{2}\/)?([^/?#]+)/i);
  if (!m) return null;
  // width=640: thumbnail sotto il limite di 5MB, più che sufficiente per il logo
  try {
    return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(decodeURIComponent(m[1])) + '?width=640';
  } catch {
    return 'https://commons.wikimedia.org/wiki/Special:FilePath/' + m[1] + '?width=640';
  }
}

/** Scarica un'immagine remota con timeout, limite 5MB, MIME image/*,
 *  redirect controllati hop-per-hop e cache su disco per hash(url). */
export async function fetchRemoteImage(rawUrl: string, allowRescue = true): Promise<FetchedImage> {
  const key = sha1(rawUrl);
  const binPath = path.join(CACHE_DIR, key + '.bin');
  const metaPath = path.join(CACHE_DIR, key + '.json');
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { mime: string; ts: number };
    if (Date.now() - meta.ts < CACHE_TTL_MS) {
      return { buf: fs.readFileSync(binPath), mime: meta.mime };
    }
  } catch { /* cache miss */ }

  try {
    let current = rawUrl;
    for (let hop = 0; hop < 4; hop++) {
      const url = await assertSafeUrl(current);
      const res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { accept: 'image/*,*/*;q=0.5', 'user-agent': 'barrace-studio/1.0' },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error(`Redirect senza Location da ${current}`);
        current = new URL(loc, url).href;
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} per ${current}`);
      const mime = (res.headers.get('content-type') ?? '').split(';')[0].trim();
      if (!mime.startsWith('image/')) throw new Error(`Non è un'immagine (${mime || 'tipo sconosciuto'}): ${current}`);
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > MAX_BYTES) throw new Error(`Immagine oltre 5MB: ${current}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new Error(`Immagine oltre 5MB: ${current}`);
      fs.writeFileSync(binPath, buf);
      fs.writeFileSync(metaPath, JSON.stringify({ mime, ts: Date.now() }));
      return { buf, mime };
    }
    throw new Error(`Troppi redirect per ${rawUrl}`);
  } catch (err) {
    const rescue = allowRescue ? wikimediaRescueUrl(rawUrl) : null;
    if (rescue && rescue !== rawUrl) return fetchRemoteImage(rescue, false);
    throw err;
  }
}

// ------------------------------------------------------------------- blobs

export function saveBlob(buf: Buffer, mime: string): string {
  const id = sha1(buf);
  fs.writeFileSync(path.join(BLOB_DIR, id), buf);
  fs.writeFileSync(path.join(BLOB_DIR, id + '.json'), JSON.stringify({ mime }));
  return id;
}

export function readBlob(id: string): FetchedImage | null {
  if (!/^[0-9a-f]{40}$/.test(id)) return null;
  try {
    const buf = fs.readFileSync(path.join(BLOB_DIR, id));
    const { mime } = JSON.parse(fs.readFileSync(path.join(BLOB_DIR, id + '.json'), 'utf8')) as { mime: string };
    return { buf, mime };
  } catch {
    return null;
  }
}

// --------------------------------------------------- risoluzione per export

/** Risolve un imageUrl del progetto (remoto, proxy o blob) in un Buffer. */
async function resolveImage(imageUrl: string): Promise<FetchedImage> {
  const blobMatch = imageUrl.match(/^\/api\/img\/blob\/([0-9a-f]{40})$/);
  if (blobMatch) {
    const blob = readBlob(blobMatch[1]);
    if (!blob) throw new Error(`Blob non trovato: ${blobMatch[1]}`);
    return blob;
  }
  const proxyMatch = imageUrl.match(/^\/api\/img\?url=(.+)$/);
  const target = proxyMatch ? decodeURIComponent(proxyMatch[1]) : imageUrl;
  return fetchRemoteImage(target);
}

export interface PreloadResult {
  images: Map<string, Image>;
  failed: string[];
}

/** Carica tutte le immagini del progetto PRIMA del ciclo di render.
 *  Un'immagine che fallisce non interrompe l'export: fallback all'iniziale. */
export async function preloadImages(project: Project): Promise<PreloadResult> {
  const urls = [...new Set(project.entities.map((e) => e.imageUrl).filter((u): u is string => !!u))];
  const images = new Map<string, Image>();
  const failed: string[] = [];
  await Promise.all(urls.map(async (u) => {
    try {
      const { buf } = await resolveImage(u);
      images.set(u, await loadImage(buf));
    } catch {
      failed.push(u);
    }
  }));
  return { images, failed };
}

// ------------------------------------------------------------------- routes

export function registerImageRoutes(app: Express): void {
  // Proxy CORS per i loghi remoti: il canvas del browser resta leggibile.
  app.get('/api/img', async (req: Request, res: Response) => {
    const url = String(req.query.url ?? '');
    if (!url) { res.status(400).json({ error: 'Parametro url mancante' }); return; }
    try {
      const { buf, mime } = await fetchRemoteImage(url);
      res.set({
        'Content-Type': mime,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      });
      res.send(buf);
    } catch (err) {
      res.status(422).json({ error: (err as Error).message });
    }
  });

  app.get('/api/img/blob/:id', (req: Request, res: Response) => {
    const blob = readBlob(String(req.params.id));
    if (!blob) { res.status(404).json({ error: 'Blob non trovato' }); return; }
    res.set({
      'Content-Type': blob.mime,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=86400',
    });
    res.send(blob.buf);
  });

  // Upload diretto dal telefono (immagini) o musica di sottofondo (audio).
  app.post(
    '/api/upload',
    express.raw({ type: ['image/*', 'audio/*'], limit: '20mb' }),
    (req: Request, res: Response) => {
      const mime = (req.headers['content-type'] ?? '').split(';')[0].trim();
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Corpo vuoto o tipo non supportato (servono image/* o audio/*)' });
        return;
      }
      const id = saveBlob(req.body, mime);
      res.json({ id, url: `/api/img/blob/${id}`, mime });
    },
  );
}
