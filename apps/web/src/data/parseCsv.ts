import Papa from 'papaparse';
import type { Entity } from '@core/types.ts';
import { uid } from '../state/project.ts';

export interface ParsedDataset {
  periods: string[];
  entities: Entity[];
}

export type CsvResult =
  | { ok: true; dataset: ParsedDataset; warnings: string[] }
  | { ok: false; errors: string[] };

/** Parsing numerico robusto: separatori delle migliaia (. , spazi), decimali
 *  italiani (1,5) e inglesi (1.5). Cella vuota → null (non 0). */
export function parseNumberCell(raw: string): { value: number | null } | { error: true } {
  const s = raw.trim();
  if (!s) return { value: null };
  let t = s.replace(/[\s  ']/g, '').replace(/[€$%]/g, '');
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
  return Number.isFinite(n) ? { value: n } : { error: true };
}

function findCol(headers: string[], name: string): number {
  return headers.findIndex((h) => h.trim().toLowerCase() === name);
}

/** Auto-detect: colonne letterali `period` e `value` → long; altrimenti → wide. */
export function parseCsvText(text: string): CsvResult {
  const res = Papa.parse<string[]>(text.trim(), { skipEmptyLines: 'greedy' });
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
  return isLong ? parseLong(header, rows) : parseWide(header, rows);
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
      name,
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
      name,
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
