/** Costruzione del prompt di ricerca per l'LLM dell'utente.
 *  Obiettivo: fargli produrre ESATTAMENTE il CSV wide che l'app importa,
 *  con intestazioni dei periodi già enumerate (niente ambiguità). */

export type Granularity = 'annuale' | 'trimestrale' | 'mensile' | 'settimanale';

export interface WizardAnswers {
  topic: string;        // argomento della classifica
  metric: string;       // tipo di dati da estrarre
  startYear: number;
  endYear: number;
  granularity: Granularity;
  cumulative: boolean;  // progressivi (cumulativi) vs valori del periodo
  topN: number;
}

export const DEFAULT_ANSWERS: WizardAnswers = {
  topic: '',
  metric: '',
  startYear: new Date().getFullYear() - 5,
  endYear: new Date().getFullYear(),
  granularity: 'annuale',
  cumulative: false,
  topN: 10,
};

/** Enumera le etichette dei periodi: sono le intestazioni del CSV. */
export function buildPeriods(a: Pick<WizardAnswers, 'startYear' | 'endYear' | 'granularity'>): string[] {
  const from = Math.min(a.startYear, a.endYear);
  const to = Math.max(a.startYear, a.endYear);
  const periods: string[] = [];
  for (let y = from; y <= to; y++) {
    switch (a.granularity) {
      case 'annuale':
        periods.push(String(y));
        break;
      case 'trimestrale':
        for (let q = 1; q <= 4; q++) periods.push(`${y}-T${q}`);
        break;
      case 'mensile':
        for (let m = 1; m <= 12; m++) periods.push(`${y}-${String(m).padStart(2, '0')}`);
        break;
      case 'settimanale':
        for (let w = 1; w <= 52; w++) periods.push(`${y}-S${String(w).padStart(2, '0')}`);
        break;
    }
  }
  return periods;
}

const GRANULARITY_LABEL: Record<Granularity, string> = {
  annuale: 'annuale (un valore per anno)',
  trimestrale: 'trimestrale (un valore per trimestre)',
  mensile: 'mensile (un valore per mese)',
  settimanale: 'settimanale (un valore per settimana)',
};

const PERIOD_UNIT: Record<Granularity, string> = {
  annuale: 'anno',
  trimestrale: 'trimestre',
  mensile: 'mese',
  settimanale: 'settimana',
};

export function buildPrompt(a: WizardAnswers): string {
  const periods = buildPeriods(a);
  const header = `name,image,color,${periods.join(',')}`;
  const maxRows = a.topN + 3;
  const unit = PERIOD_UNIT[a.granularity];
  const valueMode = a.cumulative
    ? `PROGRESSIVI (cumulativi): ogni valore è il TOTALE ACCUMULATO dall'inizio della serie fino a quel ${unit} COMPRESO. Per una stessa voce i valori non possono MAI diminuire da un periodo al successivo.
Esempio: se una voce produce 100 nel primo ${unit} e 120 nel secondo, scrivi 100 poi 220.`
    : `DEL PERIODO: ogni valore riguarda SOLO quel ${unit}. NON cumulare i periodi precedenti, NON sommare da inizio serie.
Esempio: se una voce produce 100 nel primo ${unit} e 120 nel secondo, scrivi 100 poi 120.`;

  return `Sei un analista dati meticoloso. Costruisci il dataset per una bar chart race (classifica animata nel tempo) da importare in BarRace Studio.

ARGOMENTO
${a.topic.trim()}

METRICA
${a.metric.trim()} — usa la STESSA unità di misura per tutte le voci e tutti i periodi.

PERIODO E GRANULARITÀ
Dal ${Math.min(a.startYear, a.endYear)} al ${Math.max(a.startYear, a.endYear)}, granularità ${GRANULARITY_LABEL[a.granularity]}: ${periods.length} periodi in totale, dal primo (${periods[0]}) all'ultimo (${periods[periods.length - 1]}).

TIPO DI VALORI
${valueMode}

CLASSIFICA
Il grafico mostra le prime ${a.topN} voci. Includi fino a ${maxRows} voci totali, così chi entra o esce dalla classifica nel corso del tempo è coperto. Scegli le voci più rilevanti sull'intero periodo, non solo sull'ultimo.

REGOLE SUI DATI
1. Usa dati reali e verificabili (report ufficiali, bilanci, fonti di settore). Dove servono stime, rendile coerenti tra loro nel tempo e segnalale DOPO il CSV, mai dentro.
2. Copri OGNI periodo per ogni voce: o un numero o cella vuota. Interpola in modo plausibile solo tra due dati noti della stessa fonte.
3. Se una voce non esiste ancora o non ha dati in un periodo, lascia la cella VUOTA. Non scrivere 0: vuoto = assente, 0 = valore reale.
4. Niente unità miste (es. utenti e download nella stessa colonna) e niente cambi di definizione a metà serie.
5. Nomi con le maiuscole corrette: iniziale maiuscola per nomi propri, città e luoghi (es. "Napoli", "Teatro San Carlo"), mai tutto minuscolo né TUTTO MAIUSCOLO.

IMMAGINI E COLORI
- Colonna image: SOLO se conosci il nome ESATTO di un file esistente su Wikimedia Commons, usa il formato:
  https://commons.wikimedia.org/wiki/Special:FilePath/Nome_esatto_del_file.jpg
  NON costruire mai URL upload.wikimedia.org con percorsi hash (/x/xy/…): risultano quasi sempre inventati e rotti.
  Nel dubbio lascia la cella VUOTA: l'app cercherà da sola un'immagine adatta su Wikipedia in base al nome della voce.
- Colonna color: colore principale del brand in esadecimale #RRGGBB. Se incerto, lascia vuoto.

FORMATO DI OUTPUT — OBBLIGATORIO
Rispondi con UN SOLO blocco di codice csv e nient'altro al suo interno. Le prime QUATTRO righe devono essere ESATTAMENTE così (le righe # portano titolo, metrica e fonti dentro il file):

# titolo: ${a.topic.trim()}
# metrica: ${a.metric.trim()}
# fonti: <compila tu: le fonti principali separate da virgola, es. "UNRAE, ACEA" — aggiungi "stime" se parte dei valori è stimata; se ti sei basato solo su ricerche generali scrivi "ricerche web, stime">
${header}

- Numeri interi senza separatori delle migliaia (scrivi 1219605293, non 1.219.605.293); eventuali decimali con il punto.
- Un record per riga, niente righe vuote, niente commenti nel CSV.
- Se un nome contiene virgole, racchiudilo tra virgolette doppie.

CONTROLLO FINALE — prima di rispondere verifica, una per una:
1. I valori sono ${a.cumulative ? 'CUMULATIVI (mai decrescenti per la stessa voce)' : `del singolo ${unit} (NON cumulati)`}?
2. Le prime quattro righe del blocco sono esattamente quelle richieste (# titolo, # metrica, # fonti, intestazione)?
3. Ogni riga ha esattamente ${periods.length + 3} campi?

Dopo il blocco di codice, aggiungi al massimo 5 righe: le fonti principali usate e quali serie contengono valori stimati.`;
}
