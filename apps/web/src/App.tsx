import { useEffect, useState } from 'react';
import { Stage } from './components/Stage.tsx';
import { startImageRescue } from './data/imageRescue.ts';
import { TabBar, type TabId } from './components/TabBar.tsx';
import { DataScreen } from './screens/DataScreen.tsx';
import { StyleScreen } from './screens/StyleScreen.tsx';
import { ExportScreen } from './screens/ExportScreen.tsx';
import { ResearchScreen } from './screens/ResearchScreen.tsx';

export function App() {
  const [tab, setTab] = useState<TabId>('data');
  // Il wizard può chiedere di aprire direttamente "Incolla dati" nella tab Dati.
  const [pastePending, setPastePending] = useState(false);

  // Immagini mancanti o rotte: ricerca automatica su Wikipedia per nome.
  useEffect(() => startImageRescue(), []);

  return (
    <div className="app">
      <div className="stage-area">
        <Stage />
      </div>
      <main className="screen-area">
        {tab === 'research' && (
          <ResearchScreen onOpenPaste={() => { setPastePending(true); setTab('data'); }} />
        )}
        {tab === 'data' && (
          <DataScreen openPaste={pastePending} onPasteOpened={() => setPastePending(false)} />
        )}
        {tab === 'style' && <StyleScreen />}
        {tab === 'export' && <ExportScreen />}
      </main>
      <TabBar tab={tab} onChange={setTab} />
    </div>
  );
}
