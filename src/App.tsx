import { useEffect } from 'react';
import { AuthPanel } from './ui/components/AuthPanel';
import { GraphCanvas } from './ui/components/GraphCanvas';
import { BackdropSwitcher } from './ui/components/BackdropSwitcher';
import { LabelPlacementSwitcher } from './ui/components/LabelPlacementSwitcher';
import { LanguageSwitcher } from './ui/components/LanguageSwitcher';
import { LayoutSwitcher } from './ui/components/LayoutSwitcher';
import { ModeNotice } from './ui/components/ModeNotice';
import { NodeA11yList } from './ui/components/NodeA11yList';
import { IS_DEMO } from './ui/appMode';
import { NodeDetailPanel } from './ui/components/NodeDetailPanel';
import { NodePage } from './ui/components/NodePage';
import { useNodeRoute } from './ui/route';
import { SideNav } from './ui/components/SideNav';
import { SpaceBreadcrumbs } from './ui/components/SpaceBreadcrumbs';
import { SettingsMenu } from './ui/components/SettingsMenu';
import { EmptySpaceHint } from './ui/components/EmptySpaceHint';
import { UndoToast } from './ui/components/UndoToast';
import { LinkHint } from './ui/components/LinkHint';
import { SyncPrompt } from './ui/components/SyncPrompt';
import { SyncPanel } from './ui/components/SyncPanel';
import { useAuthStore } from './ui/store/authStore';
import { useGraphStore } from './ui/store/graphStore';

export default function App() {
  const loadWorkspace = useGraphStore((s) => s.loadWorkspace);
  const restoreSession = useAuthStore((s) => s.restoreSession);
  // the node page route (#/node/<id>) and the store stay in step
  useNodeRoute();

  useEffect(() => {
    void loadWorkspace();
    // Real app only: resume a stored session (dev keeps it across HMR/F5, ADR-003 D10).
    if (!IS_DEMO) void restoreSession();
  }, [loadWorkspace, restoreSession]);

  return (
    <div className="flex h-dvh flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-800 px-2 py-2 sm:px-4">
        <h1 className="hidden text-sm font-semibold tracking-wide md:inline">OmniShape</h1>
        <LayoutSwitcher />
        <div className="ml-auto flex items-center gap-3">
          <SyncPanel />
          {!IS_DEMO && <AuthPanel />}
          <BackdropSwitcher />
          <LabelPlacementSwitcher />
          <LanguageSwitcher />
        </div>
      </header>
      <div className="flex min-h-0 min-w-0 flex-1">
        {/* the side navigation owns its width (retracted or not): one source of truth */}
        <SideNav />
        <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <GraphCanvas />
          <SpaceBreadcrumbs />
          <SettingsMenu />
          <EmptySpaceHint />
          <UndoToast />
          <LinkHint />
          <SyncPrompt />
          <NodeA11yList />
          <ModeNotice />
          <NodeDetailPanel />
          <NodePage />
        </main>
      </div>
    </div>
  );
}
