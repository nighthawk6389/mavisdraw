import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DiagramProposal } from '@mavisdraw/types';
import ProposalCard from '../ProposalCard';
import { useAgentStore } from '../../../stores/agentStore';

const apply = vi.hoisted(() =>
  vi.fn(async () => ({ added: 2, modified: 0, deleted: 0, connected: 1, recorded: 0, step: 0 })),
);
vi.mock('../applyProposal', () => ({ applyProposal: apply }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  apply.mockClear();
  useAgentStore.setState({ proposals: new Map() });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

// As the chat shows it: the model's tool output, always "pending"
const proposal: DiagramProposal = {
  proposalId: 'chat-p1',
  description: 'Add a cache in front of the API',
  status: 'pending',
  changes: [{ action: 'add', elementType: 'rectangle', label: 'Redis Cache' }],
  connections: [],
};

const button = (name: string) =>
  Array.from(container.querySelectorAll('button')).find((b) => b.textContent === name);

describe('a proposal in the AI chat', () => {
  it('applies once: a second click, or a later one, does nothing more', async () => {
    act(() => root.render(<ProposalCard proposal={proposal} />));
    const applyButton = button('Apply')!;
    await act(async () => {
      applyButton.click();
      applyButton.click();
    });
    expect(apply).toHaveBeenCalledTimes(1);
    // Applied, and it stays so though the chat's copy still says "pending"
    expect(container.textContent).toContain('Applied');
    expect(button('Apply')).toBeUndefined();
    act(() => root.render(<ProposalCard proposal={{ ...proposal }} />));
    expect(button('Apply')).toBeUndefined();
  });

  it('dismissed, it offers nothing to apply', () => {
    act(() => root.render(<ProposalCard proposal={proposal} />));
    act(() => button('Dismiss')!.click());
    expect(container.textContent).toContain('Dismissed');
    expect(apply).not.toHaveBeenCalled();
  });
});
