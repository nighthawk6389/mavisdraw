import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Bot,
  Building2,
  Clock,
  Copy,
  Ellipsis,
  Folder,
  FolderInput,
  FolderPlus,
  GitBranch,
  PencilLine,
  Plus,
  Search,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import AccountMenu from '../components/ui/AccountMenu';
import Menu, { type MenuItem } from '../components/ui/Menu';
import ConfirmEmailBanner from '../components/auth/ConfirmEmailBanner';
import { navigate, projectPath } from '../routing';
import {
  apiListProjects,
  apiCreateProject,
  apiDeleteProject,
  apiDuplicateProject,
  apiListWorkspaces,
  apiCreateWorkspace,
  apiUpdateProject,
  apiFetch,
  type ProjectResponse,
  type WorkspaceResponse,
} from '../services/api';
import WorkspaceMembersDialog from '../components/dashboard/WorkspaceMembersDialog';
import { useUIStore } from '../stores/uiStore';
import { useCanvasStyleStore } from '../stores/canvasStyleStore';
import { useThemeStore } from '../stores/themeStore';
import NotificationBell from '../components/comments/NotificationBell';
import Select from '../components/ui/Select';
import TemplateCards, { BLANK, TemplatePicture } from '../components/templates/TemplateCards';
import { SAMPLE_TEMPLATE_ID, findTemplate } from '../templates/templates';
import { editedWhen } from '../utils/editedWhen';

interface DashboardProps {
  onOpenProject: (projectId: string) => void;
}

/** Where a project lives on the dashboard. */
type Space =
  | { kind: 'recent' }
  | { kind: 'personal' }
  | { kind: 'shared' }
  | { kind: 'workspace'; id: string };

/** A space as one word, to pick it from a list. */
const spaceId = (s: Space) => (s.kind === 'workspace' ? `workspace:${s.id}` : s.kind);

/** A project created without a name. */
const UNTITLED = 'Untitled map';

const isOwner = (p: ProjectResponse) => !p.role || p.role === 'owner';

function inSpace(p: ProjectResponse, space: Space): boolean {
  if (space.kind === 'recent') return true;
  if (space.kind === 'workspace') return p.workspaceId === space.id;
  if (p.workspaceId) return false;
  return space.kind === 'personal' ? isOwner(p) : !isOwner(p);
}

function initialSpace(): Space {
  const ws = new URLSearchParams(window.location.search).get('workspace');
  return ws ? { kind: 'workspace', id: ws } : { kind: 'recent' };
}

export default function Dashboard({ onOpenProject }: DashboardProps) {
  const [projects, setProjects] = useState<ProjectResponse[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceResponse[]>([]);
  const [space, setSpace] = useState<Space>(initialSpace);
  const [isLoading, setIsLoading] = useState(true);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newTemplate, setNewTemplate] = useState(BLANK);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [membersOf, setMembersOf] = useState<WorkspaceResponse | null>(null);
  const [moving, setMoving] = useState<ProjectResponse | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const [p, w] = await Promise.all([
        apiListProjects(),
        apiListWorkspaces().catch(() => ({ workspaces: [] as WorkspaceResponse[] })),
      ]);
      setProjects(p.projects);
      setWorkspaces(w.workspaces);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const currentWorkspace =
    space.kind === 'workspace' ? (workspaces.find((w) => w.id === space.id) ?? null) : null;
  const title =
    space.kind === 'recent'
      ? 'Recent projects'
      : space.kind === 'personal'
        ? 'Your projects'
        : space.kind === 'shared'
          ? 'Shared with you'
          : (currentWorkspace?.name ?? 'Workspace');

  const visible = useMemo(
    () =>
      projects
        .filter((p) => inSpace(p, space))
        .filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase())),
    [projects, space, searchQuery],
  );

  // Folders in this space, alphabetical; unfiled projects first
  const groups = useMemo(() => {
    const byFolder = new Map<string, ProjectResponse[]>();
    for (const p of visible) {
      // Recent is one list across spaces; folders belong to a space
      const key = space.kind === 'recent' ? '' : (p.folder ?? '');
      byFolder.set(key, [...(byFolder.get(key) ?? []), p]);
    }
    return Array.from(byFolder.entries()).sort(([a], [b]) =>
      a === '' ? -1 : b === '' ? 1 : a.localeCompare(b),
    );
  }, [visible, space.kind]);

  const folderNames = useMemo(
    () =>
      Array.from(
        new Set(projects.filter((p) => inSpace(p, space) && p.folder).map((p) => p.folder!)),
      ),
    [projects, space],
  );

  /** Closing the new-project panel forgets what was half chosen in it */
  const closeCreate = () => {
    setShowCreateDialog(false);
    setNewProjectName('');
    setNewTemplate(BLANK);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setIsCreating(true);
    setError(null);
    try {
      const response = await apiCreateProject(
        // No name yet is no reason to wait: it can be renamed any time
        newProjectName.trim() || findTemplate(newTemplate)?.name || UNTITLED,
        space.kind === 'workspace' ? space.id : null,
      );
      setNewProjectName('');
      setShowCreateDialog(false);
      setNewTemplate(BLANK);
      // Open it (with the template laid out: see templates/startup.ts)
      const query = newTemplate !== BLANK ? `?template=${newTemplate}` : '';
      navigate(`${projectPath(response.project.id)}${query}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setIsCreating(false);
    }
  };

  /** First run: make a project and open it straight into what was picked. */
  const startProject = async (name: string, query: string) => {
    if (isCreating) return;
    setIsCreating(true);
    setError(null);
    try {
      const { project } = await apiCreateProject(
        name,
        space.kind === 'workspace' ? space.id : null,
      );
      navigate(`${projectPath(project.id)}${query}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
      setIsCreating(false);
    }
  };

  const handleDeleteProject = async ({ id, name }: ProjectResponse) => {
    if (!confirm(`Delete “${name}” and everything in it? This can’t be undone.`)) return;
    setError(null);
    try {
      await apiDeleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete project');
    }
  };

  const update = async (
    id: string,
    changes: { name?: string; folder?: string | null; workspaceId?: string | null },
  ) => {
    setError(null);
    try {
      const { project } = await apiUpdateProject(id, changes);
      setProjects((prev) =>
        prev.map((p) => (p.id === id ? { ...p, ...project, role: p.role } : p)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update project');
    }
  };

  const rename = (p: ProjectResponse) => {
    const name = prompt('Rename project', p.name)?.trim();
    if (name && name !== p.name) void update(p.id, { name: name.slice(0, 255) });
  };

  const duplicate = async (p: ProjectResponse) => {
    setError(null);
    try {
      const { project } = await apiDuplicateProject(p.id);
      setProjects((prev) => [project, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate project');
    }
  };

  /** What can be done with a project, from its card. */
  const cardActions = (p: ProjectResponse): MenuItem[] => [
    ...(isOwner(p)
      ? [{ id: 'rename', label: 'Rename…', icon: PencilLine, run: () => rename(p) }]
      : []),
    { id: 'duplicate', label: 'Duplicate', icon: Copy, run: () => void duplicate(p) },
    ...(p.role !== 'viewer'
      ? [{ id: 'folder', label: 'Folder…', icon: Folder, run: () => fileInFolder(p) }]
      : []),
    ...(isOwner(p)
      ? [
          { id: 'move', label: 'Move…', icon: FolderInput, run: () => setMoving(p) },
          {
            id: 'delete',
            label: 'Delete',
            icon: Trash2,
            danger: true,
            separated: true,
            run: () => void handleDeleteProject(p),
          },
        ]
      : []),
  ];

  const fileInFolder = (p: ProjectResponse) => {
    const hint = folderNames.length ? ` (existing: ${folderNames.join(', ')})` : '';
    const name = prompt(
      `Folder for “${p.name}”${hint}. Leave empty to take it out of its folder.`,
      p.folder ?? '',
    );
    if (name === null) return;
    void update(p.id, { folder: name.trim() || null });
  };

  const newWorkspace = async () => {
    const name = prompt('Name your workspace (e.g. your team or company)');
    if (!name?.trim()) return;
    try {
      const { workspace } = await apiCreateWorkspace(name.trim());
      setWorkspaces((prev) => [...prev, workspace].sort((a, b) => a.name.localeCompare(b.name)));
      setSpace({ kind: 'workspace', id: workspace.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create workspace');
    }
  };

  const spaceButton = (
    s: Space,
    label: string,
    count: number,
    Icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>,
    extra?: React.ReactNode,
  ) => {
    const active =
      s.kind === space.kind &&
      (s.kind !== 'workspace' || (space.kind === 'workspace' && space.id === s.id));
    return (
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => setSpace(s)}
        className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors ${
          active
            ? 'bg-ui-accent-soft font-medium text-ui-accent'
            : 'text-ui-muted hover:bg-ui-hover hover:text-ui-fg'
        }`}
      >
        <Icon size={15} aria-hidden className={active ? '' : 'text-ui-subtle'} />
        <span className="flex-1 truncate">{label}</span>
        <span className="ml-2 text-xs tabular-nums text-ui-subtle">{extra ?? count}</span>
      </button>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-ui-bg">
      <header className="sticky top-0 z-30 border-b border-ui-border bg-ui-surface/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <h1>
            <Logo size={26} />
          </h1>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => useUIStore.getState().setShowAgentAccess(true)}
              className="ui-btn ui-btn-ghost max-sm:h-10 max-sm:w-10 max-sm:px-0"
              title="Let coding agents (Claude Code, Cursor…) read your maps and propose updates"
            >
              <Bot size={16} aria-hidden="true" />
              <span className="max-sm:sr-only">Connect a coding agent</span>
            </button>
            <NotificationBell />
            <AccountMenu />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Spaces */}
        <nav
          className="sticky top-[88px] hidden w-56 shrink-0 space-y-0.5 self-start md:block"
          aria-label="Spaces"
        >
          {spaceButton({ kind: 'recent' }, 'Recent', projects.length, Clock)}
          {spaceButton(
            { kind: 'personal' },
            'Your projects',
            projects.filter((p) => inSpace(p, { kind: 'personal' })).length,
            User,
          )}
          {spaceButton(
            { kind: 'shared' },
            'Shared with you',
            projects.filter((p) => inSpace(p, { kind: 'shared' })).length,
            Users,
          )}
          <div className="flex items-center justify-between px-2.5 pb-1.5 pt-6">
            <span className="ui-label">Workspaces</span>
            <button
              type="button"
              onClick={() => void newWorkspace()}
              className="ui-icon-btn size-6 rounded-md"
              aria-label="New workspace"
              data-tip="New workspace"
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
          {workspaces.length === 0 && (
            <p className="px-2.5 text-xs leading-relaxed text-ui-subtle">
              Create a workspace to share every project with your team at once.
            </p>
          )}
          {workspaces.map((w) =>
            spaceButton(
              { kind: 'workspace', id: w.id },
              w.name,
              0,
              Building2,
              <span className="inline-flex items-center gap-0.5" title={`${w.memberCount} members`}>
                <Users size={11} aria-hidden="true" />
                {w.memberCount}
              </span>,
            ),
          )}
        </nav>

        <main className="min-w-0 flex-1">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 max-md:gap-3">
            {/* (On a narrow screen its parts take their place in the rows by themselves) */}
            <div className="flex min-w-0 items-center gap-4 max-md:contents">
              <h2 className="truncate text-2xl font-semibold tracking-tight text-ui-fg max-md:sr-only">
                {title}
              </h2>
              {/* No room for the list of spaces beside the projects: they're picked here */}
              <Select
                label="Space"
                className="h-10 min-w-0 max-w-full flex-1 text-base font-semibold md:hidden"
                value={spaceId(space)}
                options={[
                  { value: 'recent', label: 'Recent projects' },
                  { value: 'personal', label: 'Your projects' },
                  { value: 'shared', label: 'Shared with you' },
                  ...workspaces.map((w) => ({
                    value: `workspace:${w.id}`,
                    label: w.name,
                    hint: w.memberCount === 1 ? '1 member' : `${w.memberCount} members`,
                  })),
                  { value: 'new', label: 'New workspace…' },
                ]}
                onChange={(id) => {
                  if (id === 'new') void newWorkspace();
                  else if (id.startsWith('workspace:')) {
                    setSpace({ kind: 'workspace', id: id.slice('workspace:'.length) });
                  } else setSpace({ kind: id as 'recent' | 'personal' | 'shared' });
                }}
              />
              {currentWorkspace && (
                <button
                  type="button"
                  onClick={() => setMembersOf(currentWorkspace)}
                  className="ui-btn ui-btn-secondary"
                >
                  <Users size={14} aria-hidden="true" />
                  Members ({currentWorkspace.memberCount})
                </button>
              )}
              <label className="relative max-md:order-last max-md:w-full">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-subtle"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search projects..."
                  className="ui-input w-64 pl-8 max-md:h-10 max-md:w-full"
                />
              </label>
            </div>
            {space.kind !== 'shared' && (
              <button
                onClick={() => setShowCreateDialog(true)}
                className="ui-btn ui-btn-primary h-9 px-4 max-md:h-10"
              >
                <Plus size={16} aria-hidden="true" />
                New Project
              </button>
            )}
          </div>

          {error && (
            <div className="mb-4 animate-pop-in rounded-lg border border-ui-danger/20 bg-ui-danger/5 px-3 py-2 text-sm text-ui-danger">
              {error}
            </div>
          )}

          {showCreateDialog && (
            <div
              className="ui-card mb-6 animate-pop-in p-4"
              role="group"
              aria-label="New project"
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.stopPropagation();
                closeCreate();
              }}
            >
              <form onSubmit={handleCreateProject} className="flex items-center gap-3">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder={findTemplate(newTemplate)?.name ?? UNTITLED}
                  aria-label="Project name"
                  autoFocus
                  className="ui-input flex-1"
                />
                <button
                  type="submit"
                  disabled={isCreating}
                  className="ui-btn ui-btn-primary h-9 px-4"
                >
                  {isCreating ? 'Creating...' : 'Create'}
                </button>
                <button type="button" onClick={closeCreate} className="ui-btn ui-btn-ghost h-9">
                  Cancel
                </button>
              </form>
              <div className="mt-4">
                <p className="ui-label mb-2">Start from</p>
                <TemplateCards
                  value={newTemplate}
                  onChange={(id) => {
                    setNewTemplate(id);
                    // A sensible default name, until the person types their own
                    const template = findTemplate(id);
                    if (template && !newProjectName.trim()) setNewProjectName(template.name);
                  }}
                />
              </div>
            </div>
          )}

          {isLoading ? (
            <div
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
              aria-busy="true"
              aria-label="Loading projects..."
            >
              {[0, 1, 2].map((i) => (
                <div key={i} className="ui-card overflow-hidden">
                  <div className="ui-skeleton h-32 rounded-none" />
                  <div className="space-y-2 p-3.5">
                    <div className="ui-skeleton h-4 w-2/3" />
                    <div className="ui-skeleton h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : projects.length === 0 && !searchQuery && space.kind !== 'shared' ? (
            <Welcome
              busy={isCreating}
              onMapRepo={() => void startProject('My architecture', '?start=repo')}
              onSample={() =>
                void startProject('Sample: Online shop', `?template=${SAMPLE_TEMPLATE_ID}`)
              }
              onTemplate={() => setShowCreateDialog(true)}
            />
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center py-16 text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-ui-sunken text-ui-subtle">
                {searchQuery ? (
                  <Search size={20} aria-hidden="true" />
                ) : (
                  <FolderPlus size={20} aria-hidden="true" />
                )}
              </div>
              <p className="mb-4 text-ui-muted">
                {searchQuery
                  ? 'No projects match your search'
                  : space.kind === 'shared'
                    ? 'Nothing has been shared with you yet'
                    : 'No projects yet'}
              </p>
              {!searchQuery && space.kind !== 'shared' && (
                <button
                  onClick={() => setShowCreateDialog(true)}
                  className="ui-btn ui-btn-secondary"
                >
                  Create your first project
                </button>
              )}
            </div>
          ) : (
            groups.map(([folder, list]) => (
              <section key={folder || '_'} className="mb-8" aria-label={folder || 'Projects'}>
                {folder && (
                  <h3
                    className="mb-3 flex items-center gap-2 text-sm font-semibold text-ui-muted"
                    data-testid="folder-heading"
                  >
                    <Folder size={15} className="text-ui-subtle" aria-hidden="true" /> {folder}
                    <span className="font-normal text-ui-subtle">{list.length}</span>
                  </h3>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((project) => (
                    <div key={project.id} data-testid="project-card" className="group relative">
                      <a
                        href={projectPath(project.id)}
                        className="ui-card block animate-pop-in cursor-pointer overflow-hidden transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-ui-border-strong hover:shadow-pop focus:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent"
                        onClick={(e) => {
                          // Let modified clicks open a new tab; plain clicks route in-app
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                          e.preventDefault();
                          if (project.rootDiagramId) onOpenProject(project.id);
                        }}
                      >
                        <ProjectThumbnail id={project.id} />
                        <div className="border-t border-ui-border p-3.5 pr-12">
                          <div className="flex items-center gap-2">
                            <h4 className="truncate text-sm font-semibold text-ui-fg">
                              {project.name}
                            </h4>
                            {project.role && project.role !== 'owner' && (
                              <span className="rounded-full bg-ui-sunken px-2 py-0.5 text-[11px] font-medium capitalize text-ui-muted">
                                {project.role}
                              </span>
                            )}
                          </div>
                          <p
                            className="mt-1 text-xs text-ui-subtle"
                            title={new Date(project.updatedAt).toLocaleString()}
                          >
                            {editedWhen(project.updatedAt)}
                          </p>
                        </div>
                      </a>
                      {/* Beside the link, not in it: always there, so touch has it too */}
                      <div className="absolute bottom-3.5 right-2.5 z-10 focus-within:z-20">
                        <Menu
                          label={`Actions for ${project.name}`}
                          trigger={<Ellipsis size={17} strokeWidth={1.75} aria-hidden="true" />}
                          items={cardActions(project)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}

          <ConfirmEmailBanner />
        </main>
      </div>

      {membersOf && (
        <WorkspaceMembersDialog
          workspace={membersOf}
          onClose={() => setMembersOf(null)}
          onChanged={() => void load()}
        />
      )}

      {moving && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in p-4"
          onClick={() => setMoving(null)}
        >
          <div
            role="dialog"
            aria-label="Move project"
            className="w-full max-w-sm rounded-2xl border border-ui-border bg-ui-surface p-5 shadow-dialog animate-dialog-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="mb-1 font-semibold text-ui-fg">Move “{moving.name}”</h2>
            <p className="mb-4 text-sm text-ui-subtle">
              Everyone in a workspace can open and edit its projects.
            </p>
            <div className="space-y-1">
              {[
                { id: null as string | null, name: 'Your projects (personal)' },
                ...workspaces.map((w) => ({ id: w.id as string | null, name: w.name })),
              ].map((target) => (
                <button
                  key={target.id ?? 'personal'}
                  type="button"
                  disabled={(moving.workspaceId ?? null) === target.id}
                  className="ui-menu-item px-3 py-2 disabled:text-ui-subtle"
                  onClick={() => {
                    void update(moving.id, { workspaceId: target.id }).then(() => void load());
                    setMoving(null);
                  }}
                >
                  {target.name}
                  {(moving.workspaceId ?? null) === target.id && ' · here now'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** What a new person sees: the fastest ways to a useful map. */
function Welcome({
  busy,
  onMapRepo,
  onSample,
  onTemplate,
}: {
  busy: boolean;
  onMapRepo: () => void;
  onSample: () => void;
  onTemplate: () => void;
}) {
  const card =
    'ui-card group flex flex-col overflow-hidden text-left transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-ui-accent/40 hover:shadow-pop disabled:opacity-50';
  return (
    <section aria-label="Get started" className="py-6" data-testid="welcome">
      <h2 className="text-3xl font-semibold tracking-tight text-ui-fg">
        Map your system in minutes
      </h2>
      <p className="mt-1 mb-6 max-w-2xl text-ui-muted">
        MavisDraw maps are nested: every system opens into its own diagram, linked to the code it
        stands for. Pick a way in.
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button type="button" className={card} disabled={busy} onClick={onMapRepo}>
          <WelcomePicture of="repository" />
          <span className="flex flex-col p-5">
            <span className="text-base font-semibold text-ui-fg">Map a repository</span>
            <span className="mt-1 text-sm text-ui-muted">
              Point it at a GitHub repo or a folder: apps and packages become nested systems, with
              the databases and services they use.
            </span>
          </span>
        </button>
        <button type="button" className={card} disabled={busy} onClick={onSample}>
          <WelcomePicture of="sample" />
          <span className="flex flex-col p-5">
            <span className="text-base font-semibold text-ui-fg">Explore a sample</span>
            <span className="mt-1 text-sm text-ui-muted">
              An online shop in the C4 style, three levels deep: open a system to see what’s inside.
            </span>
          </span>
        </button>
        <button type="button" className={card} disabled={busy} onClick={onTemplate}>
          <WelcomePicture of="template" />
          <span className="flex flex-col p-5">
            <span className="text-base font-semibold text-ui-fg">Start from a template</span>
            <span className="mt-1 text-sm text-ui-muted">
              Microservices, AWS, event-driven, data pipelines… or a blank canvas.
            </span>
          </span>
        </button>
      </div>
    </section>
  );
}

/** What each way in looks like: a real map, or a repository becoming one. */
function WelcomePicture({ of }: { of: 'repository' | 'sample' | 'template' }) {
  const template = findTemplate(of === 'sample' ? SAMPLE_TEMPLATE_ID : 'microservices');
  return (
    <span
      aria-hidden="true"
      className="relative flex h-36 items-center justify-center border-b border-ui-border bg-ui-surface p-3"
    >
      {of === 'repository' ? (
        <span className="flex w-full max-w-[230px] items-center gap-2 text-ui-muted">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-ui-border bg-ui-surface shadow-float">
            <GitBranch size={22} strokeWidth={1.75} />
          </span>
          <span className="h-px flex-1 border-t-2 border-dashed border-ui-border-strong" />
          <span className="flex flex-col gap-1.5">
            {['web', 'api', 'worker'].map((name) => (
              <span
                key={name}
                className="w-20 rounded-md border border-ui-border bg-ui-surface px-2 py-1 text-center text-[11px] font-medium shadow-float"
              >
                {name}
              </span>
            ))}
          </span>
        </span>
      ) : (
        template && <TemplatePicture template={template} className="h-full w-full object-contain" />
      )}
    </span>
  );
}

/** Pictures already fetched this session, by project and theme (shown while checking again) */
const thumbnails = new Map<string, string | null>();

/**
 * A project card's picture: its top level as it is (drawn by the server, the
 * same renderer as embeds), or a word that it's empty.
 */
function ProjectThumbnail({ id }: { id: string }) {
  const theme = useThemeStore((s) => s.theme);
  const look = useCanvasStyleStore((s) => s.style);
  const key = `${id}:${theme}:${look}`;
  const [svg, setSvg] = useState<string | null | undefined>(() => thumbnails.get(key));
  useEffect(() => {
    // Always asked again: the server draws it anew only if the map changed
    let live = true;
    apiFetch<{ svg: string | null }>(`/api/projects/${id}/thumbnail?theme=${theme}&look=${look}`)
      .then(({ svg: drawn }) => {
        thumbnails.set(key, drawn);
        if (live) setSvg(drawn);
      })
      .catch(() => live && setSvg(null));
    return () => {
      live = false;
    };
  }, [id, key, theme, look]);

  return (
    <div className="relative h-32 overflow-hidden bg-ui-sunken" data-testid="project-thumbnail">
      <div
        className="absolute inset-0 opacity-60 [background-image:radial-gradient(rgb(var(--ui-border-strong))_1px,transparent_1px)] [background-size:14px_14px]"
        aria-hidden="true"
      />
      {svg === undefined ? (
        <div className="ui-skeleton absolute inset-3 opacity-60" aria-hidden="true" />
      ) : svg ? (
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
          alt=""
          className="absolute inset-0 h-full w-full object-contain p-3 transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-xs text-ui-subtle">
          Empty map
        </span>
      )}
    </div>
  );
}
