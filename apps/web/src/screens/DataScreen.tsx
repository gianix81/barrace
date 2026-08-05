import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Entity, Project } from '@core/types.ts';
import { entityColor, autoColor } from '@core/color.ts';
import { emptyEntities } from '@core/timeline.ts';
import {
  useProject, addEntity, updateEntity, setEntityValue, removeEntity, duplicateEntity,
  moveEntity, moveEntityTo, addPeriod, removePeriod, renamePeriod, applyDataset,
  loadSample, setProject, setTitle, setSubtitle, setSources,
} from '../state/project.ts';
import { parseCsvText, parseNumberCell, type ParsedDataset } from '../data/parseCsv.ts';
import { applyImportMeta } from '../state/wizard.ts';
import { displayUrl, requestImage, retryImage, failedImages, onImagesChange, isImageReady } from '../data/imageCache.ts';
import { Sheet } from '../components/Sheet.tsx';

async function uploadFile(file: File): Promise<string> {
  const res = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'image/png' },
    body: file,
  });
  if (!res.ok) throw new Error('Caricamento non riuscito');
  const data = (await res.json()) as { url: string };
  return data.url;
}

function downloadJson(project: Project): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'barrace-project.json';
  a.click();
  URL.revokeObjectURL(a.href);
}

// ------------------------------------------------------------- Editor voce

function EntityEditSheet({ entity, project, onClose }: { entity: Entity; project: Project; onClose: () => void }) {
  const [imgState, setImgState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const uploadRef = useRef<HTMLInputElement>(null);
  const idx = project.entities.findIndex((e) => e.id === entity.id);
  const effective = entityColor(entity.color, idx, project.config.theme);
  const presets = Array.from({ length: 10 }, (_, i) => autoColor(i, project.config.theme));

  return (
    <Sheet open title="Modifica voce" onClose={onClose}>
      <label className="field">
        <span>Nome</span>
        <input
          type="text"
          value={entity.name}
          enterKeyHint="next"
          onChange={(e) => updateEntity(entity.id, { name: e.target.value })}
        />
      </label>

      <label className="field">
        <span>URL immagine o logo</span>
        <div className="img-row">
          <input
            type="url"
            inputMode="url"
            placeholder="https://…/logo.png"
            value={entity.imageUrl ?? ''}
            enterKeyHint="done"
            onChange={(e) => {
              const v = e.target.value.trim();
              updateEntity(entity.id, { imageUrl: v || undefined });
              setImgState(v ? 'loading' : 'idle');
              if (v) requestImage(v);
            }}
          />
          {entity.imageUrl ? (
            <img
              className="img-preview"
              src={displayUrl(entity.imageUrl)}
              alt=""
              onLoad={() => setImgState('ok')}
              onError={() => setImgState('error')}
            />
          ) : (
            <span className="img-preview img-preview-empty" style={{ background: effective }}>
              {entity.name.trim().charAt(0).toUpperCase() || '?'}
            </span>
          )}
        </div>
        {imgState === 'loading' && !isImageReady(entity.imageUrl ?? '') && <small className="hint">Caricamento…</small>}
        {imgState === 'error' && <small className="hint hint-error">Immagine non raggiungibile: nel video comparirà l'iniziale.</small>}
      </label>

      <div className="field">
        <span>Oppure carica dal telefono</span>
        <input
          ref={uploadRef}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              const url = await uploadFile(file);
              updateEntity(entity.id, { imageUrl: url });
              requestImage(url);
              setImgState('ok');
            } catch {
              setImgState('error');
            }
            e.target.value = '';
          }}
        />
        <button type="button" className="btn" onClick={() => uploadRef.current?.click()}>Scegli immagine</button>
      </div>

      <div className="field">
        <span>Colore</span>
        <div className="swatches">
          {presets.map((c) => (
            <button
              key={c}
              type="button"
              className={'swatch' + (effective.toLowerCase() === c.toLowerCase() ? ' swatch-active' : '')}
              style={{ background: c }}
              aria-label={`Colore ${c}`}
              onClick={() => updateEntity(entity.id, { color: c })}
            />
          ))}
          <input
            type="color"
            className="swatch swatch-picker"
            value={effective}
            aria-label="Colore personalizzato"
            onChange={(e) => updateEntity(entity.id, { color: e.target.value })}
          />
        </div>
        <input
          type="text"
          className="hex-input"
          value={entity.color || ''}
          placeholder={`automatico (${effective})`}
          onChange={(e) => updateEntity(entity.id, { color: e.target.value.trim() })}
        />
      </div>

      <div className="field">
        <span>Valori per periodo</span>
        <div className="values-grid">
          {project.periods.map((p, i) => (
            <label key={i} className="value-cell">
              <small>{p}</small>
              <input
                type="text"
                inputMode="decimal"
                enterKeyHint="next"
                defaultValue={entity.values[i] == null ? '' : String(entity.values[i])}
                onBlur={(e) => {
                  const parsed = parseNumberCell(e.target.value);
                  if ('error' in parsed) {
                    e.target.classList.add('input-error');
                  } else {
                    e.target.classList.remove('input-error');
                    setEntityValue(entity.id, i, parsed.value);
                  }
                }}
              />
            </label>
          ))}
        </div>
        <small className="hint">Cella vuota = la voce non esiste ancora in quel periodo.</small>
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------ Sheet periodi

function PeriodsSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  return (
    <Sheet open title="Periodi" onClose={onClose}>
      <div className="periods-list">
        {project.periods.map((p, i) => (
          <div key={i} className="period-row">
            <input
              type="text"
              value={p}
              enterKeyHint="next"
              aria-label={`Periodo ${i + 1}`}
              onChange={(e) => renamePeriod(i, e.target.value)}
            />
            <button
              type="button"
              className="icon-btn"
              aria-label={`Rimuovi periodo ${p}`}
              disabled={project.periods.length <= 1}
              onClick={() => { navigator.vibrate?.(10); removePeriod(i); }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-primary" onClick={() => addPeriod()}>Aggiungi periodo</button>
    </Sheet>
  );
}

// ------------------------------------------------------------- Incolla dati

function PasteSheet({ onClose, onImported }: {
  onClose: () => void;
  onImported: (dataset: ParsedDataset, warnings: string[]) => void;
}) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  return (
    <Sheet open title="Incolla dati" onClose={onClose}>
      <p className="hint">
        Formato wide: <code>name,image,color,2023-07,2023-08,…</code><br />
        Formato long: <code>name,period,value</code>
      </p>
      <textarea
        className="paste-area"
        rows={8}
        value={text}
        placeholder={'name,2023,2024\nRoma,120,180\nMilano,90,210'}
        onChange={(e) => setText(e.target.value)}
      />
      {errors.length > 0 && (
        <div className="banner" role="alert">
          {errors.map((m, i) => <p key={i}>{m}</p>)}
        </div>
      )}
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          const result = parseCsvText(text);
          if (result.ok) {
            onImported(result.dataset, result.warnings);
            onClose();
          } else {
            // I dati precedenti restano intatti.
            setErrors(result.errors);
          }
        }}
      >
        Importa
      </button>
    </Sheet>
  );
}

// ----------------------------------------------------------- Sheet titolo

function TitleSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  return (
    <Sheet open title="Dai un titolo al grafico" onClose={onClose}>
      <p className="hint">I nuovi dati sono importati: il titolo dice di che classifica si tratta.</p>
      <label className="field">
        <span>Titolo</span>
        <input
          type="text" value={project.title} enterKeyHint="next"
          placeholder="es. I monumenti più visitati di Napoli"
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="field">
        <span>Sottotitolo (la metrica)</span>
        <input
          type="text" value={project.subtitle ?? ''} enterKeyHint="next"
          placeholder="es. Visitatori annui"
          onChange={(e) => setSubtitle(e.target.value)}
        />
      </label>
      <label className="field">
        <span>Fonti (in calce al video)</span>
        <input
          type="text" value={project.sources ?? ''} enterKeyHint="done"
          placeholder="es. Ministero della Cultura · stime"
          onChange={(e) => setSources(e.target.value)}
        />
      </label>
      <button type="button" className="btn btn-primary" onClick={onClose}>Fatto</button>
    </Sheet>
  );
}

// ------------------------------------------------------------------ Screen

export function DataScreen({ openPaste, onPasteOpened }: { openPaste?: boolean; onPasteOpened?: () => void } = {}) {
  const project = useProject();
  const failed = useSyncExternalStore(onImagesChange, failedImages);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [showPeriods, setShowPeriods] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const [askTitle, setAskTitle] = useState(false);
  const csvRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const dragState = useRef<{ id: string; index: number; startY: number; el: HTMLElement } | null>(null);

  const editing = project.entities.find((e) => e.id === editingId) ?? null;
  const missing = emptyEntities(project);
  // Solo i loghi falliti ancora in uso nel progetto.
  const failedInUse = failed.filter((u) => project.entities.some((e) => e.imageUrl === u));

  // Arrivo dal wizard Ricerca: apri subito "Incolla dati".
  useEffect(() => {
    if (openPaste) {
      setShowPaste(true);
      onPasteOpened?.();
    }
  }, [openPaste, onPasteOpened]);

  // Punto unico di import: dati + metadati; se il titolo resta ignoto, chiedilo.
  const handleImported = (dataset: ParsedDataset, warnings: string[]) => {
    applyDataset(dataset.periods, dataset.entities);
    const titled = applyImportMeta(dataset);
    setMessages(warnings);
    if (!titled) setAskTitle(true);
  };

  const loadCsvFile = async (file: File) => {
    const text = await file.text();
    const result = parseCsvText(text);
    if (result.ok) {
      handleImported(result.dataset, result.warnings);
    } else {
      // I dati precedenti restano intatti.
      setMessages(result.errors);
    }
  };

  const onDragStart = (e: React.PointerEvent, id: string, index: number) => {
    const row = (e.currentTarget as HTMLElement).closest('.entity-row') as HTMLElement;
    if (!row) return;
    dragState.current = { id, index, startY: e.clientY, el: row };
    row.classList.add('dragging');
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent) => {
    const d = dragState.current;
    if (!d) return;
    d.el.style.transform = `translateY(${e.clientY - d.startY}px)`;
  };
  const onDragEnd = (e: React.PointerEvent) => {
    const d = dragState.current;
    if (!d) return;
    dragState.current = null;
    d.el.classList.remove('dragging');
    d.el.style.transform = '';
    const rowH = d.el.offsetHeight + 8;
    const delta = Math.round((e.clientY - d.startY) / rowH);
    if (delta !== 0) moveEntityTo(d.id, d.index + delta);
  };

  return (
    <div className="screen-body">
      <input ref={csvRef} type="file" accept=".csv,text/csv,text/plain" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadCsvFile(f); e.target.value = ''; }} />
      <input ref={jsonRef} type="file" accept=".json,application/json" hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            try {
              const parsed = JSON.parse(await f.text()) as Project;
              if (!Array.isArray(parsed.periods) || !Array.isArray(parsed.entities) || !parsed.config) throw new Error();
              setProject(parsed);
              setMessages([]);
            } catch {
              setMessages(['File JSON non valido: serve un progetto esportato da BarRace Studio.']);
            }
          }
          e.target.value = '';
        }} />

      {messages.length > 0 && (
        <div className="banner" role="alert">
          {messages.map((m, i) => <p key={i}>{m}</p>)}
          <button type="button" className="btn btn-small" onClick={() => setMessages([])}>Ok</button>
        </div>
      )}
      {failedInUse.length > 0 && (
        <div className="banner banner-warn">
          <p>
            {failedInUse.length === 1 ? 'Un\'immagine non si carica' : `${failedInUse.length} immagini non si caricano`}:
            sto cercando automaticamente le foto su Wikipedia. Dove non trovo nulla, nel video compare l'iniziale.
          </p>
          <button type="button" className="btn btn-small" onClick={() => failedInUse.forEach(retryImage)}>
            Riprova tutte
          </button>
        </div>
      )}
      {missing.length > 0 && (
        <div className="banner banner-warn">
          <p>Senza valori, non compariranno: {missing.join(', ')}</p>
        </div>
      )}

      {project.entities.length === 0 ? (
        <div className="empty-state">
          <h2>Comincia da qui</h2>
          <button type="button" className="btn btn-primary" onClick={() => csvRef.current?.click()}>Carica CSV</button>
          <button type="button" className="btn" onClick={() => setShowPaste(true)}>Incolla dati</button>
          <button type="button" className="btn" onClick={loadSample}>Inizia da un esempio</button>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <button type="button" className="btn btn-primary" onClick={() => setEditingId(addEntity())}>Aggiungi voce</button>
            <button type="button" className="btn" onClick={() => setShowPeriods(true)}>
              Periodi ({project.periods.length})
            </button>
          </div>

          <ul className="entity-list">
            {project.entities.map((ent, idx) => {
              const color = entityColor(ent.color, idx, project.config.theme);
              return (
                <li key={ent.id} className="entity-row">
                  <button
                    type="button"
                    className="drag-handle"
                    aria-label={`Trascina per riordinare ${ent.name}`}
                    onPointerDown={(e) => onDragStart(e, ent.id, idx)}
                    onPointerMove={onDragMove}
                    onPointerUp={onDragEnd}
                    onPointerCancel={onDragEnd}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
                  </button>
                  {ent.imageUrl && isImageReady(ent.imageUrl) ? (
                    <img className="entity-avatar" src={displayUrl(ent.imageUrl)} alt="" style={{ borderColor: color }} />
                  ) : (
                    <span className="entity-avatar entity-avatar-fallback" style={{ background: color }}>
                      {ent.name.trim().charAt(0).toUpperCase() || '?'}
                    </span>
                  )}
                  <button type="button" className="entity-name" onClick={() => setEditingId(ent.id)}>
                    {ent.name}
                  </button>
                  <div className="entity-actions">
                    <button type="button" className="icon-btn" aria-label={`Sposta su ${ent.name}`} disabled={idx === 0} onClick={() => moveEntity(ent.id, -1)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Sposta giù ${ent.name}`} disabled={idx === project.entities.length - 1} onClick={() => moveEntity(ent.id, 1)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 10 6 6 6-6"/></svg>
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Duplica ${ent.name}`} onClick={() => duplicateEntity(ent.id)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>
                    </button>
                    <button
                      type="button"
                      className="icon-btn icon-btn-danger"
                      aria-label={`Elimina ${ent.name}`}
                      onClick={() => {
                        if (window.confirm(`Eliminare "${ent.name}"?`)) {
                          navigator.vibrate?.(10);
                          removeEntity(ent.id);
                        }
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0-1 13a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 7"/></svg>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="toolbar toolbar-secondary">
            <button type="button" className="btn" onClick={() => csvRef.current?.click()}>Carica CSV</button>
            <button type="button" className="btn" onClick={() => setShowPaste(true)}>Incolla dati</button>
            <button type="button" className="btn" onClick={() => downloadJson(project)}>Esporta progetto</button>
            <button type="button" className="btn" onClick={() => jsonRef.current?.click()}>Importa progetto</button>
            <button type="button" className="btn" onClick={loadSample}>Ricarica esempio</button>
          </div>
        </>
      )}

      {editing && <EntityEditSheet entity={editing} project={project} onClose={() => setEditingId(null)} />}
      {showPeriods && <PeriodsSheet project={project} onClose={() => setShowPeriods(false)} />}
      {showPaste && <PasteSheet onClose={() => setShowPaste(false)} onImported={handleImported} />}
      {askTitle && <TitleSheet project={project} onClose={() => setAskTitle(false)} />}
    </div>
  );
}
