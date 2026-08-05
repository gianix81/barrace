import { useEffect, useRef, useState } from 'react';
import { LOGICAL_WIDTH, renderFrame } from '@core/renderer.ts';
import { frameStateAt, totalFrames } from '@core/timeline.ts';
import { FONTS } from '@core/fonts.ts';
import { getProject, useProject } from '../state/project.ts';
import { readyImages, requestImage, onImagesChange } from '../data/imageCache.ts';

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// La scelta sopravvive al cambio di tab.
let savedCollapsed = false;

export function Stage() {
  const project = useProject();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const frameRef = useRef(0);
  const playingRef = useRef(true);
  const qualityRef = useRef(1);
  const slowFramesRef = useRef(0);
  const [playing, setPlaying] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [boxSize, setBoxSize] = useState<{ w: number; h: number } | null>(null);
  const [collapsed, setCollapsedState] = useState(savedCollapsed);
  const setCollapsed = (v: boolean) => {
    savedCollapsed = v;
    setCollapsedState(v);
  };

  // Le immagini delle entità si caricano appena entrano nel progetto.
  useEffect(() => {
    for (const e of project.entities) if (e.imageUrl) requestImage(e.imageUrl);
  }, [project]);

  // Dimensionamento: il box mantiene ESATTAMENTE il rapporto della tela logica
  // (aspect-ratio + max-height in CSS deformerebbero il canvas), il bitmap
  // fisico è logico × scala (× qualità).
  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    const wrap = box?.parentElement;
    if (!box || !canvas || !wrap) return;
    const resize = () => {
      const H = getProject().config.height;
      const desktop = window.matchMedia('(min-width: 900px)').matches;
      const availW = wrap.clientWidth;
      const availH = window.innerHeight * (desktop ? 0.62 : 0.38);
      const fit = Math.min(availW / LOGICAL_WIDTH, availH / H);
      const cssW = Math.max(1, Math.floor(LOGICAL_WIDTH * fit));
      const cssH = Math.max(1, Math.floor(H * fit));
      setBoxSize((prev) => (prev && prev.w === cssW && prev.h === cssH ? prev : { w: cssW, h: cssH }));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(cssW * dpr * qualityRef.current));
      const h = Math.round(w * (H / LOGICAL_WIDTH));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    window.addEventListener('resize', resize);
    const unsub = onImagesChange(() => { /* il loop ridisegna già a 30fps */ });
    return () => { ro.disconnect(); window.removeEventListener('resize', resize); unsub(); };
  }, [project.config.height, collapsed]);

  // Loop di preview: 30fps stabili, indipendenti dal refresh dello schermo.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      raf = requestAnimationFrame(step);
      if (now - last < 1000 / 30) return;
      last = now;
      const p = getProject();
      const total = totalFrames(p);
      if (playingRef.current) frameRef.current = (frameRef.current + 1) % total;
      else if (frameRef.current >= total) frameRef.current = total - 1;

      // Transport aggiornato SEMPRE, anche con la preview a scomparsa chiusa.
      if (scrubRef.current && document.activeElement !== scrubRef.current) {
        scrubRef.current.max = String(total - 1);
        scrubRef.current.value = String(frameRef.current);
      }
      if (timeRef.current) {
        timeRef.current.textContent =
          `${formatTime(frameRef.current / p.config.fps)} / ${formatTime(total / p.config.fps)}`;
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const t0 = performance.now();
      const scale = canvas.width / LOGICAL_WIDTH;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      renderFrame(
        { ctx: ctx as never, images: readyImages(), fonts: FONTS },
        p,
        frameStateAt(p, frameRef.current),
      );
      const elapsed = performance.now() - t0;

      // Se la preview non regge i 20fps, riduci la scala del canvas (l'export resta pieno).
      if (elapsed > 50) slowFramesRef.current++;
      else slowFramesRef.current = Math.max(0, slowFramesRef.current - 1);
      if (slowFramesRef.current > 20 && qualityRef.current > 0.45) {
        qualityRef.current *= 0.7;
        slowFramesRef.current = 0;
        setReduced(true);
        const box = boxRef.current;
        if (box) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          canvas.width = Math.max(1, Math.round(box.clientWidth * dpr * qualityRef.current));
          canvas.height = Math.round(canvas.width * (p.config.height / LOGICAL_WIDTH));
        }
      }

    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  const togglePlay = () => {
    playingRef.current = !playingRef.current;
    setPlaying(playingRef.current);
  };

  const playButton = (
    <button
      type="button"
      className="icon-btn"
      onClick={togglePlay}
      aria-label={playing ? 'Pausa' : 'Play'}
    >
      {playing ? (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5" fill="currentColor"/><rect x="14" y="4" width="5" height="16" rx="1.5" fill="currentColor"/></svg>
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20.4 13c.8-.5.8-1.6 0-2L8.8 3.8c-.8-.5-1.8.1-1.8 1Z" fill="currentColor"/></svg>
      )}
    </button>
  );

  if (collapsed) {
    // Barra compatta: la preview è nascosta, i dati hanno tutto lo schermo.
    return (
      <div className="stage">
        <div className="transport transport-collapsed">
          {playButton}
          <span ref={timeRef} className="time-label time-label-left">0:00 / 0:00</span>
          <button
            type="button"
            className="btn btn-small"
            onClick={() => setCollapsed(false)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 10 6 6 6-6"/></svg>
            Mostra anteprima
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="stage">
      <div
        className="stage-box"
        ref={boxRef}
        style={boxSize ? { width: boxSize.w, height: boxSize.h } : undefined}
        onClick={togglePlay}
        role="button"
        aria-label={playing ? 'Metti in pausa' : 'Riproduci'}
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePlay(); } }}
      >
        <canvas ref={canvasRef} className="stage-canvas" />
        <button
          type="button"
          className="stage-collapse-btn"
          aria-label="Nascondi anteprima"
          onClick={(e) => { e.stopPropagation(); setCollapsed(true); }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>
        </button>
      </div>
      <div className="transport">
        {playButton}
        <input
          ref={scrubRef}
          className="scrubber"
          type="range"
          min={0}
          defaultValue={0}
          aria-label="Posizione nel video"
          onInput={(e) => {
            frameRef.current = Number((e.target as HTMLInputElement).value);
            playingRef.current = false;
            setPlaying(false);
          }}
        />
        <span ref={timeRef} className="time-label">0:00 / 0:00</span>
      </div>
      {reduced && <p className="stage-note">Anteprima a qualità ridotta, l'export resta a piena qualità.</p>}
    </div>
  );
}
