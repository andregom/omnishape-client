import { useEffect, useState } from 'react';
import { CalendarScreen } from './ui/components/CalendarScreen';
import { GraphCanvas } from './ui/components/GraphCanvas';
import { LanguageSwitcher } from './ui/components/LanguageSwitcher';
import { LayoutSwitcher } from './ui/components/LayoutSwitcher';
import { NodeDetailPanel } from './ui/components/NodeDetailPanel';
import { SideNav } from './ui/components/SideNav';
import { SyncPanel } from './ui/components/SyncPanel';
import { ViewSwitcher, AppView } from './ui/components/ViewSwitcher';
import { useGraphStore } from './ui/store/graphStore';

export default function App() {
  const loadWorkspace = useGraphStore((s) => s.loadWorkspace);
  const [view, setView] = useState<AppView>('graph');

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  return (
    <div className="flex h-dvh flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-800 px-2 py-2 sm:px-4">
        <div className="flex items-center gap-3">
          <h1 className="hidden text-sm font-semibold tracking-wide md:inline">OmniShape</h1>
          <ViewSwitcher view={view} onChange={setView} />
        </div>
        {view === 'graph' && <LayoutSwitcher />}
        <div className="ml-auto flex items-center gap-3">
          <SyncPanel />
          <LanguageSwitcher />
        </div>
      </header>
      <div className="flex min-h-0 min-w-0 flex-1">
        <aside className="w-48 shrink-0 overflow-y-auto border-r border-slate-800 px-2 py-3 sm:w-56">
          <SideNav />
        </aside>
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {view === 'graph' ? <GraphCanvas /> : <CalendarScreen />}
        </main>
        {view === 'graph' && <NodeDetailPanel />}
      </div>
    </div>
  );
}
