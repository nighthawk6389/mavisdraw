import React, { useState, useCallback, useMemo } from 'react';
import { useDiagramStore, buildTreeForParent } from '../../stores/diagramStore';
import type { DiagramTreeNode } from '../../stores/diagramStore';
import { useUIStore } from '../../stores/uiStore';
import { useElementsStore } from '../../stores/elementsStore';
import type { MavisElement } from '@mavisdraw/types';
import { diffElementMaps } from '../../stores/history';
import { PanelHeader } from '../ui/Panel';
import { useCompact } from '../../hooks/useNarrow';
import { removedLevelsKey } from '../../editor/removedLevels';

interface TreeNodeProps {
  node: DiagramTreeNode;
  activeDiagramId: string;
  depth: number;
  onNavigate: (diagramId: string) => void;
  onRename: (diagramId: string, newTitle: string) => void;
  onDelete: (diagramId: string) => void;
  onCreateChild: (parentId: string) => void;
  getElementCount: (diagramId: string) => number;
}

function TreeNode({
  node,
  activeDiagramId,
  depth,
  onNavigate,
  onRename,
  onDelete,
  onCreateChild,
  getElementCount,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(node.diagram.title);
  const [showContextMenu, setShowContextMenu] = useState(false);

  const isActive = node.diagram.id === activeDiagramId;
  const hasChildren = node.children.length > 0;
  const elementCount = getElementCount(node.diagram.id);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setShowContextMenu(true);
  }, []);

  const handleRenameSubmit = useCallback(() => {
    if (editTitle.trim()) {
      onRename(node.diagram.id, editTitle.trim());
    }
    setIsEditing(false);
  }, [editTitle, node.diagram.id, onRename]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        handleRenameSubmit();
      } else if (e.key === 'Escape') {
        setEditTitle(node.diagram.title);
        setIsEditing(false);
      }
    },
    [handleRenameSubmit, node.diagram.title],
  );

  // Close context menu on outside click
  React.useEffect(() => {
    if (!showContextMenu) return;
    const handler = () => setShowContextMenu(false);
    window.addEventListener('click', handler);
    return () => window.removeEventListener('click', handler);
  }, [showContextMenu]);

  return (
    <div>
      <div
        className={`flex items-center h-7 coarse:h-11 px-1 cursor-pointer rounded-md group relative transition-colors
          ${isActive ? 'bg-ui-accent-soft font-medium text-ui-accent' : 'hover:bg-ui-hover text-ui-fg'}
        `}
        aria-current={isActive ? 'page' : undefined}
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
        onClick={() => onNavigate(node.diagram.id)}
        onContextMenu={handleContextMenu}
        data-testid={`tree-node-${node.diagram.id}`}
      >
        {/* Expand/collapse toggle */}
        <button
          className={`w-4 h-4 coarse:h-11 coarse:w-9 flex items-center justify-center text-xs mr-1 flex-shrink-0
            ${hasChildren ? 'text-ui-subtle' : 'text-transparent'}`}
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) setExpanded(!expanded);
          }}
        >
          {hasChildren ? (expanded ? '\u25BE' : '\u25B8') : '\u00B7'}
        </button>

        {/* Title or edit input */}
        {isEditing ? (
          <input
            className="flex-1 text-xs bg-ui-surface border border-ui-accent/40 rounded px-1 py-0
              outline-none min-w-0"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onBlur={handleRenameSubmit}
            onKeyDown={handleKeyDown}
            onClick={(e) => e.stopPropagation()}
            autoFocus
          />
        ) : (
          <span
            className={`flex-1 text-xs coarse:text-sm truncate ${isActive ? 'font-semibold' : ''}`}
            title={node.diagram.title}
          >
            {node.diagram.title}
          </span>
        )}

        {/* Element count */}
        <span className="text-[10px] text-ui-subtle ml-1 flex-shrink-0">
          {elementCount}
        </span>

        {/* Context menu */}
        {showContextMenu && (
          <div
            className="ui-popover absolute right-0 top-full z-50 mt-1 min-w-[140px] p-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="ui-menu-item"
              onClick={() => {
                setIsEditing(true);
                setShowContextMenu(false);
              }}
            >
              Rename
            </button>
            <button
              className="ui-menu-item"
              onClick={() => {
                onCreateChild(node.diagram.id);
                setShowContextMenu(false);
              }}
            >
              Create child
            </button>
            {node.diagram.parentDiagramId !== null && (
              <button
                className="ui-menu-item text-ui-danger hover:bg-ui-danger/10"
                onClick={() => {
                  onDelete(node.diagram.id);
                  setShowContextMenu(false);
                }}
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      {/* Children */}
      {hasChildren && expanded && (
        <div>
          {node.children.map((child) => (
            <TreeNode
              key={child.diagram.id}
              node={child}
              activeDiagramId={activeDiagramId}
              depth={depth + 1}
              onNavigate={onNavigate}
              onRename={onRename}
              onDelete={onDelete}
              onCreateChild={onCreateChild}
              getElementCount={getElementCount}
            />
          ))}
        </div>
      )}
    </div>
  );
}

let countedFrom: Map<string, MavisElement> | null = null;
let countedKey = '';

/** Which diagram an element counts towards, if any. */
const countsFor = (el: MavisElement | undefined) => (el && !el.isDeleted ? el.diagramId : null);

/**
 * "diagramId:count|…" for live elements — stable while only positions
 * change. Evaluated on every store change (each pointer move of a drag), so
 * it starts from the last answer and the changes since (the diff undo
 * history already worked out for this update), counting again only when
 * something was added, removed or moved to another diagram.
 */
export function elementCountsKey(elements: Map<string, MavisElement>): string {
  if (elements === countedFrom) return countedKey;
  if (countedFrom) {
    const before = countedFrom;
    const same = diffElementMaps(before, elements).every(
      (id) => countsFor(before.get(id)) === countsFor(elements.get(id)),
    );
    if (same) {
      countedFrom = elements;
      return countedKey;
    }
  }
  const counts: Record<string, number> = {};
  for (const el of elements.values()) {
    if (!el.isDeleted) counts[el.diagramId] = (counts[el.diagramId] ?? 0) + 1;
  }
  countedFrom = elements;
  countedKey = Object.keys(counts)
    .sort()
    .map((id) => `${id}:${counts[id]}`)
    .join('|');
  return countedKey;
}

function parseCountsKey(key: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (!key) return counts;
  for (const part of key.split('|')) {
    const at = part.lastIndexOf(':');
    counts.set(part.slice(0, at), Number(part.slice(at + 1)));
  }
  return counts;
}

export default function DiagramTreeSidebar() {
  const showDiagramTree = useUIStore((s) => s.showDiagramTree);
  const toggleDiagramTree = useUIStore((s) => s.toggleDiagramTree);
  const compact = useCompact();
  const diagrams = useDiagramStore((s) => s.diagrams);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const navigateToDiagram = useDiagramStore((s) => s.navigateToDiagram);
  const updateDiagram = useDiagramStore((s) => s.updateDiagram);
  const deleteDiagram = useDiagramStore((s) => s.deleteDiagram);
  const createDiagram = useDiagramStore((s) => s.createDiagram);
  // Subscribe to the counts only (a string), not the elements Map: moving
  // shapes must not re-render the tree on every pointer move.
  const countsKey = useElementsStore((s) => elementCountsKey(s.elements));
  const counts = useMemo(() => parseCountsKey(countsKey), [countsKey]);

  // Levels whose component was deleted aren't listed (undo brings them back)
  const removedKey = useElementsStore((s) =>
    removedLevelsKey(useDiagramStore.getState().diagrams, s.elements),
  );
  const tree = useMemo(() => {
    const removed = new Set(removedKey ? removedKey.split('|') : []);
    if (removed.size === 0) return buildTreeForParent(diagrams, null);
    const shown = new Map(Array.from(diagrams).filter(([id]) => !removed.has(id)));
    return buildTreeForParent(shown, null);
  }, [diagrams, removedKey]);

  const getElementCount = useCallback((diagramId: string) => counts.get(diagramId) ?? 0, [counts]);

  const handleRename = useCallback(
    (diagramId: string, newTitle: string) => {
      updateDiagram(diagramId, { title: newTitle });
    },
    [updateDiagram],
  );

  const handleDelete = useCallback(
    (diagramId: string) => {
      deleteDiagram(diagramId);
    },
    [deleteDiagram],
  );

  const handleCreateChild = useCallback(
    (parentId: string) => {
      createDiagram(parentId, null, 'New Diagram');
    },
    [createDiagram],
  );

  const navigate = useCallback(
    (diagramId: string) => {
      navigateToDiagram(diagramId);
      // (On a phone it covers the diagram just picked)
      if (compact) toggleDiagramTree();
    },
    [navigateToDiagram, compact, toggleDiagramTree],
  );

  if (!showDiagramTree) return null;

  return (
    <aside
      aria-label="Diagrams"
      className="ui-side-panel z-10 w-52 select-none border-r"
      data-testid="diagram-tree-sidebar"
    >
      <PanelHeader
        title="Diagrams"
        closeLabel="Close the diagram tree"
        onClose={toggleDiagramTree}
      />

      {/* Tree content */}
      <div className="flex-1 overflow-y-auto py-1">
        {tree.map((node) => (
          <TreeNode
            key={node.diagram.id}
            node={node}
            activeDiagramId={activeDiagramId}
            depth={0}
            onNavigate={navigate}
            onRename={handleRename}
            onDelete={handleDelete}
            onCreateChild={handleCreateChild}
            getElementCount={getElementCount}
          />
        ))}
      </div>
    </aside>
  );
}
