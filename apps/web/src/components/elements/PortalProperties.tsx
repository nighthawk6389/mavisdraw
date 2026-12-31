import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { registerNewDiagram } from '../../services/diagramSync';
import { getCanvasController } from '../canvas/canvasController';
import { renameEverywhere } from '../../services/modelSync';
import { useElementsStore } from '../../stores/elementsStore';
import { useSelectionStore } from '../../stores/selectionStore';
import { useDiagramStore } from '../../stores/diagramStore';
import { useGitHubStore } from '../../stores/githubStore';
import ConnectGitHub from '../github/ConnectGitHub';
import RepoBrowser from '../github/RepoBrowser';
import { githubUrl } from '../../repo/githubUrl';
import type { PortalElement, PortalStyle, GitHubLink } from '@mavisdraw/types';
import Select from '../ui/Select';
import { Field, SectionTitle } from '../ui/Panel';

const PORTAL_STYLES: { value: PortalStyle; label: string }[] = [
  { value: 'card', label: 'Card' },
  { value: 'badge', label: 'Badge' },
  { value: 'expanded', label: 'Expanded' },
];

export default function PortalProperties() {
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const elements = useElementsStore((s) => s.elements);
  const updateElement = useElementsStore((s) => s.updateElement);
  const createDiagram = useDiagramStore((s) => s.createDiagram);
  const navigateToDiagram = useDiagramStore((s) => s.navigateToDiagram);
  const activeDiagramId = useDiagramStore((s) => s.activeDiagramId);
  const diagrams = useDiagramStore((s) => s.diagrams);

  // Get the selected portal element (if exactly one portal is selected)
  const selectedPortal = useMemo((): PortalElement | null => {
    if (selectedIds.size !== 1) return null;
    const id = Array.from(selectedIds)[0];
    const el = elements.get(id);
    if (!el || el.type !== 'portal') return null;
    return el as PortalElement;
  }, [selectedIds, elements]);

  // Get list of existing diagrams for linking
  const availableDiagrams = useMemo(() => {
    const result: { id: string; title: string }[] = [];
    for (const diagram of diagrams.values()) {
      // Exclude the current diagram itself and diagrams that are ancestors
      // (to prevent circular references)
      if (diagram.id !== activeDiagramId) {
        result.push({ id: diagram.id, title: diagram.title });
      }
    }
    return result.sort((a, b) => a.title.localeCompare(b.title));
  }, [diagrams, activeDiagramId]);

  const handleLabelChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!selectedPortal) return;
      updateElement(selectedPortal.id, { label: e.target.value } as Partial<PortalElement>);
    },
    [selectedPortal, updateElement],
  );

  const handleStyleChange = useCallback(
    (portalStyle: PortalStyle) => {
      if (!selectedPortal) return;
      // (Expanded shows what's inside as a picture: one of it as it is now)
      const picture =
        portalStyle === 'expanded' && selectedPortal.targetDiagramId
          ? getCanvasController()?.pictureOf?.(selectedPortal.targetDiagramId)
          : undefined;
      updateElement(selectedPortal.id, {
        portalStyle,
        ...(picture && { thumbnailDataUrl: picture }),
      } as Partial<PortalElement>);
    },
    [selectedPortal, updateElement],
  );

  const handleCreateChildDiagram = useCallback(() => {
    if (!selectedPortal) return;
    const diagram = createDiagram(
      activeDiagramId,
      selectedPortal.id,
      selectedPortal.label || 'New Diagram',
    );
    registerNewDiagram(diagram);
    updateElement(selectedPortal.id, {
      targetDiagramId: diagram.id,
    } as Partial<PortalElement>);
  }, [selectedPortal, activeDiagramId, createDiagram, updateElement]);

  const handleLinkExisting = useCallback(
    (diagramId: string) => {
      if (!selectedPortal) return;
      if (diagramId) {
        updateElement(selectedPortal.id, {
          targetDiagramId: diagramId,
        } as Partial<PortalElement>);
      }
    },
    [selectedPortal, updateElement],
  );

  const handleDetach = useCallback(() => {
    if (!selectedPortal) return;
    updateElement(selectedPortal.id, {
      targetDiagramId: '',
      thumbnailDataUrl: null,
    } as Partial<PortalElement>);
  }, [selectedPortal, updateElement]);

  const handleEnterDiagram = useCallback(() => {
    if (!selectedPortal || !selectedPortal.targetDiagramId) return;
    navigateToDiagram(selectedPortal.targetDiagramId);
  }, [selectedPortal, navigateToDiagram]);

  // GitHub link handlers
  const connections = useGitHubStore((s) => s.connections);
  // (Asked once: the accounts connected in an earlier visit aren't known yet)
  useEffect(() => {
    if (!useGitHubStore.getState().hosts) void useGitHubStore.getState().initialize();
  }, []);
  const [showRepoBrowser, setShowRepoBrowser] = useState(false);

  const handleLinkGitHub = useCallback(
    (link: GitHubLink) => {
      if (!selectedPortal) return;
      updateElement(selectedPortal.id, { githubLink: link } as Partial<PortalElement>);
      setShowRepoBrowser(false);
    },
    [selectedPortal, updateElement],
  );

  const handleUnlinkGitHub = useCallback(() => {
    if (!selectedPortal) return;
    updateElement(selectedPortal.id, { githubLink: null } as Partial<PortalElement>);
  }, [selectedPortal, updateElement]);

  if (!selectedPortal) return null;

  const hasTarget = selectedPortal.targetDiagramId !== '';
  const targetDiagram = hasTarget ? diagrams.get(selectedPortal.targetDiagramId) : null;

  const onGitHub = selectedPortal.githubLink ? githubUrl(selectedPortal.githubLink) : null;

  const action = 'ui-btn ui-btn-sm w-full justify-start';
  return (
    <div
      className="ui-island flex w-60 max-sm:w-full animate-slide-in-right flex-col gap-3 p-3"
      data-testid="portal-properties"
      role="group"
      aria-label="Nested diagram"
    >
      <SectionTitle>Nested diagram</SectionTitle>

      <Field label="Name">
        <input
          type="text"
          className="ui-input h-8 px-2.5"
          value={selectedPortal.label}
          onChange={handleLabelChange}
          // Renamed everywhere it appears once you're done typing
          onBlur={() => renameEverywhere(selectedPortal.id)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          placeholder="What it’s called"
        />
      </Field>

      <Field label="Style">
        <Select
          label="Style"
          size="sm"
          value={selectedPortal.portalStyle}
          options={PORTAL_STYLES}
          onChange={handleStyleChange}
        />
      </Field>

      {hasTarget && targetDiagram && (
        <div className="rounded-md bg-ui-accent-soft px-2 py-1.5 text-xs text-ui-accent">
          Opens into <strong>{targetDiagram.title}</strong>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        {hasTarget ? (
          <>
            <button
              type="button"
              className={`${action} ui-btn-secondary`}
              onClick={handleEnterDiagram}
            >
              Open the diagram
            </button>
            <button type="button" className={`${action} ui-btn-ghost`} onClick={handleDetach}>
              Detach
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`${action} ui-btn-secondary`}
              onClick={handleCreateChildDiagram}
            >
              Give it a diagram
            </button>
            <Field label="Or open into one that exists">
              <Select
                label="Link an existing diagram"
                size="sm"
                value=""
                placeholder="Choose a diagram…"
                options={availableDiagrams.map((d) => ({ value: d.id, label: d.title }))}
                onChange={handleLinkExisting}
              />
            </Field>
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-ui-border pt-3">
        <SectionTitle as="h4">GitHub</SectionTitle>
        {selectedPortal.githubLink ? (
          <>
            <div className="rounded-md bg-ui-sunken px-2 py-1.5 text-xs text-ui-fg">
              <span className="font-medium">
                {selectedPortal.githubLink.owner}/{selectedPortal.githubLink.repo}
              </span>
              {selectedPortal.githubLink.path && (
                <span className="text-ui-subtle"> / {selectedPortal.githubLink.path}</span>
              )}
              {selectedPortal.githubLink.ref &&
                selectedPortal.githubLink.ref !== 'main' &&
                selectedPortal.githubLink.ref !== 'HEAD' && (
                  <span className="text-ui-subtle"> ({selectedPortal.githubLink.ref})</span>
                )}
            </div>
            {connections.length > 0 ? (
              <button
                type="button"
                className={`${action} ui-btn-secondary`}
                onClick={() => setShowRepoBrowser(true)}
              >
                Browse the code
              </button>
            ) : (
              <ConnectGitHub />
            )}
            {onGitHub && (
              <a
                className={`${action} ui-btn-secondary`}
                href={onGitHub}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open on GitHub
              </a>
            )}
            <button
              type="button"
              className={`${action} ui-btn-ghost text-ui-danger hover:bg-ui-danger/10 hover:text-ui-danger`}
              onClick={handleUnlinkGitHub}
            >
              Unlink the repository
            </button>
          </>
        ) : connections.length > 0 ? (
          <button
            type="button"
            className={`${action} ui-btn-secondary`}
            onClick={() => setShowRepoBrowser(true)}
          >
            Link a repository
          </button>
        ) : (
          <ConnectGitHub />
        )}
      </div>

      {/* Repo Browser overlay */}
      {showRepoBrowser && connections.length > 0 && (
        <RepoBrowser
          connectionId={connections[0].id}
          initialOwner={selectedPortal.githubLink?.owner}
          initialRepo={selectedPortal.githubLink?.repo}
          initialPath={selectedPortal.githubLink?.path}
          initialRef={selectedPortal.githubLink?.ref}
          onSelect={handleLinkGitHub}
          onClose={() => setShowRepoBrowser(false)}
        />
      )}
    </div>
  );
}
