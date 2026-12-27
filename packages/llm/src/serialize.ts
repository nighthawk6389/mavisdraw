import type { Diagram } from '@mavisdraw/types';
import { canLink, frameContents, isFrame, parseLink } from '@mavisdraw/math';
import type {
  FrameElement,
  MavisElement,
  PortalElement,
  LinearElement,
  GitHubLink,
  RectangleElement,
} from '@mavisdraw/types';
import type { MavisDrawScene } from '@mavisdraw/types';
import { getBoundText, getElementLabel, isNote, labelDetails } from './labels.js';
import { isStencilId } from './stencils.js';

// ── Public API ──────────────────────────────────────────────

/**
 * Serialize a MavisDraw scene to LLM-readable structured Markdown.
 *
 * Topology-only: element names, types, connections, and GitHub links.
 * No coordinates, sizes, or styling information.
 */
/** A shape's or connector's own label: it's said with what it labels, not again on its own. */
function isLabel(el: MavisElement, elementMap: Map<string, MavisElement>): boolean {
  if (el.type !== 'text') return false;
  const container = (el as { containerId?: string | null }).containerId;
  return !!container && !!elementMap.get(container) && !elementMap.get(container)!.isDeleted;
}

export function serializeScene(scene: MavisDrawScene, projectName?: string): string {
  const { diagrams, elements, rootDiagramId } = scene;

  const diagramMap = new Map<string, Diagram>();
  for (const d of diagrams) {
    diagramMap.set(d.id, d);
  }

  const elementsByDiagram = new Map<string, MavisElement[]>();
  for (const el of elements) {
    if (el.isDeleted) continue;
    const list = elementsByDiagram.get(el.diagramId) ?? [];
    list.push(el);
    elementsByDiagram.set(el.diagramId, list);
  }

  const elementMap = new Map<string, MavisElement>();
  for (const el of elements) {
    if (!el.isDeleted) elementMap.set(el.id, el);
  }

  const lines: string[] = [];

  const rootDiagram = diagramMap.get(rootDiagramId);
  const title = projectName ?? rootDiagram?.title ?? 'Untitled';
  lines.push(`# Architecture: ${title}`);
  lines.push('');

  // Render diagrams recursively starting from root
  serializeDiagram(rootDiagramId, diagramMap, elementsByDiagram, elementMap, lines, 0, new Set());

  return lines.join('\n');
}

/** Names can run over lines (a list), or quote things: here they're on one line, in quotes. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').replace(/"/g, "'").trim();

const labelLine = (el: MavisElement, elementMap: Map<string, MavisElement>) =>
  oneLine(getElementLabel(el, elementMap));

// ── Internals ───────────────────────────────────────────────

function serializeDiagram(
  diagramId: string,
  diagramMap: Map<string, Diagram>,
  elementsByDiagram: Map<string, MavisElement[]>,
  elementMap: Map<string, MavisElement>,
  lines: string[],
  depth: number,
  /** Written already: a diagram two systems open into (or one round in a circle) is written once. */
  written: Set<string>,
): void {
  const diagram = diagramMap.get(diagramId);
  if (!diagram || written.has(diagramId)) return;
  written.add(diagramId);

  const diagramElements = elementsByDiagram.get(diagramId) ?? [];
  const headingPrefix = '#'.repeat(Math.min(depth + 2, 6));

  if (depth > 0) {
    lines.push(`${headingPrefix} ${oneLine(diagram.title)}`);
    lines.push('');
  }

  // Separate element types
  const shapes: MavisElement[] = [];
  const connections: LinearElement[] = [];
  const portals: PortalElement[] = [];
  const frames: FrameElement[] = [];

  for (const el of diagramElements) {
    if (el.type === 'arrow' || el.type === 'line') {
      connections.push(el as LinearElement);
    } else if (el.type === 'portal') {
      portals.push(el as PortalElement);
    } else if (isFrame(el)) {
      frames.push(el);
    } else if (el.type !== 'freedraw' && !isLabel(el, elementMap)) {
      shapes.push(el);
    }
  }

  // Elements section
  if (shapes.length > 0 || portals.length > 0 || frames.length > 0) {
    lines.push(`${headingPrefix}# Elements`);
    lines.push('');

    for (const el of shapes) {
      const label = labelLine(el, elementMap);
      const connectedTo = getConnections(el.id, connections, elementMap);
      let line = `- [${el.type}] "${label}"`;
      // What it stands for: a topic, a cache, a dead-letter queue…
      const pattern = el.type === 'rectangle' ? (el as RectangleElement).stencil : null;
      if (isStencilId(pattern)) line += ` (pattern: ${pattern})`;
      if (el.icon && /^[\w-]+$/.test(el.icon)) line += ` (icon: ${el.icon})`;
      if (connectedTo.length > 0) {
        line += ` → connected to ${connectedTo.map((c) => `"${c}"`).join(', ')}`;
      }
      lines.push(line);
      pushLink(el, diagramMap, lines);
      // The list under its name
      const text = el.type === 'text' || isNote(el) ? null : getBoundText(el, elementMap);
      const details = text ? labelDetails(text) : '';
      if (details) for (const said of details.split('\n')) lines.push(`  - text: ${said}`);
    }

    for (const portal of portals) {
      const targetDiagram = diagramMap.get(portal.targetDiagramId);
      let line = `- [portal] "${oneLine(portal.label)}"`;
      if (targetDiagram) {
        line += ` → drills into "${oneLine(targetDiagram.title)}"`;
      }
      lines.push(line);

      if (portal.githubLink) {
        lines.push(`  - github: ${formatGitHubLink(portal.githubLink)}`);
      }
      pushLink(portal, diagramMap, lines);
    }

    // Areas drawn round some of them: a team, a network, a phase
    for (const frame of frames) {
      const names = frameContents(frame, diagramElements)
        .filter((el) => el.type !== 'arrow' && el.type !== 'line' && el.type !== 'freedraw')
        .map((el) => `"${labelLine(el, elementMap)}"`);
      const name = labelLine(frame, elementMap);
      lines.push(`- [frame] "${name}"${names.length > 0 ? ` around ${names.join(', ')}` : ''}`);
      pushLink(frame, diagramMap, lines);
    }

    lines.push('');
  }

  // Connections section
  if (connections.length > 0) {
    const namedConnections = connections.filter((c) => c.startBinding && c.endBinding);
    if (namedConnections.length > 0) {
      lines.push(`${headingPrefix}# Connections`);
      lines.push('');

      for (const conn of namedConnections) {
        const fromEl = conn.startBinding ? elementMap.get(conn.startBinding.elementId) : null;
        const toEl = conn.endBinding ? elementMap.get(conn.endBinding.elementId) : null;
        if (!fromEl || !toEl) continue;

        const fromLabel = labelLine(fromEl, elementMap);
        const toLabel = labelLine(toEl, elementMap);

        // Check for bound text label on the arrow
        const arrowLabel = oneLine(getBoundText(conn, elementMap) ?? '');
        const arrowType = conn.type === 'arrow' ? '-->' : '---';

        if (arrowLabel) {
          lines.push(`- "${fromLabel}" ${arrowType}[${arrowLabel}] "${toLabel}"`);
        } else {
          lines.push(`- "${fromLabel}" ${arrowType} "${toLabel}"`);
        }
      }

      lines.push('');
    }
  }

  // Render nested diagrams
  for (const portal of portals) {
    if (portal.targetDiagramId && diagramMap.has(portal.targetDiagramId)) {
      serializeDiagram(
        portal.targetDiagramId,
        diagramMap,
        elementsByDiagram,
        elementMap,
        lines,
        depth + 1,
        written,
      );
    }
  }
}

/** Where an element's link goes: an address, or another diagram by its title. */
function pushLink(el: MavisElement, diagramMap: Map<string, Diagram>, lines: string[]): void {
  const link = canLink(el) ? parseLink(el.link) : null;
  if (link?.kind === 'web') lines.push(`  - link: ${link.url}`);
  const diagram = link?.kind === 'diagram' ? diagramMap.get(link.id) : undefined;
  if (diagram) lines.push(`  - link: "${oneLine(diagram.title)}"`);
}

function getConnections(
  elementId: string,
  connections: LinearElement[],
  elementMap: Map<string, MavisElement>,
): string[] {
  const targets: string[] = [];
  for (const conn of connections) {
    if (conn.startBinding?.elementId === elementId && conn.endBinding) {
      const target = elementMap.get(conn.endBinding.elementId);
      if (target) targets.push(labelLine(target, elementMap));
    }
  }
  return targets;
}

function formatGitHubLink(link: GitHubLink): string {
  let result = `${link.owner}/${link.repo}`;
  if (link.path) {
    result += ` @ ${link.path}`;
  }
  if (link.ref && link.ref !== 'main' && link.ref !== 'HEAD') {
    result += ` (${link.ref})`;
  }
  return result;
}
