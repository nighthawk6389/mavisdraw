import { useUIStore } from './uiStore';
import { useCommentsStore } from './commentsStore';
import { usePresentStore } from './presentStore';
import { useProposalsStore } from './proposalsStore';

/**
 * The columns that open on the editor's right. One at a time: each takes
 * its width from the canvas, and four of them left a laptop with 214px of
 * diagram.
 */
const PANELS = [
  {
    isOpen: () => useUIStore.getState().showLayerPanel,
    close: () => useUIStore.setState({ showLayerPanel: false }),
  },
  {
    isOpen: () => useUIStore.getState().showVersionHistory,
    close: () => useUIStore.setState({ showVersionHistory: false }),
  },
  {
    isOpen: () => useUIStore.getState().showAgentChat,
    close: () => useUIStore.setState({ showAgentChat: false }),
  },
  {
    isOpen: () => useCommentsStore.getState().panelOpen,
    close: () => useCommentsStore.setState({ panelOpen: false }),
  },
  {
    isOpen: () => useProposalsStore.getState().panelOpen,
    close: () => useProposalsStore.setState({ panelOpen: false }),
  },
  {
    isOpen: () => usePresentStore.getState().panelOpen,
    close: () => usePresentStore.setState({ panelOpen: false }),
  },
] as const;

/** Opening one side panel closes the one that was open. Returns how to stop. */
export function keepOneSidePanel(): () => void {
  let open = PANELS.map((p) => p.isOpen());
  const check = () => {
    const now = PANELS.map((p) => p.isOpen());
    const opened = now.findIndex((isOpen, i) => isOpen && !open[i]);
    open = now;
    if (opened < 0) return;
    // Closing one runs this again: what's open is up to date by then
    open = now.map((_, i) => i === opened);
    PANELS.forEach((p, i) => {
      if (i !== opened && now[i]) p.close();
    });
  };
  const stops = [useUIStore, useCommentsStore, useProposalsStore, usePresentStore].map((s) =>
    s.subscribe(check),
  );
  return () => stops.forEach((stop) => stop());
}
