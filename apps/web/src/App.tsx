import React, { useRef, useMemo, useEffect, useState, useCallback, lazy, Suspense } from 'react';
import Canvas from './components/canvas/Canvas';

// Heavy, rarely-open panels load on first use
const ExportDialog = lazy(() => import('./components/export/ExportDialog'));
const ComponentPanel = lazy(() => import('./components/model/ComponentPanel'));
const AgentPanel = lazy(() => import('./components/agent/AgentPanel'));
const LibraryPanel = lazy(() => import('./components/library/LibraryPanel'));
const VersionHistoryPanel = lazy(() => import('./components/version/VersionHistoryPanel'));
const TourPanel = lazy(() => import('./components/present/TourPanel'));
const RepoMapDialog = lazy(() => import('./components/repo/RepoMapDialog'));
const PresentationOverlay = lazy(() => import('./components/present/PresentationOverlay'));
const CommandPalette = lazy(() => import('./components/command/CommandPalette'));
const MermaidDialog = lazy(() => import('./components/command/MermaidDialog'));
const ProposalsPanel = lazy(() => import('./components/agent/ProposalsPanel'));
const AgentAccessDialog = lazy(() => import('./components/agent/AgentAccessDialog'));
const TemplateDialog = lazy(() => import('./components/templates/TemplateDialog'));
import Toolbar from './components/toolbar/Toolbar';
import PaletteLoading from './components/command/PaletteLoading';
import ShortcutsDialog from './components/command/ShortcutsDialog';
import StylePanel from './components/toolbar/StylePanel';
import LayerPanel from './components/toolbar/LayerPanel';
import Breadcrumb from './components/navigation/Breadcrumb';
import DiagramTreeSidebar from './components/navigation/DiagramTreeSidebar';
import MoreMenu from './components/navigation/MoreMenu';
import PortalProperties from './components/elements/PortalProperties';
import ImportHandler from './components/export/ImportHandler';
import CommentsPanel from './components/comments/CommentsPanel';
import PresenterBanner from './components/present/PresenterBanner';
import { usePresentStore } from './stores/presentStore';
import { useRepoStore } from './repo/repoStore';
import NotificationBell from './components/comments/NotificationBell';
import GitHubConnectDialog from './components/github/GitHubConnectDialog';
import PresenceAvatars from './components/collaboration/PresenceAvatars';
import ShareDialog from './components/collaboration/ShareDialog';
import { useKeyboard } from './hooks/useKeyboard';
import { useClipboard } from './hooks/useClipboard';
import { installDiagramAsCodePaste } from './import/diagramAsCode';
import Toaster from './components/ui/Toaster';
import { shortcut } from './utils/platform';
import { getCanvasController } from './components/canvas/canvasController';
import { useAutoSnapshot } from './hooks/useAutoSnapshot';
import { useAutoSave, type SaveStatus } from './hooks/useAutoSave';
import { useSelectionStore } from './stores/selectionStore';
import { useElementsStore } from './stores/elementsStore';
import { useAuthStore } from './stores/authStore';
import { signOut } from './services/signOut';
import { useUIStore } from './stores/uiStore';
import { openImportDialog } from './components/export/ImportHandler';
import { useDiagramStore } from './stores/diagramStore';
import LoginPage from './routes/login';
import VerifyEmailPage from './routes/verifyEmail';
import ResetPasswordPage from './routes/resetPassword';
import ConnectAgentPage from './routes/connectAgent';
import Dashboard from './routes/dashboard';
import {
  apiAcceptInvite,
  apiGetDiagram,
  apiGetInvite,
  apiGetProject,
  apiJoinViaShareLink,
  apiListDiagrams,
  type InviteInfo,
} from './services/api';
import { navigate, projectPath, reflectPath, useRoute } from './routing';
import { useCommentsStore } from './stores/commentsStore';
import { useProposalsStore } from './stores/proposalsStore';
import { useModelStore } from './stores/modelStore';
import EmptyCanvasHint from './components/templates/EmptyCanvasHint';
import { captureStartupAction, runStartupAction, takeStartupAction } from './templates/startup';
import {
  announceRestore,
  applyJournal,
  diagramConfirmed,
  readJournal,
  startJournal,
  stopJournal,
  useJournalStore,
} from './services/offlineJournal';
import { usePermissionStore, type ProjectRole } from './stores/permissionStore';
import { toast } from './stores/toastStore';
import {
  ensureDiagramOnServer,
  isDiagramLoaded,
  loadDiagramElements,
  markDiagramLoaded,
  recreateDiagrams,
  resetDiagramSync,
  toDiagram,
} from './services/diagramSync';
import { recordSaved, resetSaveTracking } from './services/saveTracker';
import type { MavisElement, Diagram } from '@mavisdraw/types';

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const pending = useJournalStore((s) => s.pending);
  const online = useOnline();
  // Edits that exist only on this device: say so plainly (they're safe, and
  // will be saved when the connection is back)
  if (pending > 0 && (!online || status === 'error')) {
    return (
      <span
        className="px-2 text-xs text-amber-700"
        data-testid="offline-indicator"
        title="Your changes are stored in this browser and will be saved when you're back online, even if you close the tab."
      >
        {online ? 'Not saved yet' : 'Offline'} · {pending} {pending === 1 ? 'change' : 'changes'}{' '}
        kept on this device
      </span>
    );
  }
  if (status === 'idle') return null;

  const label = status === 'saving' ? 'Saving...' : status === 'saved' ? 'Saved' : 'Save failed';

  const color =
    status === 'saving' ? 'text-gray-500' : status === 'saved' ? 'text-green-600' : 'text-red-500';

  return <span className={`text-xs ${color} px-2`}>{label}</span>;
}

const closeCommandPalette = () => useUIStore.getState().setShowCommandPalette(false);

function EditorView({ onBackToDashboard }: { onBackToDashboard: () => void }) {
  const interactionManagerRef = useRef<{ setSpacePressed: (p: boolean) => void } | null>(null);
  useKeyboard(interactionManagerRef);
  useClipboard();
  useEffect(() => installDiagramAsCodePaste(), []);
  // Warm the ⌘K palette once the editor is idle (until then, what's typed
  // into it waits in its loading search box)
  useEffect(() => {
    const load = () => void import('./components/command/CommandPalette');
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(load, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(load, 300);
    return () => clearTimeout(id);
  }, []);
  useAutoSnapshot();

  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const user = useAuthStore((s) => s.user);

  const { saveStatus, manualSave } = useAutoSave(activeDiagramId);
  const showAgentChat = useUIStore((s) => s.showAgentChat);
  const showExportDialog = useUIStore((s) => s.showExportDialog);
  const showCommandPalette = useUIStore((s) => s.showCommandPalette);
  const showMermaidDialog = useUIStore((s) => s.showMermaidDialog);
  const showShortcuts = useUIStore((s) => s.showShortcuts);
  const [showShareDialog, setShowShareDialog] = useState(false);

  const diagrams = useDiagramStore((s) => s.diagrams);
  const projectId = diagrams.get(activeDiagramId)?.projectId ?? null;
  const rootDiagramId = useDiagramStore((s) => s.diagramPath[0]);
  const canEditProject = usePermissionStore((s) => s.canEdit);
  const showStylePanel = useUIStore((s) => s.showStylePanel);
  const showLibrary = useUIStore((s) => s.showLibrary);
  const showMinimap = useUIStore((s) => s.showMinimap);
  const role = usePermissionStore((s) => s.role);
  const showVersionHistory = useUIStore((s) => s.showVersionHistory);
  // Presenting (or following someone who is): the map, and nothing else
  const inPresentation = usePresentStore((s) => s.presenting || s.following);
  const tourOpen = usePresentStore((s) => s.panelOpen);
  const proposalsOpen = useProposalsStore((s) => s.panelOpen);
  const repoDialogOpen = useRepoStore((s) => s.dialogOpen);
  const repoDrift = useRepoStore((s) => (s.drift ? s.drift.length - s.applied.size : 0));
  const canShare = role === 'owner' || role === 'admin';

  // A project with several diagrams opens with its diagram tree; one with a
  // single diagram gives the room to the canvas (until someone chooses)
  const diagramCount = diagrams.size;
  const treeDecidedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!projectId || treeDecidedFor.current === projectId) return;
    treeDecidedFor.current = projectId;
    useUIStore.getState().openDiagramTreeFor(diagramCount);
  }, [projectId, diagramCount]);

  // A project just created from a template (or to map a repository): do it now
  useEffect(() => {
    if (!projectId) return;
    const action = takeStartupAction(projectId);
    if (action) void runStartupAction(action);
  }, [projectId]);

  // The address bar always points at what's on screen (shareable deep link).
  // Drilling in or out adds a history entry, so the browser's Back button
  // goes back up a level instead of leaving the project.
  const reflectedRef = useRef(false);
  useEffect(() => {
    if (!projectId) return;
    const path = projectPath(projectId, activeDiagramId === rootDiagramId ? null : activeDiagramId);
    reflectPath(path, { push: reflectedRef.current });
    reflectedRef.current = true;
  }, [projectId, activeDiagramId, rootDiagramId]);

  // Back/Forward: show the diagram the address names
  const route = useRoute();
  useEffect(() => {
    if (route.name !== 'project' || route.projectId !== projectId) return;
    const target = route.diagramId ?? rootDiagramId;
    const store = useDiagramStore.getState();
    if (target && target !== store.activeDiagramId && store.diagrams.has(target)) {
      store.navigateToDiagram(target);
    }
  }, [route, projectId, rootDiagramId]);

  // Nested diagrams load their contents the first time they're opened
  useEffect(() => {
    if (!activeDiagramId) return;
    const firstVisit = !isDiagramLoaded(activeDiagramId);
    loadDiagramElements(activeDiagramId)
      .then(() => {
        // First time here: frame the content once it has arrived
        const store = useDiagramStore.getState();
        if (
          firstVisit &&
          store.activeDiagramId === activeDiagramId &&
          !store.getViewport(activeDiagramId)
        ) {
          getCanvasController()?.zoomToFit();
        }
      })
      .catch((err) => console.error('Failed to load diagram:', err));
  }, [activeDiagramId]);

  // Contextual panels follow the settled selection (see selectionStore)
  // Subscribes to one boolean, not the elements Map: the whole editor tree
  // must not re-render on every pointer move of a drag.
  const settledSelectedIds = useSelectionStore((s) => s.settledSelectedIds);
  const settledSingleId = useMemo(() => {
    if (settledSelectedIds.size !== 1 || selectedIds.size !== 1) return null;
    const id = Array.from(selectedIds)[0];
    return settledSelectedIds.has(id) ? id : null;
  }, [selectedIds, settledSelectedIds]);
  const showPortalProperties = useElementsStore((s) =>
    settledSingleId ? s.elements.get(settledSingleId)?.type === 'portal' : false,
  );

  return (
    <div className="flex flex-col h-full w-full bg-white">
      {/* Top bar with breadcrumb, save status, and user info */}
      <div
        className={`flex items-center justify-between border-b border-gray-200 bg-white ${inPresentation ? 'hidden' : ''}`}
      >
        <div className="flex min-w-0 items-center">
          <button
            onClick={onBackToDashboard}
            className="shrink-0 whitespace-nowrap px-3 py-2 text-sm text-gray-500 hover:text-gray-700 border-r border-gray-200"
            title="Back to dashboard"
          >
            &larr; Projects
          </button>
          <Breadcrumb />
          <SaveIndicator status={saveStatus} />
        </div>
        {/* Narrower than 1280px: the less-used buttons go under "More" */}
        <div className="flex shrink-0 items-center gap-3 whitespace-nowrap pl-3 pr-3">
          {!canEditProject && (
            <span
              className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
              title="You have view access to this project"
              data-testid="view-only-badge"
            >
              View only
            </span>
          )}
          <PresenceAvatars />
          <button
            onClick={() => useUIStore.getState().setShowCommandPalette(true)}
            className="flex items-center gap-2 text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
            title="Jump to any shape or diagram, or run a command"
            aria-label="Search"
          >
            Search
            <kbd className="rounded bg-gray-100 px-1 text-[10px] text-gray-500">
              {shortcut('Mod+K')}
            </kbd>
          </button>
          {canEditProject && (
            <button
              onClick={openImportDialog}
              className="hidden xl:inline-block text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
              title="Import file"
            >
              Import
            </button>
          )}
          <button
            onClick={() => useUIStore.getState().toggleExportDialog()}
            className="hidden xl:inline-block text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
            title="Export diagram"
          >
            Export
          </button>
          <button
            onClick={() => useUIStore.getState().toggleVersionHistory()}
            className="hidden xl:inline-block text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
            title="Version history"
          >
            History
          </button>
          <CommentsButton />
          <ProposalsButton />
          <button
            onClick={() => usePresentStore.getState().setPanelOpen(!tourOpen)}
            className={`text-xs px-2 py-1 border rounded ${
              tourOpen
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-gray-300 text-gray-500 hover:text-gray-700'
            }`}
            title="Walk people through the map, level by level"
            aria-pressed={tourOpen}
          >
            Present
          </button>
          {canEditProject && (
            <>
              <button
                onClick={() => useRepoStore.getState().setDialogOpen(true)}
                className={`text-xs px-2 py-1 border rounded ${
                  repoDrift ? '' : 'hidden xl:inline-block'
                } ${
                  repoDrift
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-gray-300 text-gray-500 hover:text-gray-700'
                }`}
                title="Generate the map from a repository, and check it against the code"
              >
                Code{repoDrift ? ` · ${repoDrift} changes` : ''}
              </button>
              <button
                onClick={() => useUIStore.getState().toggleGitHubDialog()}
                className="hidden xl:inline-block text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
                title="GitHub connections"
              >
                GitHub
              </button>
              <button
                onClick={() => useUIStore.getState().toggleAgentChat()}
                className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
                title="AI Chat"
              >
                AI Chat
              </button>
            </>
          )}
          <div className="w-px h-4 bg-gray-300" />
          {canShare && (
            <button
              onClick={() => setShowShareDialog(true)}
              className="text-xs text-white bg-blue-600 hover:bg-blue-700 px-3 py-1 rounded"
            >
              Share
            </button>
          )}
          {canEditProject && (
            <button
              onClick={manualSave}
              className="hidden xl:inline-block text-xs text-gray-500 hover:text-gray-700 px-2 py-1 border border-gray-300 rounded"
            >
              Save
            </button>
          )}
          <MoreMenu
            className="xl:hidden"
            items={[
              ...(canEditProject
                ? [
                    {
                      id: 'import',
                      label: 'Import…',
                      hint: shortcut('Mod+O'),
                      run: openImportDialog,
                    },
                  ]
                : []),
              {
                id: 'export',
                label: 'Export…',
                hint: shortcut('Mod+Shift+E'),
                run: () => useUIStore.getState().toggleExportDialog(),
              },
              {
                id: 'history',
                label: 'Version history',
                hint: shortcut('Mod+S'),
                run: () => useUIStore.getState().toggleVersionHistory(),
              },
              ...(canEditProject
                ? [
                    {
                      id: 'code',
                      label: 'Code: map a repository',
                      run: () => useRepoStore.getState().setDialogOpen(true),
                    },
                    {
                      id: 'github',
                      label: 'GitHub connections',
                      run: () => useUIStore.getState().toggleGitHubDialog(),
                    },
                    { id: 'save', label: 'Save', run: manualSave },
                  ]
                : []),
            ]}
          />
          <NotificationBell />
          <span className="hidden xl:inline text-xs text-gray-500">{user?.name}</span>
          <button
            onClick={() => void signOut()}
            className="text-xs text-gray-400 hover:text-gray-600"
          >
            Sign out
          </button>
        </div>
      </div>

      {/* Share dialog */}
      {projectId && (
        <ShareDialog
          projectId={projectId}
          isOpen={showShareDialog}
          onClose={() => setShowShareDialog(false)}
        />
      )}

      {/* Main content area */}
      <div className="flex flex-1 min-h-0">
        {!inPresentation && <Toolbar />}
        {!inPresentation && <DiagramTreeSidebar />}

        {/* Canvas area with optional portal properties panel */}
        <div className="flex flex-1 relative">
          <Canvas interactionManagerRef={interactionManagerRef} />
          {!inPresentation && <EmptyCanvasHint />}
          <PresenterBanner />
          {inPresentation && (
            <Suspense fallback={null}>
              <PresentationOverlay />
            </Suspense>
          )}

          {/* Shape library: architecture shapes and cloud services */}
          {showLibrary && canEditProject && !inPresentation && (
            <div className="absolute left-2 top-2 z-30">
              <Suspense fallback={null}>
                <LibraryPanel />
              </Suspense>
            </div>
          )}

          {/* What's selected, floating over the canvas's right side (above
              the overview map and zoom controls): selecting never resizes
              the canvas or moves the view */}
          {!inPresentation && (
            <div
              data-testid="inspector"
              className="pointer-events-none absolute right-3 top-3 z-30 flex flex-col items-end gap-2"
              style={{ bottom: showMinimap ? 200 : 56 }}
            >
              {showPortalProperties && (
                <div className="pointer-events-auto">
                  <PortalProperties />
                </div>
              )}
              {/* The component the selected shape shows: atop the style
                  panel, or on its own when there's none (viewers) */}
              {settledSingleId && !(canEditProject && showStylePanel) && (
                <Suspense fallback={null}>
                  <ComponentPanel elementId={settledSingleId} canEdit={canEditProject} />
                </Suspense>
              )}
              {canEditProject && (
                <StylePanel
                  header={
                    settledSingleId ? (
                      <Suspense fallback={null}>
                        <ComponentPanel elementId={settledSingleId} canEdit embedded />
                      </Suspense>
                    ) : null
                  }
                />
              )}
            </div>
          )}
        </div>

        {!inPresentation && (
          <>
            {canEditProject && <LayerPanel />}
            {showVersionHistory && (
              <Suspense fallback={null}>
                <VersionHistoryPanel />
              </Suspense>
            )}
            <CommentsPanel />
            {proposalsOpen && (
              <Suspense fallback={null}>
                <ProposalsPanel />
              </Suspense>
            )}
            {tourOpen && (
              <Suspense fallback={null}>
                <TourPanel />
              </Suspense>
            )}
            {showAgentChat && canEditProject && (
              <Suspense fallback={null}>
                <AgentPanel />
              </Suspense>
            )}
          </>
        )}
      </div>

      {/* Overlays */}
      {repoDialogOpen && (
        <Suspense fallback={null}>
          <RepoMapDialog />
        </Suspense>
      )}
      <Toaster />
      {showCommandPalette && (
        <Suspense fallback={<PaletteLoading onClose={closeCommandPalette} />}>
          <CommandPalette onClose={closeCommandPalette} />
        </Suspense>
      )}
      {showShortcuts && (
        <ShortcutsDialog onClose={() => useUIStore.getState().setShowShortcuts(false)} />
      )}
      {showMermaidDialog && (
        <Suspense fallback={null}>
          <MermaidDialog onClose={() => useUIStore.getState().setShowMermaidDialog(false)} />
        </Suspense>
      )}
      {showExportDialog && (
        <Suspense fallback={null}>
          <ExportDialog />
        </Suspense>
      )}
      <ImportHandler />
      <GitHubConnectDialog />
      <AgentAccessHost />
      <TemplateDialogHost />
    </div>
  );
}

/** ⌘K → Insert a template…, or "Use a template" on an empty map. */
function TemplateDialogHost() {
  const open = useUIStore((s) => s.showTemplateDialog);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <TemplateDialog />
    </Suspense>
  );
}

/** "Connect a coding agent" (MCP tokens), opened from the dashboard, ⌘K or the proposals panel. */
function AgentAccessHost() {
  const open = useUIStore((s) => s.showAgentAccess);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <AgentAccessDialog />
    </Suspense>
  );
}

/**
 * Header toggle for map updates proposed by coding agents: only there when
 * something is waiting (or the panel is open), with how many.
 */
function ProposalsButton() {
  const count = useProposalsStore((s) => s.proposals.length);
  const panelOpen = useProposalsStore((s) => s.panelOpen);
  if (count === 0 && !panelOpen) return null;
  return (
    <button
      onClick={() => useProposalsStore.getState().setPanelOpen(!panelOpen)}
      className={`text-xs px-2 py-1 border rounded ${
        panelOpen
          ? 'border-violet-400 bg-violet-100 text-violet-900'
          : 'border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100'
      }`}
      title="Map updates proposed by coding agents, waiting for review"
      aria-pressed={panelOpen}
    >
      Proposals{count > 0 ? ` · ${count}` : ''}
    </button>
  );
}

/** Load a project into the editor stores; optionally open a nested diagram. */
/** Header toggle for the comments panel, with the number of open threads. */
function CommentsButton() {
  const threads = useCommentsStore((s) => s.threads);
  const panelOpen = useCommentsStore((s) => s.panelOpen);
  const open = useMemo(
    () => Array.from(threads.values()).filter((t) => !t.resolvedAt).length,
    [threads],
  );
  return (
    <button
      onClick={() => useCommentsStore.getState().setPanelOpen(!panelOpen)}
      className={`text-xs px-2 py-1 border rounded ${
        panelOpen
          ? 'border-blue-300 bg-blue-50 text-blue-700'
          : 'border-gray-300 text-gray-500 hover:text-gray-700'
      }`}
      title="Comments (C to add one)"
      aria-pressed={panelOpen}
    >
      Comments{open > 0 ? ` · ${open}` : ''}
    </button>
  );
}

async function loadProject(projectId: string, diagramId: string | null): Promise<void> {
  stopJournal();
  const { project } = await apiGetProject(projectId);
  if (!project.rootDiagramId) throw new Error('Project has no root diagram');
  usePermissionStore.getState().setRole((project.role as ProjectRole | undefined) ?? 'viewer');

  // The whole hierarchy (titles/structure); elements load per diagram on open
  const response = await apiListDiagrams(projectId);
  const newDiagrams = new Map<string, Diagram>();
  for (const d of response.diagrams) {
    const diagram = toDiagram(d);
    newDiagrams.set(diagram.id, diagram);
  }

  resetDiagramSync(newDiagrams.keys());
  resetSaveTracking();

  const rootId = project.rootDiagramId;
  const rootResponse = await apiGetDiagram(rootId);
  const elements = rootResponse.diagram.elements as MavisElement[];
  useElementsStore.getState().setElements(elements);
  markDiagramLoaded(rootId);
  recordSaved(rootId, elements, newDiagrams.get(rootId)?.updatedAt);

  useDiagramStore.setState({
    diagrams: newDiagrams,
    activeDiagramId: rootId,
    diagramPath: [rootId],
    viewportCache: new Map(),
  });
  // Deep link into a nested diagram
  if (diagramId && diagramId !== rootId && newDiagrams.has(diagramId)) {
    useDiagramStore.getState().navigateToDiagram(diagramId);
  }

  // Edits a previous session couldn't save (tab closed offline, crash...):
  // bring them back if nobody changed those elements since
  const userId = useAuthStore.getState().user?.id;
  if (userId) {
    const journal = await readJournal(userId, projectId);
    // Nested diagrams drawn here that never reached the server come back
    // first, so the shapes drawn in them have somewhere to go
    const recreated = recreateDiagrams(journal.diagrams);
    const fresh = new Set(recreated.map((d) => d.id));
    const known = useDiagramStore.getState().diagrams;
    const saved = journal.entries.filter((e) => known.has(e.diagramId));
    const levels = Array.from(new Set(saved.map((e) => e.diagramId))).filter(
      (d) => d !== rootId && !fresh.has(d),
    );
    // A level that doesn't load keeps its edits until it does
    const failed = new Set<string>();
    await Promise.all(levels.map((d) => loadDiagramElements(d).catch(() => failed.add(d))));
    const { pending, result } = applyJournal(saved, (d) => !failed.has(d));
    startJournal(userId, projectId, pending, journal.adopted, recreated);
    // Created on the server meanwhile? Then the journal can let go of them
    for (const d of recreated) {
      ensureDiagramOnServer(d)
        .then(() => diagramConfirmed(d.id))
        .catch(() => {
          // Still offline: autosave creates it with its first save
        });
    }
    announceRestore(result);
  }

  // ?template=… / ?start=repo (a project just created from the dashboard)
  captureStartupAction(projectId);

  // Comments for every level; ?thread=… (from a notification or a copied
  // link) opens that thread once the canvas is up
  const threadId = new URLSearchParams(window.location.search).get('thread');
  useCommentsStore.setState({ pendingThreadId: threadId });
  void useCommentsStore.getState().load(projectId);
  useProposalsStore.getState().reset();
  void useProposalsStore.getState().load(projectId);
  // The architecture model (component panel, renames everywhere)
  void useModelStore.getState().load(projectId);
  // ?proposals=open (from a pull request comment) shows what's waiting for review
  if (new URLSearchParams(window.location.search).has('proposals')) {
    useProposalsStore.getState().setPanelOpen(true);
  }
  useRepoStore.getState().setSource(project.repoSource ?? null);
  // Someone may already be presenting
  usePresentStore.setState({ stops: [], presenting: false, following: false, remote: null });
  void usePresentStore.getState().loadTour();
  void usePresentStore.getState().refreshRemote();
}

export default function App() {
  const { isAuthenticated, isLoading, initialize } = useAuthStore();
  const route = useRoute();
  const [openedProjectId, setOpenedProjectId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  useEffect(() => {
    initialize();
  }, [initialize]);

  // /share/:token → join the project, then open it
  useEffect(() => {
    if (!isAuthenticated || route.name !== 'share') return;
    let cancelled = false;
    apiJoinViaShareLink(route.token)
      .then(({ projectId, role }) => {
        if (cancelled) return;
        toast(`You now have ${role === 'viewer' ? 'view' : 'edit'} access`, 'success');
        navigate(projectPath(projectId), { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        toast(`This share link doesn't work: ${err instanceof Error ? err.message : err}`, 'error');
        navigate('/', { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, route]);

  // /invite/:token → accept (as the invited email), then open what it's for
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const inviteToken = route.name === 'invite' ? route.token : null;
  useEffect(() => {
    if (!inviteToken || isAuthenticated) return;
    let cancelled = false;
    apiGetInvite(inviteToken)
      .then(({ invite }) => !cancelled && setInviteInfo(invite))
      .catch(() => !cancelled && setInviteInfo(null));
    return () => {
      cancelled = true;
    };
  }, [inviteToken, isAuthenticated]);
  useEffect(() => {
    if (!isAuthenticated || !inviteToken) return;
    let cancelled = false;
    apiAcceptInvite(inviteToken)
      .then(({ kind, targetId }) => {
        // The invite went to their address, so the server now counts it as confirmed
        const user = useAuthStore.getState().user;
        if (user && !user.emailVerified) {
          useAuthStore.setState({ user: { ...user, emailVerified: true } });
        }
        if (cancelled) return;
        toast(
          kind === 'project' ? "You've joined the project" : "You've joined the workspace",
          'success',
        );
        navigate(
          kind === 'project'
            ? projectPath(targetId)
            : `/?workspace=${encodeURIComponent(targetId)}`,
          {
            replace: true,
          },
        );
      })
      .catch((err) => {
        if (cancelled) return;
        toast(err instanceof Error ? err.message : "This invite doesn't work", 'error');
        navigate('/', { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, inviteToken]);

  // /p/:projectId[/d/:diagramId] → load the project once
  const routeProjectId = route.name === 'project' ? route.projectId : null;
  const routeDiagramId = route.name === 'project' ? route.diagramId : null;
  useEffect(() => {
    if (!isAuthenticated || !routeProjectId || routeProjectId === openedProjectId) return;
    let cancelled = false;
    loadProject(routeProjectId, routeDiagramId)
      .then(() => {
        if (!cancelled) {
          setOpenError(null);
          setOpenedProjectId(routeProjectId);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to open project:', err);
        setOpenError(err instanceof Error ? err.message : 'Failed to open project');
        toast("Couldn't open that project", 'error');
        navigate('/', { replace: true });
      });
    return () => {
      cancelled = true;
    };
    // Only the project id triggers a (re)load; diagram changes are handled in the editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, routeProjectId, openedProjectId]);

  const handleOpenProject = useCallback((projectId: string) => {
    navigate(projectPath(projectId));
  }, []);

  const handleBackToDashboard = useCallback(() => {
    setOpenedProjectId(null);
    navigate('/');
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-gray-500">Loading...</div>
      </div>
    );
  }

  // The confirmation and reset links work signed in or out
  if (route.name === 'verifyEmail') return <VerifyEmailPage />;
  if (route.name === 'resetPassword') {
    return (
      <>
        <ResetPasswordPage />
        <Toaster />
      </>
    );
  }

  if (!isAuthenticated) {
    // Keyed: once the invite details arrive, open on "sign up" (it usually is a new account)
    return (
      <LoginPage
        key={inviteInfo ? 'invite' : 'plain'}
        sharedLink={route.name === 'share'}
        invite={inviteInfo}
      />
    );
  }

  // A coding agent signing in through the browser (after signing in here, if need be)
  if (route.name === 'connectAgent') return <ConnectAgentPage />;

  if (route.name === 'project' && openedProjectId === route.projectId) {
    return <EditorView onBackToDashboard={handleBackToDashboard} />;
  }

  if (route.name === 'project' || route.name === 'share' || route.name === 'invite') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-gray-500">{openError ?? 'Opening…'}</div>
        <Toaster />
      </div>
    );
  }

  return (
    <>
      <Dashboard onOpenProject={handleOpenProject} />
      <AgentAccessHost />
      <Toaster />
    </>
  );
}
