import {
  analyzeRepo,
  diffModels,
  isManifest,
  isRelevantPath,
  isSchemaFile,
  repoToGraph,
  resourceLabel,
  linkDrawing,
  dependencyLabel,
  stitchRepos,
  repoSetToGraph,
  repoShortName,
  isShareable,
  SHARED_GROUP,
  type DriftChange,
  type RepoComponent,
  type RepoGraph,
  type RepoModel,
  type RepoResource,
  type RepoSnapshot,
  MAX_SOURCE_CHARS,
  withSources,
} from '@mavisdraw/compat';
import type {
  LinearElement,
  MavisElement,
  PortalElement,
  RectangleElement,
  TextElement,
} from '@mavisdraw/types';
import { nameIn } from '@mavisdraw/llm';
import { nanoid } from 'nanoid';
import { resourceLook, stencilById } from '@mavisdraw/export/library';
import { BOX_CORNER, diagramLink } from '@mavisdraw/math';
import {
  apiGetRepoSnapshot,
  apiSetProjectRepo,
  type InvestigationFinding,
  type RepoRef,
  type RepoSourceData,
} from '../services/api';
import { useElementsStore } from '../stores/elementsStore';
import { useDiagramStore } from '../stores/diagramStore';
import { useCommentsStore } from '../stores/commentsStore';
import { useSelectionStore } from '../stores/selectionStore';
import { importMermaidGraph, type NodeExtras } from '../import/mermaidImport';
import { connectElements, makeLabel } from '../editor/elementFactory';
import { colourNewShape } from '../editor/patternStyle';
import { spotBeside } from '../layout/placement';
import { showChanges } from '../editor/showChanges';
import { loadDiagramElements } from '../services/diagramSync';
import { getCanvasController } from '../components/canvas/canvasController';
import { enterpriseOf, githubUrl } from './githubUrl';
import { useRepoStore } from './repoStore';

/** How a resource is drawn: one set of rules for maps from code and for proposals */
export { resourceLook };

export { useRepoStore };

export type RepoSourceInput = Omit<RepoSourceData, 'model' | 'generatedAt' | 'generatedBy'>;

const projectId = () => useCommentsStore.getState().projectId;

// ── Snapshots ──────────────────────────────────────────────────────────

/** A folder picked in the browser (input with webkitdirectory). */
export async function snapshotFromFolder(fileList: FileList | File[]): Promise<RepoSnapshot> {
  const files = Array.from(fileList);
  const rel = (f: File) =>
    (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
  const root = rel(files[0] ?? new File([], 'repo')).split('/')[0];
  const strip = (p: string) => (p.startsWith(`${root}/`) ? p.slice(root.length + 1) : p);
  const relevant = files.filter((f) => isRelevantPath(strip(rel(f))));
  const manifests = new Map<string, string>();
  // Manifests, and the files describing interfaces and tables
  const read = (path: string) => isManifest(path) || isSchemaFile(path);
  await Promise.all(
    relevant
      .filter((f) => read(strip(rel(f))) && f.size < 512 * 1024)
      .map(async (f) => manifests.set(strip(rel(f)), await f.text())),
  );
  const byPath = new Map(relevant.map((f) => [strip(rel(f)), f]));
  return withSources(
    { name: root, files: Array.from(byPath.keys()), read: (p) => manifests.get(p) },
    async (paths) => {
      const sources = new Map<string, string>();
      await Promise.all(
        paths.map(async (path) => {
          const file = byPath.get(path);
          if (file && file.size <= MAX_SOURCE_CHARS) sources.set(path, await file.text());
        }),
      );
      return sources;
    },
  );
}

export async function snapshotFromGitHub(
  connectionId: string,
  owner: string,
  repo: string,
  ref?: string,
): Promise<{ snapshot: RepoSnapshot; ref: string; truncated: boolean }> {
  const { snapshot } = await apiGetRepoSnapshot(connectionId, owner, repo, ref);
  return {
    snapshot: {
      name: snapshot.name,
      files: snapshot.files,
      read: (p) => snapshot.manifests[p],
      ...(snapshot.truncated ? { partial: true } : {}),
    },
    ref: snapshot.ref,
    truncated: snapshot.truncated,
  };
}

/** Several repositories, a few at a time; `onRead` says how far it got. */
export async function snapshotsFromGitHub(
  connectionId: string,
  repos: RepoRef[],
  onRead?: (done: number, total: number) => void,
): Promise<Array<{ repo: RepoRef; snapshot: RepoSnapshot; truncated: boolean }>> {
  const out: Array<{ repo: RepoRef; snapshot: RepoSnapshot; truncated: boolean }> = [];
  for (let i = 0; i < repos.length; i += 3) {
    const batch = await Promise.all(
      repos.slice(i, i + 3).map(async (r) => {
        const read = await snapshotFromGitHub(connectionId, r.owner, r.repo, r.ref);
        return {
          repo: { ...r, ref: read.ref },
          snapshot: read.snapshot,
          truncated: read.truncated,
        };
      }),
    );
    out.push(...batch);
    onRead?.(out.length, repos.length);
  }
  return out;
}

/** Each repository analyzed on its own, then stitched into one model. */
export function analyzeRepoSet(
  read: Array<{ repo: RepoRef; snapshot: RepoSnapshot }>,
  name: string,
): { model: RepoModel; repoModels: Record<string, RepoModel> } {
  const repoModels: Record<string, RepoModel> = {};
  for (const { repo, snapshot } of read) {
    repoModels[`${repo.owner}/${repo.repo}`] = analyzeRepo({ ...snapshot, owner: repo.owner });
  }
  const model = stitchRepos(
    Object.entries(repoModels).map(([repo, m]) => ({ repo, model: m })),
    name,
  );
  return { model, repoModels };
}

// ── Generate ───────────────────────────────────────────────────────────

/**
 * How a repo graph's nodes and levels become elements: datastores, topics and
 * outside systems in their shapes, notes as free text, and every shape
 * standing for the same thing (on any level) given one component id, so the
 * architecture model sees one component, not look-alikes.
 */
function elementsFor(
  repoGraph: RepoGraph,
  portal: (component: RepoComponent) => Partial<PortalElement> | undefined,
  /** In a map of several repositories: a link for the box that is one. */
  repoLink: (subgraphId: string) => string | null = () => null,
) {
  const ids = new Map<string, string>();
  /** What a component is known by → the level that's its own. */
  const levelOf = new Map<string, string>();
  for (const id of repoGraph.components.keys()) {
    const part = repoGraph.parts.get(id);
    if (part) levelOf.set(part, id);
  }
  const partOn = (nodeId: string): Pick<NodeExtras, 'part' | 'opens'> => {
    if (repoGraph.selves.has(nodeId)) return { part: 'self' };
    if (repoGraph.offers.has(nodeId)) return { part: 'offer' };
    if (!repoGraph.neighbours.has(nodeId)) return {};
    const opens = levelOf.get(repoGraph.parts.get(nodeId) ?? '');
    return { part: 'neighbour', ...(opens ? { opens } : {}) };
  };
  const componentIdOf = (id: string) => {
    const part = repoGraph.parts.get(id);
    if (!part) return undefined;
    let componentId = ids.get(part);
    if (!componentId) ids.set(part, (componentId = `c_${nanoid(12)}`));
    return componentId;
  };
  return {
    portalExtras: (sgId: string): Partial<PortalElement> | undefined => {
      const c = repoGraph.components.get(sgId);
      const componentId = componentIdOf(sgId);
      const link = repoLink(sgId);
      if (!c && !componentId && !link) return undefined;
      return {
        ...(c ? portal(c) : {}),
        ...(componentId ? { componentId } : {}),
        ...(link ? { link } : {}),
      };
    },
    nodeExtras: (nodeId: string) => {
      if (repoGraph.notes.has(nodeId)) return { type: 'text' as const };
      const r = repoGraph.resources.get(nodeId);
      const componentId = componentIdOf(nodeId);
      const on = partOn(nodeId);
      if (!r && !componentId && !on.part) return undefined;
      return { ...(r ? resourceLook(r) : on), ...(componentId ? { componentId } : {}) };
    },
  };
}

/**
 * A map that's just been drawn: all of it in view, with nothing selected
 * (a selection would open the style panel over it).
 */
function showWholeMap(): void {
  useSelectionStore.getState().clearSelection();
  getCanvasController()?.invalidate();
  getCanvasController()?.zoomToFit({ instant: true });
}

export interface GenerateResult {
  components: number;
  resources: number;
  diagrams: number;
}

/**
 * Turn a repository into a nested map on the current level: a portal per
 * app/package (linked to its folder), its main folders one level down, and
 * the datastores and services it uses.
 */
export async function generateMapFromRepo(
  snapshot: RepoSnapshot,
  source: RepoSourceInput,
): Promise<GenerateResult> {
  const model = analyzeRepo(snapshot);
  const repoGraph = repoToGraph(model);
  const at = freeSpotOnActiveDiagram();
  const result = await importMermaidGraph(
    repoGraph.graph,
    at,
    elementsFor(repoGraph, (c) => linkFields(c, source)),
  );
  await saveBaseline(source, model);
  showWholeMap();
  return {
    components: model.components.length,
    resources: model.resources.length,
    diagrams: result.diagrams,
  };
}

/**
 * A map of several repositories: a level per repository, the topics and
 * services they share and how they call each other at the top; each
 * repository's own map inside its level.
 */
export async function generateMapFromRepos(
  connectionId: string,
  repos: RepoRef[],
  label: string,
  onRead?: (done: number, total: number) => void,
): Promise<GenerateResult & { repos: number; truncated: number }> {
  const read = await snapshotsFromGitHub(connectionId, repos, onRead);
  const { model, repoModels } = analyzeRepoSet(read, label);
  const repoGraph = repoSetToGraph(model);
  const refs = new Map(read.map((r) => [`${r.repo.owner}/${r.repo.repo}`, r.repo.ref]));
  const result = await importMermaidGraph(
    repoGraph.graph,
    freeSpotOnActiveDiagram(),
    elementsFor(
      repoGraph,
      (c) => linkFields(c, { ...githubSourceOf(c.repo!, refs.get(c.repo!)), connectionId }),
      (id) => {
        const repo = repoGraph.repos.get(id);
        if (!repo) return null;
        const enterpriseUrl = enterpriseOf(connectionId);
        return githubUrl({ ...githubSourceOf(repo, refs.get(repo)), enterpriseUrl });
      },
    ),
  );
  const first = read[0].repo;
  await saveBaseline(
    {
      kind: 'github',
      label,
      owner: first.owner,
      repo: first.repo,
      ref: first.ref,
      connectionId,
      repos: read.map((r) => r.repo),
      repoModels,
    },
    model,
  );
  showWholeMap();
  return {
    repos: read.length,
    truncated: read.filter((r) => r.truncated).length,
    components: model.components.length,
    resources: model.resources.length,
    diagrams: result.diagrams,
  };
}

const githubSourceOf = (repo: string, ref?: string) => {
  const [owner, name] = repo.split('/');
  return { kind: 'github' as const, owner, repo: name, ref };
};

function linkFields(
  c: RepoComponent,
  source: Pick<RepoSourceInput, 'kind' | 'owner' | 'repo' | 'ref' | 'connectionId'>,
): Partial<PortalElement> {
  const enterpriseUrl = enterpriseOf(source.connectionId);
  return {
    codePath: c.path,
    githubLink:
      source.kind === 'github' && source.owner && source.repo
        ? {
            owner: source.owner,
            repo: source.repo,
            path: c.path === '.' ? '' : c.path,
            ref: source.ref ?? 'HEAD',
            ...(enterpriseUrl ? { enterpriseUrl } : {}),
          }
        : null,
  };
}

/** Make `model` the baseline drift is measured against. */
export async function saveBaseline(source: RepoSourceInput, model: RepoModel): Promise<void> {
  const id = projectId();
  if (!id) return;
  const { repoSource } = await apiSetProjectRepo(id, { ...source, model });
  useRepoStore.getState().setSource(repoSource);
}

function freeSpotOnActiveDiagram(): { x: number; y: number } {
  const diagramId = useDiagramStore.getState().activeDiagramId;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const el of useElementsStore.getState().elements.values()) {
    if (el.diagramId !== diagramId || el.isDeleted) continue;
    maxX = Math.max(maxX, el.x + el.width);
    minY = Math.min(minY, el.y);
    maxY = Math.max(maxY, el.y + el.height);
  }
  if (maxX === -Infinity) return getCanvasController()?.getPasteAnchor() ?? { x: 0, y: 0 };
  return { x: maxX + 400, y: (minY + maxY) / 2 };
}

// ── Drift ──────────────────────────────────────────────────────────────

/** Compare the code now with the map's baseline. */
/** Check a map of several repositories against all of them (read again). */
export async function checkRepoSetDrift(
  onRead?: (done: number, total: number) => void,
): Promise<DriftChange[]> {
  const { source } = useRepoStore.getState();
  if (!source?.repos?.length || !source.connectionId) return [];
  const read = await snapshotsFromGitHub(source.connectionId, source.repos, onRead);
  const { model: latest, repoModels } = analyzeRepoSet(read, source.label);
  const drift = diffModels(source.model, latest);
  useRepoStore.setState({ latest, latestRepoModels: repoModels, drift, applied: new Set() });
  return drift;
}

export function checkDrift(snapshot: RepoSnapshot): DriftChange[] {
  const { source } = useRepoStore.getState();
  if (!source) return [];
  const latest = analyzeRepo(snapshot);
  const drift = diffModels(source.model, latest);
  useRepoStore.setState({ latest, drift, applied: new Set() });
  return drift;
}

/** Accept the latest analysis as the new baseline (the map is up to date). */
export async function markUpToDate(): Promise<void> {
  const { source, latest, latestRepoModels } = useRepoStore.getState();
  if (!source || !latest) return;
  const {
    model: _model,
    generatedAt: _a,
    generatedBy: _b,
    host: _host,
    verifiedAt: _v,
    pushRepos: _p,
    ...input
  } = source;
  await saveBaseline(latestRepoModels ? { ...input, repoModels: latestRepoModels } : input, latest);
}

const live = () =>
  Array.from(useElementsStore.getState().elements.values()).filter((e) => !e.isDeleted);

/** The portal standing for a component, wherever it is in the map. */
export function portalForPath(path: string, repo?: string): PortalElement | undefined {
  const wanted = repo?.toLowerCase();
  return live().find((e): e is PortalElement => {
    if (e.type !== 'portal' || (e as PortalElement).codePath !== path) return false;
    const link = (e as PortalElement).githubLink;
    // In a map of several repositories, paths repeat: the repository decides
    return !wanted || (!!link && `${link.owner}/${link.repo}`.toLowerCase() === wanted);
  });
}

/** The portal standing for a component (of its repository, in a map of several). */
const portalOf = (c: { path: string; repo?: string }) => portalForPath(c.path, c.repo);

/** The repository a component's portal is in, in lower case. */
const repoOf = ({ githubLink: link }: PortalElement) =>
  link ? `${link.owner}/${link.repo}`.toLowerCase() : null;

/** The level a repository's map starts on, in a map of several. */
function repoLevel(repo: string): string | undefined {
  const wanted = repo.toLowerCase();
  const inside = live().find(
    (e): e is PortalElement => e.type === 'portal' && repoOf(e as PortalElement) === wanted,
  );
  if (!inside) return undefined;
  // (its components may be further in, by folder: up to its own box, which
  // stands for all of it, as no component does)
  const up = levelsUp(inside);
  const box = up.findIndex(
    ({ shape }) => shape.link && !(shape as PortalElement).githubLink && isRepoLink(shape, wanted),
  );
  return box > 0 ? up[box - 1].level : inside.diagramId;
}

const isRepoLink = (shape: MavisElement, repo: string) => {
  const path = shape.link!.replace(/^https?:\/\/[^/]+\//, '').toLowerCase();
  return path === repo || path.startsWith(`${repo}/`);
};

/**
 * Where a shape shows, from its own level up: itself, then on each level
 * above the nested system that it's in.
 */
function levelsUp(shape: MavisElement): Array<{ level: string; shape: MavisElement }> {
  const into = new Map<string, PortalElement>();
  for (const e of live()) {
    const target = e.type === 'portal' ? (e as PortalElement).targetDiagramId : null;
    if (target && !into.has(target)) into.set(target, e as PortalElement);
  }
  const up = [{ level: shape.diagramId, shape }];
  for (
    let above = into.get(shape.diagramId);
    above && !up.some((u) => u.level === above!.diagramId);
    above = into.get(above.diagramId)
  )
    up.push({ level: above.diagramId, shape: above });
  return up;
}

/**
 * What an arrow between two shapes joins: themselves when they're on one
 * level, else what they're in on the lowest level that shows both. Null when
 * there's none, or when one is in the other.
 */
function endsBetween(from: MavisElement, to: MavisElement): [MavisElement, MavisElement] | null {
  const above = new Map(levelsUp(to).map((u) => [u.level, u.shape]));
  for (const { level, shape } of levelsUp(from)) {
    const other = above.get(level);
    if (other) return other.id === shape.id ? null : [shape, other];
  }
  return null;
}

/** The portal that opens a level (a repository's, in a map of several). */
const portalInto = (diagramId: string) =>
  live().find(
    (e): e is PortalElement =>
      e.type === 'portal' && (e as PortalElement).targetDiagramId === diagramId,
  );

function labelOf(el: MavisElement): string | undefined {
  const id = el.boundElements.find((b) => b.type === 'text')?.id;
  const label = id ? (useElementsStore.getState().elements.get(id) as TextElement) : undefined;
  return nameIn(el, label?.text) ?? undefined;
}

/** Make sure every level of the project is loaded (portals may be anywhere). */
export async function loadAllLevels(): Promise<void> {
  const ids = Array.from(useDiagramStore.getState().diagrams.keys());
  await Promise.all(ids.map((id) => loadDiagramElements(id).catch(() => undefined)));
}

/** Commit new/changed elements as one undo step. */
function commit(elements: MavisElement[]): void {
  const store = useElementsStore.getState();
  store.pushHistory();
  useElementsStore.setState((prev) => {
    const next = new Map(prev.elements);
    for (const el of elements) next.set(el.id, el);
    return { elements: next };
  });
}

function connect(from: MavisElement, to: MavisElement, label: string | null, dotted = false): void {
  const a = { ...from, boundElements: [...from.boundElements] } as MavisElement;
  const b = { ...to, boundElements: [...to.boundElements] } as MavisElement;
  const arrow = connectElements(from.diagramId, a, b, {
    style: dotted ? 'dotted' : 'solid',
    arrowEnd: true,
  });
  if (label === null) return commit([a, b, arrow]);
  const text = makeLabel(from.diagramId, arrow, label, 16);
  arrow.boundElements = [{ id: text.id, type: 'text' }];
  commit([a, b, arrow, text]);
}

/** An arrow between a component and a resource, drawn the way `how` says, unless there is one. */
function connectOnce(
  component: MavisElement,
  resource: MavisElement,
  how: { label: string; fromResource: boolean; dotted: boolean },
): void {
  if (arrowBetween(component.id, resource.id) || arrowBetween(resource.id, component.id)) return;
  if (how.fromResource) connect(resource, component, how.label, how.dotted);
  else connect(component, resource, how.label, how.dotted);
}

/**
 * A call (or a library) from one repository's component to another's: a
 * stand-in for the other on the caller's level, and an arrow between the
 * two repositories at the top, as a map of several draws them.
 */
function connectAcrossRepos(
  from: PortalElement,
  fromComponent: RepoComponent,
  toComponent: RepoComponent,
  to: PortalElement,
): string | null {
  const label = dependencyLabel(fromComponent, toComponent);
  const name =
    toComponent.name.toLowerCase() === repoShortName(toComponent.repo!).toLowerCase()
      ? toComponent.name
      : `${repoShortName(toComponent.repo!)} › ${toComponent.name}`;
  const standIn =
    live().find(
      (e) => e.diagramId === from.diagramId && e.type !== 'portal' && labelOf(e) === name,
    ) ?? addResourceNode(from, { id: `found/${name.toLowerCase()}`, name, kind: 'external' });
  if (!arrowBetween(from.id, standIn.id)) connect(from, standIn, label);
  const fromRepo = portalInto(from.diagramId);
  const toRepo = portalInto(to.diagramId);
  if (fromRepo && toRepo && fromRepo.diagramId === toRepo.diagramId) {
    if (!arrowBetween(fromRepo.id, toRepo.id)) connect(fromRepo, toRepo, label);
  }
  return null;
}

function arrowBetween(fromId: string, toId: string): MavisElement | undefined {
  return live().find(
    (e) =>
      e.type === 'arrow' &&
      (e as unknown as { startBinding?: { elementId: string } }).startBinding?.elementId ===
        fromId &&
      (e as unknown as { endBinding?: { elementId: string } }).endBinding?.elementId === toId,
  );
}

const folderOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

/**
 * Where a new component's portal goes: with most of those in its folder, or
 * inside "Shared packages" for a library, if the map has that.
 */
function levelFor(c: RepoComponent): string {
  const root = useDiagramStore.getState().diagramPath[0];
  const repo = c.repo?.toLowerCase();
  const folder = folderOf(c.path);
  const beside = new Map<string, number>();
  for (const e of live()) {
    const { codePath } = e as PortalElement;
    if (e.type !== 'portal' || !codePath || codePath === '.' || !folder) continue;
    if (folderOf(codePath) !== folder || (repo && repoOf(e as PortalElement) !== repo)) continue;
    beside.set(e.diagramId, (beside.get(e.diagramId) ?? 0) + 1);
  }
  const [most] = [...beside].sort((a, b) => b[1] - a[1]);
  if (most) return most[0];
  // In a map of several repositories: with its repository's other components
  if (c.repo) return repoLevel(c.repo) ?? root;
  if (c.kind !== 'library') return root;
  const group = live().find(
    (e): e is PortalElement =>
      e.type === 'portal' && (e as PortalElement).label === 'Shared packages',
  );
  return group?.targetDiagramId ?? root;
}

async function showLevel(diagramId: string): Promise<void> {
  const diagrams = useDiagramStore.getState();
  if (diagrams.activeDiagramId !== diagramId) {
    diagrams.navigateToDiagram(diagramId);
    await loadDiagramElements(diagramId).catch(() => undefined);
    await new Promise((r) => requestAnimationFrame(r));
  }
}

export function focusElement(el: MavisElement): void {
  void showLevel(el.diagramId).then(() =>
    getCanvasController()?.centerOn?.({ x: el.x + el.width / 2, y: el.y + el.height / 2 }),
  );
}

/** What an investigation found it talks to, as the map's resources are ("order-placed (Kafka topic)"). */
export function findingResource(f: InvestigationFinding): RepoResource {
  const kind = f.target.kind === 'service' ? 'external' : f.target.kind;
  const specific = f.target.technology && f.target.detail;
  return {
    id: specific
      ? `${f.target.technology!.toLowerCase()}/${f.target.name}`
      : `found/${f.target.name.toLowerCase()}`,
    name: f.target.name,
    kind,
    ...(specific ? { technology: f.target.technology, detail: f.target.detail } : {}),
  };
}

/**
 * Add what an investigation found to the map (the arrow, or the resource and
 * its arrow), and show what changed. Returns a message when it can't.
 */
export async function applyFinding(
  f: InvestigationFinding,
  /** The investigated repository, in a map of several. */
  repo?: string,
): Promise<string | null> {
  return withChangesShown(() => applyFindingChange(f, repo));
}

/**
 * Bring the map in line with one change in the code, and show what changed.
 * Returns a message when it can't (e.g. a component isn't on the map).
 */
export async function applyDrift(change: DriftChange): Promise<string | null> {
  return withChangesShown(() => applyDriftChange(change));
}

/** Outline what `apply` did, on the level it did it on, and bring it into view. */
async function withChangesShown(apply: () => Promise<string | null>): Promise<string | null> {
  const before = Array.from(useElementsStore.getState().elements.values());
  const problem = await apply();
  if (!problem) {
    const level = useDiagramStore.getState().activeDiagramId;
    showChanges(
      level,
      before.filter((e) => e.diagramId === level),
    );
  }
  return problem;
}

/**
 * Draw what an investigation found, the way a drift fix would: the thing it
 * talks to (unless the map has it) and an arrow saying how. Returns a
 * message when it can't.
 */
async function applyFindingChange(
  f: InvestigationFinding,
  /** The investigated repository, in a map of several. */
  repo?: string,
): Promise<string | null> {
  const { source } = useRepoStore.getState();
  const inSet = !!repo && !!source?.repos?.length;
  const id = inSet ? `${repo}:${f.from}` : f.from;
  const comp: RepoComponent = source?.model.components.find((c) => c.id === id) ?? {
    ...(inSet ? { repo } : {}),
    id: f.from,
    name: f.fromName,
    path: f.from,
    kind: 'app',
    description: null,
    modules: [],
    dependsOn: [],
    uses: [],
  };
  // A call to another component of this repository: an arrow between their portals
  if (f.target.component) {
    const from = portalOf(comp);
    const to = portalForPath(f.target.component, inSet ? repo : undefined);
    if (!from || !to) return `Add ${!from ? comp.name : f.target.name} to the map first`;
    const ends = endsBetween(from, to);
    if (!ends) return `${comp.name} and ${f.target.name} have no level in common`;
    if (!arrowBetween(ends[0].id, ends[1].id)) connect(...ends, 'calls');
    return null;
  }
  const resource = findingResource(f);
  const problem = await applyDriftChange({
    kind: 'resource-added',
    from: { ...comp, links: [{ to: resource.id, how: f.relation, evidence: [] }] },
    resource,
  });
  if (!problem) linkToRepository(comp, resource, f.target.repository);
  return problem;
}

/** What it found lives in another repository: its box opens it (unless it has a link). */
function linkToRepository(from: RepoComponent, r: RepoResource, repository?: string): void {
  const [owner, repo, ...rest] = (repository ?? '').split('/');
  if (!owner || !repo || rest.length > 0) return;
  const { source } = useRepoStore.getState();
  const enterpriseUrl = source?.host ?? enterpriseOf(source?.connectionId);
  const link = githubUrl({ owner, repo, enterpriseUrl });
  const portal = portalOf(from);
  const box = portal && resourceNode(portal.diagramId, r);
  if (link && box && !box.link) useElementsStore.getState().updateElement(box.id, { link });
}

/**
 * Bring the map in line with one change in the code. Returns a message when
 * it can't (e.g. a component isn't on the map).
 */
async function applyDriftChange(change: DriftChange): Promise<string | null> {
  const { source } = useRepoStore.getState();
  if (!source) return 'This map is not linked to a repository';
  await loadAllLevels();

  switch (change.kind) {
    case 'component-added': {
      const level = levelFor(change.component);
      await showLevel(level);
      // Its own level as a new map's would be (what it offers, what it is); what
      // it uses is drawn as the other changes are applied
      const repoGraph = repoToGraph({
        name: '',
        components: [change.component],
        resources: [],
      });
      repoGraph.graph.subgraphs.delete(SHARED_GROUP);
      for (const sg of repoGraph.graph.subgraphs.values()) sg.parent = null;
      await importMermaidGraph(
        repoGraph.graph,
        freeSpotOnActiveDiagram(),
        elementsFor(repoGraph, (c) => {
          const ref = source.repos?.find((r) => `${r.owner}/${r.repo}` === c.repo)?.ref;
          const { connectionId } = source;
          return linkFields(c, c.repo ? { ...githubSourceOf(c.repo, ref), connectionId } : source);
        }),
      );
      return null;
    }
    case 'component-removed': {
      const portal = portalOf(change.component);
      if (!portal) return null; // already gone from the map
      // Its shapes on other components' levels go too: it's gone from the code
      const component = portal.componentId ?? portal.id;
      const ids = live()
        .filter((e) => e.id === portal.id || (!!e.componentId && e.componentId === component))
        .filter((e) => e.type !== 'text' && e.type !== 'arrow' && e.type !== 'line')
        .map((e) => e.id);
      useElementsStore.getState().deleteElements(ids);
      return null;
    }
    case 'dependency-added': {
      const from = portalOf(change.from);
      const to = portalOf(change.to);
      if (!from || !to) return `Add ${!from ? change.from.name : change.to.name} to the map first`;
      const how = dependencyLabel(change.from, change.to);
      if (change.from.repo && change.to.repo && change.from.repo !== change.to.repo) {
        return connectAcrossRepos(from, change.from, change.to, to);
      }
      // On the lowest level that shows both: between them, or what they're in
      const ends = endsBetween(from, to);
      if (!ends) return `${change.from.name} and ${change.to.name} have no level in common`;
      if (!arrowBetween(ends[0].id, ends[1].id)) connect(...ends, how);
      // On each one's own level too: what it uses, and who uses it
      const fromSelf = selfOnLevel(from);
      if (fromSelf) {
        const other =
          standInOn(fromSelf.diagramId, componentOf(to)) ?? addComponentStandIn(fromSelf, to);
        if (!arrowBetween(fromSelf.id, other.id)) connect(fromSelf, other, how);
      }
      const toSelf = selfOnLevel(to);
      if (toSelf) {
        const user =
          standInOn(toSelf.diagramId, componentOf(from)) ?? addComponentStandIn(toSelf, from);
        if (!arrowBetween(user.id, toSelf.id)) connect(user, toSelf, how);
      }
      return null;
    }
    case 'dependency-removed': {
      const from = portalOf(change.from);
      const to = portalOf(change.to);
      const ends = from && to ? endsBetween(from, to) : null;
      const arrow = ends ? arrowBetween(ends[0].id, ends[1].id) : undefined;
      if (arrow && !stillBetween(ends!, change)) {
        useElementsStore.getState().deleteElements([arrow.id]);
      }
      if (from && to) {
        const fromSelf = selfOnLevel(from);
        if (fromSelf) disconnectOnLevel(fromSelf, standInOn(fromSelf.diagramId, componentOf(to)));
        const toSelf = selfOnLevel(to);
        if (toSelf) disconnectOnLevel(toSelf, standInOn(toSelf.diagramId, componentOf(from)));
      }
      return null;
    }
    case 'resource-added': {
      const from = portalOf(change.from);
      if (!from) return `Add ${change.from.name} to the map first`;
      // On its level, or on one above, where others that use it are too
      const up = withinRepository(from, change.from.repo);
      const home =
        up.find(({ level }) => resourceNode(level, change.resource)) ??
        up.find(({ level }) => level === homeOf(change.resource)) ??
        up[0];
      const known = live().find(
        (e) => RESOURCE_SHAPES.has(e.type) && labelOf(e) === resourceLabel(change.resource),
      );
      const resource =
        resourceNode(home.level, change.resource) ??
        // (the same one as on any other level)
        addResourceNode(home.shape, change.resource, known && componentOf(known));
      // "publishes", "reads/writes"...; a consumer's arrow comes from the topic
      const how = linkDrawing(change.from, change.resource);
      connectOnce(home.shape, resource, how);
      // On the component's own level too, as the same database, topic or service
      const self = selfOnLevel(from);
      if (self) {
        const inner =
          standInOn(self.diagramId, componentOf(resource)) ??
          addResourceNode(self, change.resource, componentOf(resource));
        connectOnce(self, inner, how);
      }
      // In a map of several repositories, where repositories meet shows at the top too
      if (change.from.repo && isShareable(change.resource)) {
        const repoPortal = portalInto(up[up.length - 1].level);
        const shared =
          repoPortal &&
          (resourceNode(repoPortal.diagramId, change.resource) ??
            (change.resource.kind === 'queue' || change.resource.kind === 'external'
              ? addResourceNode(repoPortal, change.resource)
              : undefined));
        if (repoPortal && shared) connectOnce(repoPortal, shared, how);
      }
      return null;
    }
    case 'resource-removed': {
      const from = portalOf(change.from);
      const home = from
        ? withinRepository(from, change.from.repo).find(({ level }) =>
            resourceNode(level, change.resource),
          )
        : undefined;
      const resource = home && resourceNode(home.level, change.resource);
      const arrow =
        home && resource
          ? (arrowBetween(home.shape.id, resource.id) ?? arrowBetween(resource.id, home.shape.id))
          : undefined;
      if (arrow && !stillUsing(home!.shape, change)) {
        useElementsStore.getState().deleteElements([arrow.id]);
      }
      const self = from && selfOnLevel(from);
      if (self && resource) {
        disconnectOnLevel(self, standInOn(self.diagramId, componentOf(resource)));
      }
      return null;
    }
  }
}

// ── Nested levels: an arrow there can stand for several in the code ───

/** The code as it is now, as far as it's known. */
const latestModel = (): RepoModel | undefined => {
  const { latest, source } = useRepoStore.getState();
  return latest ?? source?.model;
};

/** The levels a component shows on, up to its repository's, in a map of several. */
function withinRepository(portal: PortalElement, repo?: string) {
  const up = levelsUp(portal);
  const top = repo ? up.findIndex(({ level }) => level === repoLevel(repo)) : -1;
  return top >= 0 ? up.slice(0, top + 1) : up;
}

/** The lowest level that shows all that use a resource (their own, or what they're in). */
function homeOf(r: RepoResource): string | undefined {
  const users = (latestModel()?.components ?? []).filter((c) => c.uses.includes(r.id));
  const [first, ...rest] = users.flatMap((c) => {
    const portal = portalOf(c);
    return portal ? [withinRepository(portal, c.repo).map((u) => u.level)] : [];
  });
  return first?.find((level) => rest.every((levels) => levels.includes(level)));
}

/** Whether another dependency in the code is drawn as the same arrow. */
function stillBetween(
  [from, to]: [MavisElement, MavisElement],
  gone: { from: RepoComponent; to: RepoComponent },
): boolean {
  const model = latestModel();
  if (!model || (!isGroup(from) && !isGroup(to))) return false;
  const drawnAs = (c: RepoComponent, on: MavisElement) => {
    const portal = portalOf(c);
    return !!portal && levelsUp(portal).some((u) => u.shape.id === on.id);
  };
  const inTarget = new Set(model.components.filter((c) => drawnAs(c, to)).map((c) => c.id));
  return model.components.some(
    (c) =>
      c.dependsOn.some((d) => inTarget.has(d) && !(c.id === gone.from.id && d === gone.to.id)) &&
      drawnAs(c, from),
  );
}

/** Whether something else in a nested system uses what one component in it no longer does. */
function stillUsing(shape: MavisElement, gone: { from: RepoComponent; resource: RepoResource }) {
  if (!isGroup(shape)) return false;
  return (latestModel()?.components ?? []).some((c) => {
    if (c.id === gone.from.id || !c.uses.includes(gone.resource.id)) return false;
    const portal = portalOf(c);
    return !!portal && levelsUp(portal).some((u) => u.shape.id === shape.id);
  });
}

/** A nested system that holds components, rather than being one. */
const isGroup = (e: MavisElement) => e.type === 'portal' && !(e as PortalElement).codePath;

const RESOURCE_SHAPES = new Set(['rectangle', 'cylinder', 'queue']);

function resourceNode(diagramId: string, r: RepoResource): MavisElement | undefined {
  return live().find(
    (e) =>
      e.diagramId === diagramId && RESOURCE_SHAPES.has(e.type) && labelOf(e) === resourceLabel(r),
  );
}

function addResourceNode(near: MavisElement, r: RepoResource, componentId?: string): MavisElement {
  const store = useElementsStore.getState();
  const look = resourceLook(r);
  const own = stencilById(look.stencil)?.size;
  const size = {
    width: own?.width ?? 180,
    height: own?.height ?? (look.type === 'cylinder' ? 110 : 70),
  };
  // Beside what uses it, clear of everything else, its connector too
  const onLevel = Array.from(store.elements.values()).filter((e) => e.diagramId === near.diagramId);
  const at = spotBeside(near, size, onLevel, new Set([near.id]));
  const shape = store.createElement(look.type, near.diagramId, at.x, at.y, size.width, size.height);
  if (look.icon) shape.icon = look.icon;
  colourNewShape(shape, { type: look.type, stencil: look.stencil });
  if (shape.type === 'rectangle') {
    const rect = shape as RectangleElement;
    rect.roundness = BOX_CORNER;
    if (look.stencil) rect.stencil = look.stencil;
  }
  if (componentId) shape.componentId = componentId;
  const text = makeLabel(near.diagramId, shape, resourceLabel(r), 20);
  shape.boundElements = [{ id: text.id, type: 'text' }];
  commit([shape, text]);
  return useElementsStore.getState().elements.get(shape.id)!;
}

// ── A component's own level, kept in step ─────────────────────────────

const isWiring = (e: MavisElement) => e.type === 'text' || e.type === 'arrow' || e.type === 'line';
/** The component a shape shows (for shapes from before ids, the shape's own id). */
const componentOf = (e: MavisElement) => e.componentId ?? e.id;

/**
 * The component itself on its own level, as a map from code draws it there.
 * Levels that show something else (folders, in maps made before) have none,
 * and are left as they are.
 */
function selfOnLevel(portal: MavisElement): MavisElement | undefined {
  if (portal.type !== 'portal' || !portal.componentId) return undefined;
  const level = (portal as PortalElement).targetDiagramId;
  return live().find(
    (e) =>
      e.diagramId === level &&
      e.type !== 'portal' &&
      !isWiring(e) &&
      e.componentId === portal.componentId,
  );
}

/** What stands for a component on a level (the same component as elsewhere), if anything does. */
function standInOn(level: string, componentId: string): MavisElement | undefined {
  return live().find(
    (e) => e.diagramId === level && !isWiring(e) && componentOf(e) === componentId,
  );
}

/** Another component, stood in for beside `near` on its level (the same component), leading to its own. */
function addComponentStandIn(near: MavisElement, other: PortalElement): MavisElement {
  const label = nameOf(other);
  const store = useElementsStore.getState();
  const size = { width: 180, height: 70 };
  const onLevel = Array.from(store.elements.values()).filter((e) => e.diagramId === near.diagramId);
  const at = spotBeside(near, size, onLevel, new Set([near.id]));
  const shape = store.createElement(
    'rectangle',
    near.diagramId,
    at.x,
    at.y,
    size.width,
    size.height,
  );
  shape.componentId = componentOf(other);
  if (other.targetDiagramId) shape.link = diagramLink(other.targetDiagramId);
  colourNewShape(shape, { kind: 'external' });
  (shape as RectangleElement).roundness = 20;
  const text = makeLabel(near.diagramId, shape, label, 20);
  shape.boundElements = [{ id: text.id, type: 'text' }];
  commit([shape, text]);
  return useElementsStore.getState().elements.get(shape.id)!;
}

/** Take away a connector on a component's level, and the stand-in if nothing else connects to it. */
function disconnectOnLevel(self: MavisElement, standIn: MavisElement | undefined): void {
  if (!standIn) return;
  const arrow = arrowBetween(self.id, standIn.id) ?? arrowBetween(standIn.id, self.id);
  if (!arrow) return;
  const store = useElementsStore.getState();
  store.deleteElements([arrow.id]);
  const stillUsed = live().some(
    (e) =>
      (e.type === 'arrow' || e.type === 'line') &&
      ((e as LinearElement).startBinding?.elementId === standIn.id ||
        (e as LinearElement).endBinding?.elementId === standIn.id),
  );
  if (!stillUsed) store.deleteElements([standIn.id]);
}

/** A component's label, as its portal says it. */
const nameOf = (e: MavisElement) =>
  (e.type === 'portal' ? (e as PortalElement).label : labelOf(e)) ?? '';
