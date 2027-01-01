import React, { useRef, useMemo, useEffect, useState, useCallback, Suspense } from 'react';
import Canvas from './components/canvas/Canvas';
import { lazyPanel, prefetchPanels } from './utils/lazyPanel';

// Heavy, rarely-open panels load on first use
const ExportDialog = lazyPanel(() => import('./components/export/ExportDialog'), 'Export');
const ComponentPanel = lazyPanel(
  () => import('./components/model/ComponentPanel'),
  'The details panel',
);
const AgentPanel = lazyPanel(() => import('./components/agent/AgentPanel'), 'AI chat');
const LibraryPanel = lazyPanel(
  () => import('./components/library/LibraryPanel'),
  'The shape library',
);
const VersionHistoryPanel = lazyPanel(
  () => import('./components/version/VersionHistoryPanel'),
  'Version history',
);
const TourPanel = lazyPanel(() => import('./components/present/TourPanel'), 'Presenting');
const RepoMapDialog = lazyPanel(() => import('./components/repo/RepoMapDialog'), 'Code');
const PresentationOverlay = lazyPanel(
  () => import('./components/present/PresentationOverlay'),
  'Presenting',
);
const CommandPalette = lazyPanel(() => import('./components/command/CommandPalette'), 'Search');
const ImportDialog = lazyPanel(() => import('./components/export/ImportDialog'), 'Mermaid import');
const MiroImportDialog = lazyPanel(
  () => import('./components/miro/MiroImportDialog'),
  'Miro import',
);
const ProposalsPanel = lazyPanel(() => import('./components/agent/ProposalsPanel'), 'Proposals');
const AgentAccessDialog = lazyPanel(
  () => import('./components/agent/AgentAccessDialog'),
  'Connecting a coding agent',
);
const TemplateDialog = lazyPanel(
  () => import('./components/templates/TemplateDialog'),
  'Templates',
);
import Toolbar from './components/toolbar/Toolbar';
import PaletteLoading from './components/command/PaletteLoading';
import ShortcutsDialog from './components/command/ShortcutsDialog';
import StylePanel from './components/toolbar/StylePanel';
import LayerPanel from './components/toolbar/LayerPanel';
import EditorTopBar from './components/navigation/EditorTopBar';
import DiagramTreeSidebar from './components/navigation/DiagramTreeSidebar';
import PortalProperties from './components/elements/PortalProperties';
import ImportHandler from './components/export/ImportHandler';
import CommentsPanel from './components/comments/CommentsPanel';
import PresenterBanner from './components/present/PresenterBanner';
import OffMapNotice from './components/navigation/OffMapNotice';
import { usePresentStore } from './stores/presentStore';
import { useRepoStore } from './repo/repoStore';
import GitHubConnectDialog from './components/github/GitHubConnectDialog';
import ShareDialog from './components/collaboration/ShareDialog';
import { useKeyboard } from './hooks/useKeyboard';
import { useClipboard } from './hooks/useClipboard';
import { isCompact, useCompact } from './hooks/useNarrow';
import { installDiagramAsCodePaste } from './import/diagramAsCode';
import { installScenePaste } from './import/importText';
import Toaster from './components/ui/Toaster';
import { getCanvasController } from './components/canvas/canvasController';
import { useAutoSnapshot } from './hooks/useAutoSnapshot';
import { useAutoSave } from './hooks/useAutoSave';
import { useSelectionStore } from './stores/selectionStore';
import { useToolStore } from './stores/toolStore';
import { useElementsStore } from './stores/elementsStore';
import { useAuthStore } from './stores/authStore';
import { useUIStore } from './stores/uiStore';
import { useDiagramStore } from './stores/diagramStore';
import LoginPage from './routes/login';
import VerifyEmailPage from './routes/verifyEmail';
import SharedMapPage from './routes/sharedMap';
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
import { followMovedLevels } from './services/levelMoves';
import { recordSaved, recordSavedMeta, resetSaveTracking } from './services/saveTracker';
import { goToShape } from './editor/findShape';
import { keepOneSidePanel } from './stores/sidePanels';
import type { MavisElement, Diagram } from '@mavisdraw/types';

const closeCommandPalette = () => useUIStore.getState().setShowCommandPalette(false);

function EditorView({ onBackToDashboard }: { onBackToDashboard: () => void }) {
  const interactionManagerRef = useRef<{ setSpacePressed: (p: boolean) => void } | null>(null);
  useKeyboard(interactionManagerRef);
  useClipboard();
  // (A map first: its Markdown can have a Mermaid diagram in it)
  useEffect(() => installScenePaste(), []);
  useEffect(() => installDiagramAsCodePaste(), []);
  // Warm every panel's code once the editor is idle (the ⌘K palette first:
  // until then, what's typed into it waits in its loading search box), so a
  // connection that drops later doesn't leave any of them unopenable
  useEffect(() => {
    const load = () => prefetchPanels();
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(load, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(load, 300);
    return () => clearTimeout(id);
  }, []);
  useAutoSnapshot();
  useEffect(() => keepOneSidePanel(), []);

  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);

  const { saveStatus, manualSave } = useAutoSave(activeDiagramId);
  const showAgentChat = useUIStore((s) => s.showAgentChat);
  // Once opened it stays (hidden): the conversation isn't lost, nor an answer
  // cut short, when another panel takes its place
  const [agentOpened, setAgentOpened] = useState(false);
  if (showAgentChat && !agentOpened) setAgentOpened(true);
  const showExportDialog = useUIStore((s) => s.showExportDialog);
  const showCommandPalette = useUIStore((s) => s.showCommandPalette);
  const showImportDialog = useUIStore((s) => s.showImportDialog);
  const miroImport = useUIStore((s) => s.miroImport);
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
  const canShare = role === 'owner' || role === 'admin';

  // A project with several diagrams opens with its diagram tree; one with a
  // single diagram gives the room to the canvas (until someone chooses)
  const diagramCount = diagrams.size;
  const treeDecidedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!projectId || treeDecidedFor.current === projectId) return;
    treeDecidedFor.current = projectId;
    // (On a phone it would cover the map)
    if (!isCompact()) useUIStore.getState().openDiagramTreeFor(diagramCount);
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

  // A nested diagram goes where its card goes
  useEffect(() => followMovedLevels(), []);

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
          getCanvasController()?.zoomToFit({ instant: true });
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
  // Details come once a shape has its name, and leave the canvas clear while
  // the next one is drawn
  const naming = useSelectionStore((s) => s.naming);
  const isNew = useSelectionStore((s) => s.made !== null);
  const drawing = useToolStore((s) => s.activeTool !== 'select' && s.activeTool !== 'hand');
  const compact = useCompact();
  const showPortalProperties = useElementsStore((s) =>
    settledSingleId ? s.elements.get(settledSingleId)?.type === 'portal' : false,
  );

  return (
    <div className="flex flex-col h-full w-full bg-ui-surface">
      <EditorTopBar
        onBack={onBackToDashboard}
        saveStatus={saveStatus}
        onSave={manualSave}
        canEdit={canEditProject}
        canShare={canShare}
        onShare={() => setShowShareDialog(true)}
        hidden={inPresentation}
      />

      {/* Share dialog */}
      {projectId && (
        <ShareDialog
          projectId={projectId}
          isOpen={showShareDialog}
          onClose={() => setShowShareDialog(false)}
        />
      )}

      {/* Main content area */}
      <div className="relative flex min-h-0 flex-1 overflow-clip">
        {!inPresentation && <DiagramTreeSidebar />}

        {/* Canvas area with optional portal properties panel */}
        <div className="relative flex flex-1 overflow-clip">
          <Canvas interactionManagerRef={interactionManagerRef} />
          {/* The tools, floating over the canvas's left side */}
          {!inPresentation && (
            <div
              data-over-canvas
              className={`pointer-events-none absolute z-40 flex ${
                compact
                  ? 'inset-x-2 bottom-2 justify-center sm:justify-start'
                  : 'bottom-3 left-3 top-3 items-start'
              }`}
            >
              <Toolbar />
            </div>
          )}
          {!inPresentation && <EmptyCanvasHint />}
          <PresenterBanner />
          {!inPresentation && <OffMapNotice />}
          {inPresentation && (
            <Suspense fallback={null}>
              <PresentationOverlay />
            </Suspense>
          )}

          {/* Shape library: architecture shapes and cloud services */}
          {showLibrary && canEditProject && !inPresentation && (
            <div
              className={`absolute z-30 ${
                compact ? 'inset-x-2 bottom-[68px] top-2' : 'left-[64px] top-3 coarse:left-[72px]'
              }`}
            >
              <Suspense fallback={null}>
                <LibraryPanel />
              </Suspense>
            </div>
          )}

          {/* What's selected, floating over the canvas's right side (above
              the overview map and zoom controls): selecting never resizes
              the canvas or moves the view. On a phone it's a sheet over the
              tools, when asked for (the selection's Style button): there
              it would cover what was just tapped */}
          {!inPresentation && (
            <div
              data-testid="inspector"
              data-over-canvas
              className={`absolute right-3 top-3 z-30 flex-col items-end gap-2 max-sm:left-2 max-sm:right-2 max-sm:top-auto max-sm:max-h-[42%] ${
                compact && canEditProject && !showStylePanel ? 'hidden' : 'flex'
              } ${
                compact
                  ? 'overflow-y-auto overscroll-contain rounded-island empty:hidden max-sm:*:w-full *:shrink-0'
                  : 'pointer-events-none'
              }`}
              style={{ bottom: compact ? 68 : showMinimap ? 200 : 56 }}
            >
              {showPortalProperties && (
                <div className="pointer-events-auto">
                  <PortalProperties />
                </div>
              )}
              {/* The component the selected shape shows: under its style,
                  or on its own when there's no style panel (viewers) */}
              {settledSingleId &&
                !naming &&
                !isNew &&
                !drawing &&
                !(canEditProject && showStylePanel) && (
                  <Suspense fallback={null}>
                    <ComponentPanel elementId={settledSingleId} canEdit={canEditProject} />
                  </Suspense>
                )}
              {canEditProject && (
                <StylePanel
                  details={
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
            {agentOpened && canEditProject && (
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
      {showImportDialog && (
        <Suspense fallback={null}>
          <ImportDialog onClose={() => useUIStore.getState().setShowImportDialog(false)} />
        </Suspense>
      )}
      {miroImport !== null && (
        <Suspense fallback={null}>
          <MiroImportDialog
            link={miroImport}
            onClose={() => useUIStore.getState().setMiroImport(null)}
          />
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
 * Load a project into the editor stores; optionally open a nested diagram.
 * Once it's no longer `wanted` (left, or another opened, while it loaded) it
 * stops: the stores hold what's open now.
 */
async function loadProject(
  projectId: string,
  diagramId: string | null,
  wanted: () => boolean,
): Promise<void> {
  stopJournal();
  const { project } = await apiGetProject(projectId);
  if (!wanted()) return;
  if (!project.rootDiagramId) throw new Error('Project has no root diagram');
  usePermissionStore.getState().setRole((project.role as ProjectRole | undefined) ?? 'viewer');

  // The whole hierarchy (titles/structure); elements load per diagram on open
  const response = await apiListDiagrams(projectId);
  if (!wanted()) return;
  const newDiagrams = new Map<string, Diagram>();
  for (const d of response.diagrams) {
    const diagram = toDiagram(d);
    newDiagrams.set(diagram.id, diagram);
  }

  const rootId = project.rootDiagramId;
  const rootResponse = await apiGetDiagram(rootId);
  if (!wanted()) return;
  resetDiagramSync(newDiagrams.keys());
  resetSaveTracking();
  for (const d of newDiagrams.values()) recordSavedMeta(d);
  const elements = rootResponse.diagram.elements as MavisElement[];
  useElementsStore.getState().setElements(elements);
  markDiagramLoaded(rootId, rootResponse.diagram.updatedAt);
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
    if (!wanted()) return;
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
    if (!wanted()) return;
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
  openOnShape();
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

/** ?shape=… (a link to a shape): open on it, once, and leave the address to the diagram. */
function openOnShape(): void {
  const params = new URLSearchParams(window.location.search);
  const shapeId = params.get('shape');
  if (!shapeId) return;
  params.delete('shape');
  const rest = params.toString();
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
  void goToShape(useDiagramStore.getState().activeDiagramId, shapeId);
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
    loadProject(routeProjectId, routeDiagramId, () => !cancelled)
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
      <div className="min-h-screen flex items-center justify-center bg-ui-sunken">
        <div className="text-ui-subtle">Loading...</div>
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

  if (!isAuthenticated && route.name === 'share' && !route.signIn) {
    return <SharedMapPage key={route.token} token={route.token} />;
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
      <div className="min-h-screen flex items-center justify-center bg-ui-sunken">
        <div className="text-ui-subtle">{openError ?? 'Opening…'}</div>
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
