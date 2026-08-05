export type TabId = 'research' | 'data' | 'style' | 'export';

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'research', label: 'Ricerca', icon: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Zm7 11 .9 2.4L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.6L19 14Z' },
  { id: 'data', label: 'Dati', icon: 'M4 19V5m5 14V9m5 10V6m5 13v-8' },
  { id: 'style', label: 'Stile', icon: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.6-1-2.6 .8-1.4 2-1.4h2.5c1.7 0 3.5-1.5 3.5-3C21 7 17 3 12 3Z' },
  { id: 'export', label: 'Esporta', icon: 'M12 3v12m0 0 4-4m-4 4-4-4M5 21h14' },
];

export function TabBar({ tab, onChange }: { tab: TabId; onChange: (t: TabId) => void }) {
  return (
    <nav className="tabbar" aria-label="Sezioni">
      {TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          className={'tab' + (tab === t.id ? ' tab-active' : '')}
          aria-current={tab === t.id ? 'page' : undefined}
          onClick={() => onChange(t.id)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d={t.icon} />
          </svg>
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}
