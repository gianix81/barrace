// Proxy immagini come funzione serverless Vercel: stesso contratto
// dell'endpoint Express (/api/img?url=…). Serve a caricare i loghi remoti
// con header CORS, così il canvas resta leggibile anche sul sito pubblicato.
import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const low = ip.toLowerCase();
  if (low === '::1' || low === '::') return true;
  if (low.startsWith('fc') || low.startsWith('fd')) return true;
  if (low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true;
  if (low.startsWith('::ffff:')) return isPrivateIp(low.slice(7));
  return false;
}

async function assertSafeUrl(raw) {
  const url = new URL(raw);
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

export default async function handler(req, res) {
  const raw = String(req.query.url ?? '');
  if (!raw) {
    res.status(400).json({ error: 'Parametro url mancante' });
    return;
  }
  try {
    let current = raw;
    for (let hop = 0; hop < 4; hop++) {
      const url = await assertSafeUrl(current);
      const upstream = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { accept: 'image/*,*/*;q=0.5', 'user-agent': 'barrace-studio/1.0' },
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc) throw new Error(`Redirect senza Location da ${current}`);
        current = new URL(loc, url).href;
        continue;
      }
      if (!upstream.ok) throw new Error(`HTTP ${upstream.status} per ${current}`);
      const mime = (upstream.headers.get('content-type') ?? '').split(';')[0].trim();
      if (!mime.startsWith('image/')) throw new Error(`Non è un'immagine (${mime || 'tipo sconosciuto'})`);
      const len = Number(upstream.headers.get('content-length') ?? 0);
      if (len > MAX_BYTES) throw new Error('Immagine oltre 5MB');
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new Error('Immagine oltre 5MB');
      res.setHeader('Content-Type', mime);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
      res.status(200).send(buf);
      return;
    }
    throw new Error('Troppi redirect');
  } catch (err) {
    res.status(422).json({ error: err.message });
  }
}
