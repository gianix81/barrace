import Papa from 'papaparse';
import type { Entity } from '@core/types.ts';
import { uid } from '../state/project.ts';

export interface ParsedDataset {
  periods: string[];
  entities: Entity[];
  /** Da righe "# titolo:" / "# metrica:" / "# fonti:" nel CSV: portano il
   *  contesto dentro il file, su qualunque dispositivo si incolli. */
  title?: string;
  subtitle?: string;
  sources?: string;
}

export type CsvResult =
  | { ok: true; dataset: ParsedDataset; warnings: string[] }
  | { ok: false; errors: string[] };

/** Estrae il blocco CSV da una risposta LLM incollata per intero:
 *  code fence ```csv, testo prima dell'intestazione, note e fonti dopo i dati. */
export function extractCsv(text: string): string {
  const fence = text.match(/```[a-z]*\s*\r?\n([\s\S]*?)```/i);
  const body = fence ? fence[1] : text;
  const lines = body.split(/\r?\n/);
  // Il blocco inizia alle righe meta "# …" oppure all'intestazione name,…
  let start = lines.findIndex((l) => /^\s*#/.test(l));
  const headerAt = lines.findIndex((l) => /^\s*"?name"?\s*[,;]/i.test(l));
  if (start < 0 || (headerAt >= 0 && headerAt < start)) start = headerAt;
  if (start < 0) return body.trim();
  const out: string[] = [];
  for (let i = start; i < lines.length; i++) {
    if (!lines[i].trim()) break; // riga vuota = fine dei dati, dopo ci sono le note
    out.push(lines[i]);
  }
  return out.join('\n');
}

/** Consuma le righe meta iniziali "# titolo: …" / "# metrica: …" / "# fonti: …". */
function extractMeta(text: string): { csv: string; title?: string; subtitle?: string; sources?: string } {
  const lines = text.split(/\r?\n/);
  let title: string | undefined;
  let subtitle: string | undefined;
  let sources: string | undefined;
  let i = 0;
  for (; i < lines.length; i++) {
    const m = lines[i].match(/^\s*#\s*([^:]+):\s*(.+)$/);
    if (!m) break;
    const key = m[1].trim().toLowerCase();
    if (key === 'titolo' || key === 'title') title = m[2].trim();
    else if (key === 'metrica' || key === 'metric' || key === 'sottotitolo') subtitle = m[2].trim();
    else if (key === 'fonti' || key === 'fonte' || key === 'sources' || key === 'source') sources = m[2].trim();
  }
  return { csv: lines.slice(i).join('\n'), title, subtitle, sources };
}

/** Parsing numerico robusto: separatori delle migliaia (. , spazi), decimali
 *  italiani (1,5) e inglesi (1.5), suffissi k/M/Mln/Mrd/B.
 *  Cella vuota → null (non 0). */
export function parseNumberCell(raw: string): { value: number | null } | { error: true } {
  const s = raw.trim();
  if (!s) return { value: null };
  let t = s.replace(/[\s  ']/g, '').replace(/[€$%]/g, '');
  // Suffissi di scala che gli LLM usano spesso nonostante le istruzioni
  let mult = 1;
  const suffix = t.match(/^(.*\d)(mrd|mld|mln|k|m|b)$/i);
  if (suffix) {
    const suf = suffix[2].toLowerCase();
    mult = suf === 'k' ? 1e3 : suf === 'm' || suf === 'mln' ? 1e6 : 1e9;
    t = suffix[1];
  }
  const hasDot = t.includes('.');
  const hasComma = t.includes(',');
  if (hasDot && hasComma) {
    // L'ultimo dei due è il decimale.
    const decSep = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
    const thouSep = decSep === '.' ? ',' : '.';
    t = t.split(thouSep).join('');
    if (decSep === ',') t = t.replace(',', '.');
  } else if (hasComma) {
    const parts = t.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) t = parts.join('');
    else t = t.replace(',', '.');
  } else if (hasDot) {
    const parts = t.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) t = parts.join('');
  }
  const n = Number(t);
  return Number.isFinite(n) ? { value: n * mult } : { error: true };
}

// Particelle che in italiano restano minuscole dentro un nome proprio.
const LOWERCASE_PARTICLES = new Set([
  'di', 'da', 'del', 'della', 'dei', 'degli', 'delle', 'dello', 'd', 'de',
  'e', 'ed', 'a', 'al', 'alla', 'in', 'la', 'il', 'lo', 'le', 'i', 'gli',
  'un', 'una', 'tra', 'fra', 'su', 'sul', 'sulla', 'per', 'the', 'of', 'and',
  // forme elise (seguite da apostrofo)
  'l', 'dell', 'all', 'nell', 'sull',
]);

/** "parco di capodimonte" → "Parco di Capodimonte",
 *  "castel dell'ovo" → "Castel dell'Ovo". Interviene SOLO se il nome è
 *  tutto minuscolo: "ChatGPT" o "iPhone" restano com'erano. */
export function normalizeName(raw: string): string {
  const name = raw.trim();
  if (!name || name !== name.toLowerCase()) return name;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return name
    .split(/\s+/)
    .map((word, i) => {
      // Con apostrofo: dell'ovo → dell'Ovo, l'aquila → L'Aquila, sant'agata → Sant'Agata
      const apos = word.match(/^([a-z]+)(['’])(.+)$/);
      if (apos) {
        const particle = LOWERCASE_PARTICLES.has(apos[1]) && i > 0;
        return (particle ? apos[1] : cap(apos[1])) + apos[2] + cap(apos[3]);
      }
      if (i > 0 && LOWERCASE_PARTICLES.has(word)) return word;
      return cap(word);
    })
    .join(' ');
}

function findCol(headers: string[], name: string): number {
  return headers.findIndex((h) => h.trim().toLowerCase() === name);
}

/** Auto-detect: colonne letterali `period` e `value` → long; altrimenti → wide. */
export function parseCsvText(text: string): CsvResult {
  const meta = extractMeta(extractCsv(text.trim()));
  const res = Papa.parse<string[]>(meta.csv, { skipEmptyLines: 'greedy' });
  const errors: string[] = [];
  for (const e of res.errors) {
    errors.push(`Riga ${e.row != null ? e.row + 1 : '?'}: ${e.message}`);
  }
  const rows = res.data;
  if (rows.length < 2) {
    errors.push('Il CSV deve avere una riga di intestazione e almeno una riga di dati.');
  }
  if (errors.length) return { ok: false, errors };

  const header = rows[0].map((h) => h.trim());
  const isLong = findCol(header, 'period') >= 0 && findCol(header, 'value') >= 0;
  const result = isLong ? parseLong(header, rows) : parseWide(header, rows);
  if (result.ok && (meta.title || meta.subtitle || meta.sources)) {
    return {
      ...result,
      dataset: { ...result.dataset, title: meta.title, subtitle: meta.subtitle, sources: meta.sources },
    };
  }
  return result;
}

function parseWide(header: string[], rows: string[][]): CsvResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nameCol = findCol(header, 'name');
  if (nameCol < 0) {
    return { ok: false, errors: ['Manca la colonna "name". Formato wide: name,image,color,periodo1,periodo2,…'] };
  }
  const imageCol = findCol(header, 'image');
  const colorCol = findCol(header, 'color');
  const special = new Set([nameCol, imageCol, colorCol].filter((i) => i >= 0));
  const periodCols = header.map((_, i) => i).filter((i) => !special.has(i) && header[i] !== '');
  if (periodCols.length === 0) {
    return { ok: false, errors: ['Nessuna colonna di periodo trovata dopo name/image/color.'] };
  }
  const periods = periodCols.map((i) => header[i]);

  const entities: Entity[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.length < 2) continue; // riga di commento o testo spurio, non dati
    const name = (row[nameCol] ?? '').trim();
    if (!name) continue;
    const values: (number | null)[] = [];
    for (const [pi, ci] of periodCols.entries()) {
      const parsed = parseNumberCell(row[ci] ?? '');
      if ('error' in parsed) {
        errors.push(`Colonna "${periods[pi]}" non numerica alla riga ${r + 1}. Correggi il valore o rimuovi la colonna.`);
        values.push(null);
      } else {
        values.push(parsed.value);
      }
    }
    entities.push({
      id: uid(),
      name: normalizeName(name),
      imageUrl: imageCol >= 0 ? (row[imageCol] ?? '').trim() || undefined : undefined,
      color: colorCol >= 0 ? (row[colorCol] ?? '').trim() : '',
      values,
    });
  }
  if (entities.length === 0) errors.push('Nessuna voce valida trovata nel CSV.');
  if (errors.length) return { ok: false, errors };

  for (const e of entities) {
    if (e.values.every((v) => v == null)) warnings.push(`"${e.name}" non ha nessun valore: non comparirà nel grafico.`);
  }
  return { ok: true, dataset: { periods, entities }, warnings };
}

function parseLong(header: string[], rows: string[][]): CsvResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const nameCol = findCol(header, 'name');
  const periodCol = findCol(header, 'period');
  const valueCol = findCol(header, 'value');
  const imageCol = findCol(header, 'image');
  const colorCol = findCol(header, 'color');
  if (nameCol < 0) return { ok: false, errors: ['Manca la colonna "name". Formato long: name,period,value'] };

  const periods: string[] = [];
  const periodIndex = new Map<string, number>();
  interface Acc { image?: string; color?: string; values: Map<number, number | null> }
  const acc = new Map<string, Acc>();
  const order: string[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const name = (row[nameCol] ?? '').trim();
    const period = (row[periodCol] ?? '').trim();
    if (!name || !period) continue;
    if (!periodIndex.has(period)) {
      periodIndex.set(period, periods.length);
      periods.push(period);
    }
    if (!acc.has(name)) {
      acc.set(name, { values: new Map() });
      order.push(name);
    }
    const a = acc.get(name)!;
    // image e color: primo valore non vuoto trovato per quell'entità
    if (imageCol >= 0 && !a.image) a.image = (row[imageCol] ?? '').trim() || undefined;
    if (colorCol >= 0 && !a.color) a.color = (row[colorCol] ?? '').trim() || undefined;
    const parsed = parseNumberCell(row[valueCol] ?? '');
    if ('error' in parsed) {
      errors.push(`Colonna "value" non numerica alla riga ${r + 1}. Correggi il valore o rimuovi la riga.`);
    } else {
      a.values.set(periodIndex.get(period)!, parsed.value);
    }
  }
  if (order.length === 0) errors.push('Nessuna voce valida trovata nel CSV.');
  if (errors.length) return { ok: false, errors };

  const entities: Entity[] = order.map((name) => {
    const a = acc.get(name)!;
    return {
      id: uid(),
      name: normalizeName(name),
      imageUrl: a.image,
      color: a.color ?? '',
      values: periods.map((_, i) => a.values.get(i) ?? null),
    };
  });
  for (const e of entities) {
    if (e.values.every((v) => v == null)) warnings.push(`"${e.name}" non ha nessun valore: non comparirà nel grafico.`);
  }
  return { ok: true, dataset: { periods, entities }, warnings };
}
