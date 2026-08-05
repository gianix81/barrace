import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { loadFonts } from './fonts.ts';
import './styles/tokens.css';
import './styles/base.css';

// I font vanno attesi PRIMA del primo render: garantisce la parità con l'export.
void loadFonts().finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});

// PWA: service worker solo in produzione e su http(s) — non su file:// (file singolo).
// updateViaCache 'none': lo script del SW si aggiorna sempre dalla rete.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  });
}
