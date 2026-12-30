import { useMemo } from 'react';
import type { LinearElement, MavisElement, PortalElement, TextElement } from '@mavisdraw/types';
import { isTable, nameIn, tableName } from '@mavisdraw/llm';
import { useProposalsStore } from '../../stores/proposalsStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { useElementsStore } from '../../stores/elementsStore';
import { usePermissionStore } from '../../stores/permissionStore';
import { useUIStore } from '../../stores/uiStore';
import ProposalChangeList from './ProposalChangeList';
import { timeAgo } from './mcpSetup';
import { PanelHeader } from '../ui/Panel';

/** Element id → the label people know it by (for "Rename X to Y"). */
function labelsById(elements: Map<string, MavisElement>): Map<string, string> {
  const names = new Map<string, string>();
  for (const el of elements.values()) {
    if (el.isDeleted) continue;
    if (el.type === 'portal') {
      const label = (el as PortalElement).label;
      if (label) names.set(el.id, label);
      continue;
    }
    if (isTable(el)) {
      names.set(el.id, tableName(el) ?? 'Table');
      continue;
    }
    for (const b of el.boundElements) {
      if (b.type !== 'text') continue;
      const name = nameIn(el, (elements.get(b.id) as TextElement | undefined)?.text);
      if (name) names.set(el.id, name);
    }
  }
  // Connectors by what they join (a link can be put on one)
  for (const el of elements.values()) {
    if (el.isDeleted || (el.type !== 'arrow' && el.type !== 'line')) continue;
    const { startBinding, endBinding } = el as LinearElement;
    const from = startBinding && names.get(startBinding.elementId);
    const to = endBinding && names.get(endBinding.elementId);
    if (from && to) names.set(el.id, `${from} → ${to}`);
  }
  return names;
}

/**
 * Map updates coding agents proposed (over MCP), for a person to apply or
 * dismiss. Applying is one undoable step on the proposal's diagram.
 */
export default function ProposalsPanel() {
  const proposals = useProposalsStore((s) => s.proposals);
  const busyId = useProposalsStore((s) => s.busyId);
  const diagrams = useDiagramStore((s) => s.diagrams);
  const elements = useElementsStore((s) => s.elements);
  const canEdit = usePermissionStore((s) => s.canEdit);
  const names = useMemo(() => labelsById(elements), [elements]);

  return (
    <aside
      className="ui-side-panel w-80 border-l"
      aria-label="Proposed map updates"
      data-testid="proposals-panel"
    >
      <PanelHeader
        title="Proposed updates"
        meta={`(${proposals.length})`}
        closeLabel="Close proposals"
        onClose={() => useProposalsStore.getState().setPanelOpen(false)}
      />

      <div className="flex-1 overflow-y-auto">
        {proposals.length === 0 ? (
          <div className="space-y-3 px-3 py-6 text-center text-sm text-ui-subtle">
            <p>Nothing waiting for review.</p>
            <p className="text-xs">
              Coding agents connected to MavisDraw propose updates here when their changes alter the
              architecture.
            </p>
            <button
              type="button"
              onClick={() => useUIStore.getState().setShowAgentAccess(true)}
              className="text-xs font-medium text-ui-accent hover:text-ui-accent-hover"
            >
              Connect a coding agent
            </button>
          </div>
        ) : (
          <ul>
            {proposals.map((p) => {
              const diagram = diagrams.get(p.diagramId);
              const busy = busyId === p.id;
              return (
                <li key={p.id} className="border-b px-3 py-3 text-sm" data-testid="proposal">
                  <div className="mb-1 flex items-center gap-1 text-[11px] text-ui-subtle">
                    <span className="rounded bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800 dark:bg-violet-500/20 dark:text-violet-300">
                      {p.source === 'pull_request' ? 'Pull request' : 'Agent'}
                    </span>
                    <span className="truncate" title={p.sourceLabel}>
                      {p.sourceLabel}
                    </span>
                    {p.authorName && <span className="shrink-0">· {p.authorName}</span>}
                    <span className="ml-auto shrink-0">{timeAgo(p.createdAt)}</span>
                  </div>
                  <p className="mb-1 font-medium text-ui-fg">{p.description}</p>
                  <button
                    type="button"
                    onClick={() => void useProposalsStore.getState().show(p.id)}
                    className="mb-2 text-[11px] text-ui-accent hover:text-ui-accent-hover"
                  >
                    On “{diagram?.title ?? 'a diagram'}” — show
                  </button>
                  {p.sourceUrl && (
                    <a
                      href={p.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mb-2 ml-2 text-[11px] text-ui-accent hover:text-ui-accent-hover"
                    >
                      View source
                    </a>
                  )}
                  <ProposalChangeList
                    changes={p.changes}
                    connections={p.connections}
                    names={names}
                    diagramId={p.diagramId}
                    className="mb-3 text-xs"
                  />
                  {canEdit ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy || !!busyId}
                        onClick={() => void useProposalsStore.getState().apply(p.id)}
                        className="ui-btn ui-btn-primary ui-btn-sm"
                      >
                        {busy ? 'Working…' : 'Apply'}
                      </button>
                      <button
                        type="button"
                        disabled={!!busyId}
                        onClick={() => void useProposalsStore.getState().dismiss(p.id)}
                        className="rounded bg-ui-border px-3 py-1 text-xs font-medium text-ui-fg hover:bg-ui-border-strong disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-ui-subtle">
                      People who can edit the map apply or dismiss proposals.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
