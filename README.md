# BarRace Studio

Generatore di **bar chart race** verticali (stile TikTok/Reels) usabile interamente da smartphone.
Dati da CSV o inseriti a mano, preview live, export **MP4 H.264 + PNG** (frame finale e cover).

## Comandi

```bash
npm install
npm run dev          # web :5173, server :8787
npm run build
npm run render -- --project ./esempi/ai-sites.json --preset tiktok   # CLI, senza UI
```

Apri http://localhost:5173 (da telefono: http://<ip-del-pc>:5173, stessa rete).

## Ricerca assistita (prompt per LLM)

La tab **Ricerca** fa 5 domande (argomento, metrica, periodo, granularità,
valori del periodo o progressivi) e genera un prompt professionale da incollare
nel proprio LLM. Il prompt impone il formato CSV esatto dell'app — intestazioni
dei periodi già enumerate, loghi come URL diretti a immagini, colori hex del
brand, celle vuote per le assenze — così la risposta si importa da
**Dati → Incolla dati** senza ritocchi.

## PWA

L'app è installabile (manifest + service worker con cache stale-while-revalidate,
attivo solo in produzione). L'installazione richiede un contesto sicuro: HTTPS
oppure localhost. L'export video resta comunque legato al server (`/api` non
viene mai messo in cache).

## Architettura

Un solo motore di rendering (`packages/core`), usato da due host:

- `apps/web` — browser: `<canvas>`, preview a 30fps, UI mobile-first
- `apps/server` — Node: `@napi-rs/canvas` + ffmpeg, stessi identici draw call

Il renderer disegna sempre su tela logica 1080×H; gli host si limitano a scalare.
Gli stessi file font (`packages/core/assets/fonts`) sono caricati con `FontFace` nel
browser e `GlobalFonts.registerFromPath` in Node: il video esportato è pixel-identico
alla preview.

## Formati CSV

**Wide** (auto-detect di default):

```csv
name,image,color,2023-07,2023-08
ChatGPT,https://…/gpt.png,#10A37F,1097896978,1150000000
```

**Long** (auto-detect se esistono le colonne `period` e `value`):

```csv
name,period,value
ChatGPT,2023-07,1097896978
```

`image` e `color` opzionali. Celle vuote = la voce non esiste ancora in quel periodo.

## Preset di esportazione

| Preset | Risoluzione | fps |
|---|---|---|
| TikTok / Reels / Shorts | 1080×1920 | 30 |
| Feed 4:5 | 1080×1350 | 30 |
| Quadrato | 1080×1080 | 30 |
| Alta fluidità | 1080×1920 | 60 |
