import { useEffect, useCallback, useMemo } from 'react';
import { followedViewportKey, useCollaborationStore } from '../stores/collaborationStore';
import { useAuthStore } from '../stores/authStore';
import { useCellStore } from '../stores/cellStore';
import { useSelectionStore } from '../stores/selectionStore';
import { useDiagramStore } from '../stores/diagramStore';
import { ensureDiagramKnown, loadDiagramElements } from '../services/diagramSync';
import type { Viewport } from '@mavisdraw/types';

export function useCollaboration(diagramId: string | null) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const connectionStatus = useCollaborationStore((s) => s.connectionStatus);
  const currentDiagramId = useCollaborationStore((s) => s.currentDiagramId);
  // A string: this re-renders the canvas only when the followed view moves
  const followedKey = useCollaborationStore((s) =>
    followedViewportKey(s.connectedUsers, s.followingUserId),
  );
  const selectedIds = useSelectionStore((s) => s.selectedIds);

  // Connect when diagram changes (handles both initial connect and room switching)
  useEffect(() => {
    if (!diagramId || !isAuthenticated || !user) return;

    // Skip if already connected to this diagram
    if (diagramId === currentDiagramId) return;

    useCollaborationStore.getState().connect(diagramId, user.id, user.name);
  }, [diagramId, isAuthenticated, user, currentDiagramId]);

  // Disconnect on unmount
  useEffect(() => {
    return () => {
      useCollaborationStore.getState().disconnect();
    };
  }, []);

  // The person we follow went to another level (in or out): go there too
  const followTarget = useCollaborationStore((s) => s.followTarget);
  useEffect(() => {
    if (!followTarget || followTarget === diagramId) return;
    let cancelled = false;
    void ensureDiagramKnown(followTarget).then((known) => {
      if (cancelled) return;
      if (!known) {
        // Somewhere we can't open: stop following rather than stay behind silently
        useCollaborationStore.setState({ followingUserId: null, followTarget: null });
        return;
      }
      useDiagramStore.getState().navigateToDiagram(followTarget);
      void loadDiagramElements(followTarget).catch(() => undefined);
    });
    return () => {
      cancelled = true;
    };
  }, [followTarget, diagramId]);

  // Sync selection to awareness
  useEffect(() => {
    if (connectionStatus !== 'connected') return;
    useCollaborationStore.getState().updateSelection(Array.from(selectedIds));
  }, [selectedIds, connectionStatus]);

  const picked = useCellStore((s) => s.picked);
  useEffect(() => {
    if (connectionStatus !== 'connected') return;
    useCollaborationStore.getState().updatePickedCells(picked);
  }, [picked, connectionStatus]);

  // Derive followed user's viewport during render (not in an effect)
  const followedViewport = useMemo(
    (): Viewport | null => (followedKey ? (JSON.parse(followedKey) as Viewport) : null),
    [followedKey],
  );

  const handleMouseMove = useCallback((x: number, y: number) => {
    useCollaborationStore.getState().updateCursor(x, y);
  }, []);

  const handleViewportChange = useCallback((viewport: Viewport) => {
    useCollaborationStore.getState().updateViewport(viewport);
  }, []);

  return {
    handleMouseMove,
    handleViewportChange,
    followedViewport,
    isConnected: connectionStatus === 'connected',
    connectionStatus,
  };
}
