import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Bot,
  Building2,
  Clock,
  Folder,
  FolderInput,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { Logo } from '../components/ui/Logo';
import AccountMenu from '../components/ui/AccountMenu';
import ConfirmEmailBanner from '../components/auth/ConfirmEmailBanner';
import { navigate, projectPath } from '../routing';
import {
  apiListProjects,
  apiCreateProject,
  apiDeleteProject,
  apiListWorkspaces,
  apiCreateWorkspace,
  apiUpdateProject,
  type ProjectResponse,
  type WorkspaceResponse,
} from '../services/api';
import WorkspaceMembersDialog from '../components/dashboard/WorkspaceMembersDialog';
import { useUIStore } from '../stores/uiStore';
import NotificationBell from '../components/comments/NotificationBell';
import TemplateCards, { BLANK } from '../components/templates/TemplateCards';
import { SAMPLE_TEMPLATE_ID, findTemplate } from '../templates/templates';

interface DashboardProps {
  onOpenProject: (projectId: string) => void;
}

/** Where a project lives on the dashboard. */
type Space =
  | { kind: 'recent' }
  | { kind: 'personal' }
  | { kind: 'shared' }
  | { kind: 'workspace'; id: string };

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
    if (!newProjectName.trim() || isCreating) return;
    setIsCreating(true);
    setError(null);
    try {
      const response = await apiCreateProject(
        newProjectName.trim(),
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

  const handleDeleteProject = async (id: string) => {
    if (!confirm('Are you sure you want to delete this project?')) return;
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
    changes: { folder?: string | null; workspaceId?: string | null },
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
              className="ui-btn ui-btn-ghost"
              title="Let coding agents (Claude Code, Cursor…) read your maps and propose updates"
            >
              <Bot size={15} aria-hidden="true" />
              Connect a coding agent
            </button>
            <NotificationBell />
            <AccountMenu />
          </div>
        </div>
      </header>
      <ConfirmEmailBanner />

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
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <h2 className="truncate text-2xl font-semibold tracking-tight text-ui-fg">{title}</h2>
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
              <label className="relative">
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
                  className="ui-input w-64 pl-8"
                />
              </label>
            </div>
            {space.kind !== 'shared' && (
              <button
                onClick={() => setShowCreateDialog(true)}
                className="ui-btn ui-btn-primary h-9 px-4"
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
                  placeholder="Project name"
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
                    <a
                      key={project.id}
                      href={projectPath(project.id)}
                      data-testid="project-card"
                      className="ui-card group block animate-pop-in cursor-pointer overflow-hidden transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-ui-border-strong hover:shadow-pop focus:outline-none focus-visible:ring-2 focus-visible:ring-ui-accent"
                      onClick={(e) => {
                        // Let modified clicks open a new tab; plain clicks route in-app
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                        e.preventDefault();
                        if (project.rootDiagramId) onOpenProject(project.id);
                      }}
                    >
                      <ProjectThumbnail name={project.name} />
                      <div className="border-t border-ui-border p-3.5">
                        <div className="flex items-center justify-between">
                          <h4 className="truncate text-sm font-semibold text-ui-fg">
                            {project.name}
                          </h4>
                          {project.role && project.role !== 'owner' && (
                            <span className="rounded-full bg-ui-sunken px-2 py-0.5 text-[11px] font-medium capitalize text-ui-muted">
                              {project.role}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-ui-subtle">
                          Edited {new Date(project.updatedAt).toLocaleDateString()}
                        </p>
                        <div className="-mx-1 mt-2 flex gap-1 text-xs opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                          {project.role !== 'viewer' && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-ui-subtle transition-colors hover:bg-ui-hover hover:text-ui-fg"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                fileInFolder(project);
                              }}
                            >
                              <Folder size={12} aria-hidden="true" />
                              Folder…
                            </button>
                          )}
                          {isOwner(project) && (
                            <>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-ui-subtle transition-colors hover:bg-ui-hover hover:text-ui-fg"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setMoving(project);
                                }}
                              >
                                <FolderInput size={12} aria-hidden="true" />
                                Move…
                              </button>
                              <button
                                type="button"
                                className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-ui-subtle transition-colors hover:bg-ui-danger/10 hover:text-ui-danger"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  void handleDeleteProject(project.id);
                                }}
                              >
                                <Trash2 size={12} aria-hidden="true" />
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </a>
                  ))}
                </div>
              </section>
            ))
          )}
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
    'ui-card group flex flex-col p-5 text-left transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:border-ui-accent/40 hover:shadow-pop disabled:opacity-50';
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
          <span className="text-base font-semibold text-ui-fg">Map a repository</span>
          <span className="mt-1 text-sm text-ui-muted">
            Point it at a GitHub repo or a folder: apps and packages become nested systems, with the
            databases and services they use.
          </span>
        </button>
        <button type="button" className={card} disabled={busy} onClick={onSample}>
          <span className="text-base font-semibold text-ui-fg">Explore a sample</span>
          <span className="mt-1 text-sm text-ui-muted">
            An online shop in the C4 style, three levels deep. Double-click a system to look inside.
          </span>
        </button>
        <button type="button" className={card} disabled={busy} onClick={onTemplate}>
          <span className="text-base font-semibold text-ui-fg">Start from a template</span>
          <span className="mt-1 text-sm text-ui-muted">
            Microservices, AWS, event-driven, data pipelines… or a blank canvas.
          </span>
        </button>
      </div>
    </section>
  );
}

/**
 * A project card's picture: a few boxes and the lines between them on a dot
 * grid, arranged from the project's name so each card looks its own.
 */
function ProjectThumbnail({ name }: { name: string }) {
  const seed = Array.from(name).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  // The same numbers for the same name, every time
  const r = (k: number) => {
    const x = Math.sin((seed % 10007) + k * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };
  const hues = [217, 262, 152, 28, 199];
  const boxes = Array.from({ length: 3 + Math.floor(r(0) * 2) }, (_, i) => ({
    x: 18 + i * 62 + r(i * 5 + 1) * 14,
    y: 22 + r(i * 5 + 2) * 54,
    w: 44 + r(i * 5 + 3) * 12,
    h: 26 + r(i * 5 + 4) * 8,
    hue: hues[Math.floor(r(i * 5 + 5) * hues.length)],
  }));
  return (
    <div className="relative h-32 overflow-hidden bg-ui-sunken">
      <div
        className="absolute inset-0 opacity-60 [background-image:radial-gradient(rgb(var(--ui-border-strong))_1px,transparent_1px)] [background-size:14px_14px]"
        aria-hidden="true"
      />
      <svg
        viewBox="0 0 280 128"
        preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 h-full w-full transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        aria-hidden="true"
      >
        {boxes.slice(1).map((b, i) => {
          const a = boxes[i];
          return (
            <path
              key={`l${i}`}
              d={`M ${a.x + a.w} ${a.y + a.h / 2} C ${a.x + a.w + 16} ${a.y + a.h / 2}, ${b.x - 16} ${b.y + b.h / 2}, ${b.x} ${b.y + b.h / 2}`}
              fill="none"
              stroke="rgb(var(--ui-border-strong))"
              strokeWidth="1.5"
            />
          );
        })}
        {boxes.map((b, i) => (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width={b.w}
            height={b.h}
            rx="6"
            fill={`hsl(${b.hue} 85% 55% / 0.12)`}
            stroke={`hsl(${b.hue} 60% 55%)`}
            strokeWidth="1.5"
          />
        ))}
      </svg>
    </div>
  );
}
