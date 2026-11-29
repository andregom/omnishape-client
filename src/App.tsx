import { useEffect } from 'react';
import { GraphCanvas } from './ui/components/GraphCanvas';
import { LayoutSwitcher } from './ui/components/LayoutSwitcher';
import { SyncPanel } from './ui/components/SyncPanel';
import { useGraphStore } from './ui/store/graphStore';

export default function App() {
  const loadWorkspace = useGraphStore((s) => s.loadWorkspace);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
        <h1 className="text-sm font-semibold tracking-wide">OmniShape</h1>
        <LayoutSwitcher />
        <SyncPanel />
      </header>
      <main className="flex-1">
        <GraphCanvas />
      </main>
    </div>
  );
}
