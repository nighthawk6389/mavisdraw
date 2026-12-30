import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  ChevronLeft,
  CloudOff,
  Code2,
  Download,
  GitBranch,
  History,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Presentation,
  Search,
  Sparkles,
  Upload,
  UserPlus,
  Check,
  AlertCircle,
} from 'lucide-react';
import Breadcrumb from './Breadcrumb';
import NotificationBell from '../comments/NotificationBell';
import PresenceAvatars from '../collaboration/PresenceAvatars';
import IconButton, { CountBadge } from '../ui/IconButton';
import Menu, { type MenuItem } from '../ui/Menu';
import { LogoMark } from '../ui/Logo';
import AccountMenu from '../ui/AccountMenu';
import { useUIStore } from '../../stores/uiStore';
import { usePresentStore } from '../../stores/presentStore';
import { useRepoStore } from '../../repo/repoStore';
import { useCommentsStore } from '../../stores/commentsStore';
import { useProposalsStore } from '../../stores/proposalsStore';
import { useJournalStore } from '../../services/offlineJournal';
import { openImportDialog } from '../export/ImportHandler';
import { shortcut } from '../../utils/platform';
import { useNarrow } from '../../hooks/useNarrow';
import type { SaveStatus } from '../../hooks/useAutoSave';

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

/** Saving, saved, or kept on this device until the connection is back. */
function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  const pending = useJournalStore((s) => s.pending);
  const online = useOnline();
  // Edits that exist only on this device: say so plainly (they're safe, and
  // will be saved when the connection is back)
  if (pending > 0 && (!online || status === 'error')) {
    return (
      <span
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ui-warning/10 px-2.5 py-1 text-xs font-medium text-ui-warning"
        data-testid="offline-indicator"
        title="Your changes are stored in this browser and will be saved when you're back online, even if you close the tab."
      >
        <CloudOff size={13} aria-hidden="true" />
        {online ? 'Not saved yet' : 'Offline'}
        <span className="max-md:sr-only">
          {' '}
          · {pending} {pending === 1 ? 'change' : 'changes'} kept on this device
        </span>
      </span>
    );
  }
  if (status === 'idle') return null;
  if (status === 'saving') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 px-1 text-xs text-ui-subtle">
        <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        <span className="max-sm:sr-only">Saving…</span>
      </span>
    );
  }
  if (status === 'saved') {
    return (
      <span
        key="saved"
        className="inline-flex shrink-0 animate-fade-in items-center gap-1 px-1 text-xs text-ui-subtle"
      >
        <Check size={13} className="text-ui-success" aria-hidden="true" />
        <span className="max-sm:sr-only">Saved</span>
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 px-1 text-xs font-medium text-ui-danger">
      <AlertCircle size={13} aria-hidden="true" />
      <span className="max-sm:sr-only">Save failed</span>
      <button
        type="button"
        onClick={onRetry}
        className="rounded px-1 underline underline-offset-2 hover:bg-ui-hover"
      >
        Retry
      </button>
    </span>
  );
}

/** Comments, with the number of open threads. */
function CommentsButton() {
  const threads = useCommentsStore((s) => s.threads);
  const panelOpen = useCommentsStore((s) => s.panelOpen);
  const open = useMemo(
    () => Array.from(threads.values()).filter((t) => !t.resolvedAt).length,
    [threads],
  );
  return (
    <IconButton
      icon={MessageSquare}
      label={`Comments${open > 0 ? ` · ${open}` : ''}`}
      shortcut="C"
      pressed={panelOpen}
      onClick={() => useCommentsStore.getState().setPanelOpen(!panelOpen)}
      badge={<CountBadge count={open} />}
    />
  );
}

/**
 * Map updates proposed by coding agents: only there when something is
 * waiting (or the panel is open), with how many.
 */
function ProposalsButton() {
  const count = useProposalsStore((s) => s.proposals.length);
  const panelOpen = useProposalsStore((s) => s.panelOpen);
  if (count === 0 && !panelOpen) return null;
  return (
    <IconButton
      icon={Bot}
      label={`Proposals${count > 0 ? ` · ${count}` : ''}`}
      pressed={panelOpen}
      onClick={() => useProposalsStore.getState().setPanelOpen(!panelOpen)}
      badge={<CountBadge count={count} tone="violet" />}
    />
  );
}

/**
 * The editor's top bar: where you are (back to projects, the diagram's
 * path, whether it's saved), search in the middle where it stays put, who's
 * here, the tools used all the time (comments, presenting, AI), Share,
 * notifications and your account. Files, history and code are named under
 * More; on a phone, search, presenting and AI join them.
 */
export default function EditorTopBar({
  onBack,
  saveStatus,
  onSave,
  canEdit,
  canShare,
  onShare,
  hidden,
}: {
  onBack: () => void;
  saveStatus: SaveStatus;
  onSave: () => void;
  canEdit: boolean;
  canShare: boolean;
  onShare: () => void;
  hidden: boolean;
}) {
  const tourOpen = usePresentStore((s) => s.panelOpen);
  const repoDrift = useRepoStore((s) => (s.drift ? s.drift.length - s.applied.size : 0));
  const agentOpen = useUIStore((s) => s.showAgentChat);
  const narrow = useNarrow();

  const more: MenuItem[] = [
    // On a phone these have no room of their own: the map's name needs it
    ...(narrow
      ? [
          {
            id: 'search',
            label: 'Search',
            icon: Search,
            run: () => useUIStore.getState().setShowCommandPalette(true),
          },
          {
            id: 'present',
            label: 'Present',
            icon: Presentation,
            run: () => usePresentStore.getState().setPanelOpen(!tourOpen),
          },
          ...(canEdit
            ? [
                {
                  id: 'ai',
                  label: 'AI chat',
                  icon: Sparkles,
                  run: () => useUIStore.getState().toggleAgentChat(),
                },
              ]
            : []),
        ]
      : []),
    ...(canEdit
      ? [
          {
            id: 'import',
            label: 'Import…',
            icon: Upload,
            separated: narrow,
            hint: shortcut('Mod+O'),
            run: openImportDialog,
          },
        ]
      : []),
    {
      id: 'export',
      label: 'Export…',
      icon: Download,
      hint: shortcut('Mod+Shift+E'),
      run: () => useUIStore.getState().toggleExportDialog(),
    },
    {
      id: 'history',
      label: 'Version history',
      icon: History,
      hint: shortcut('Mod+S'),
      run: () => useUIStore.getState().toggleVersionHistory(),
    },
    ...(canEdit
      ? [
          {
            id: 'code',
            label: 'Map a repository…',
            icon: Code2,
            separated: true,
            run: () => useRepoStore.getState().setDialogOpen(true),
          },
          {
            id: 'github',
            label: 'GitHub connections…',
            icon: GitBranch,
            run: () => useUIStore.getState().toggleGitHubDialog(),
          },
        ]
      : []),
  ];

  return (
    <header
      className={`ui-chrome relative z-40 grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-ui-border bg-ui-surface px-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] ${
        hidden ? 'hidden' : ''
      }`}
    >
      {/* Where you are */}
      <div className="flex min-w-0 items-center gap-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Projects"
          data-tip="All projects"
          className="group relative flex h-8 shrink-0 items-center gap-1 rounded-lg pl-1 pr-2 text-ui-muted transition-colors hover:bg-ui-hover hover:text-ui-fg"
        >
          <ChevronLeft
            size={15}
            aria-hidden="true"
            className="transition-transform duration-150 group-hover:-translate-x-0.5"
          />
          <LogoMark size={22} />
        </button>
        <span className="mx-1 h-5 w-px shrink-0 bg-ui-border max-sm:hidden" aria-hidden="true" />
        <Breadcrumb />
        <SaveIndicator status={saveStatus} onRetry={onSave} />
      </div>

      {/* Find anything */}
      <button
        type="button"
        onClick={() => useUIStore.getState().setShowCommandPalette(true)}
        aria-label="Search"
        className="hidden h-8 w-56 shrink items-center gap-2 rounded-lg border border-ui-border bg-ui-sunken px-2.5 text-[13px] text-ui-subtle transition-colors hover:border-ui-border-strong hover:bg-ui-surface hover:text-ui-muted lg:flex xl:w-64"
        title="Jump to any shape or diagram, or run a command"
      >
        <Search size={14} aria-hidden="true" />
        <span className="flex-1 text-left">Search</span>
        <kbd className="ui-kbd">{shortcut('Mod+K')}</kbd>
      </button>

      {/* The project's tools, who's here, sharing, you */}
      <div className="flex items-center justify-end gap-0.5">
        {!canEdit && (
          <span
            className="mr-1 rounded-full bg-ui-warning/10 px-2 py-0.5 text-xs font-medium text-ui-warning"
            title="You have view access to this project"
            data-testid="view-only-badge"
          >
            View only
          </span>
        )}
        <PresenceAvatars />
        <IconButton
          icon={Search}
          label="Search"
          shortcut={shortcut('Mod+K')}
          className="max-sm:hidden lg:hidden"
          onClick={() => useUIStore.getState().setShowCommandPalette(true)}
        />
        <CommentsButton />
        <ProposalsButton />
        <IconButton
          icon={Presentation}
          label="Present"
          pressed={tourOpen}
          className="max-sm:hidden"
          onClick={() => usePresentStore.getState().setPanelOpen(!tourOpen)}
        />
        {canEdit && repoDrift > 0 && (
          <IconButton
            icon={Code2}
            label={`Code · ${repoDrift} changes`}
            onClick={() => useRepoStore.getState().setDialogOpen(true)}
            badge={<CountBadge count={repoDrift} tone="warning" />}
          />
        )}
        {canEdit && (
          <IconButton
            icon={Sparkles}
            label="AI chat"
            pressed={agentOpen}
            className="max-sm:hidden"
            onClick={() => useUIStore.getState().toggleAgentChat()}
          />
        )}
        <Menu
          label="More"
          tip="Import, export, history…"
          trigger={<MoreHorizontal size={17} strokeWidth={1.75} aria-hidden="true" />}
          items={more}
        />
        {canShare && (
          <button type="button" onClick={onShare} className="ui-btn ui-btn-primary mx-1.5">
            <UserPlus size={15} aria-hidden="true" />
            <span className="max-sm:sr-only">Share</span>
          </button>
        )}
        <NotificationBell />
        <AccountMenu />
      </div>
    </header>
  );
}
