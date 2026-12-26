import { beforeEach, describe, expect, it } from 'vitest';
import { keepOneSidePanel } from '../stores/sidePanels';
import { useUIStore } from '../stores/uiStore';
import { useCommentsStore } from '../stores/commentsStore';
import { usePresentStore } from '../stores/presentStore';
import { useProposalsStore } from '../stores/proposalsStore';

const open = () => ({
  layers: useUIStore.getState().showLayerPanel,
  history: useUIStore.getState().showVersionHistory,
  ai: useUIStore.getState().showAgentChat,
  comments: useCommentsStore.getState().panelOpen,
  proposals: useProposalsStore.getState().panelOpen,
  tour: usePresentStore.getState().panelOpen,
});
const names = () =>
  Object.entries(open())
    .filter(([, isOpen]) => isOpen)
    .map(([name]) => name);

describe('side panels', () => {
  beforeEach(() => {
    useUIStore.setState({ showLayerPanel: false, showVersionHistory: false, showAgentChat: false });
    useCommentsStore.setState({ panelOpen: false });
    useProposalsStore.setState({ panelOpen: false });
    usePresentStore.setState({ panelOpen: false });
  });

  it('opening one closes the one that was open, whichever they are', () => {
    const stop = keepOneSidePanel();
    useUIStore.getState().toggleVersionHistory();
    expect(names()).toEqual(['history']);
    useCommentsStore.setState({ panelOpen: true });
    expect(names()).toEqual(['comments']);
    usePresentStore.setState({ panelOpen: true });
    expect(names()).toEqual(['tour']);
    useUIStore.getState().toggleAgentChat();
    expect(names()).toEqual(['ai']);
    useUIStore.getState().toggleLayerPanel();
    expect(names()).toEqual(['layers']);
    useUIStore.getState().toggleLayerPanel();
    expect(names()).toEqual([]);
    stop();
  });

  it('leaves them alone once stopped', () => {
    keepOneSidePanel()();
    useUIStore.getState().toggleVersionHistory();
    useUIStore.getState().toggleAgentChat();
    expect(names()).toEqual(['history', 'ai']);
  });
});
