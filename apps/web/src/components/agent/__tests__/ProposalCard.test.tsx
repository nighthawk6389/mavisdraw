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

it('says what becomes of a shape, and what a new system holds', () => {
  const changes: DiagramProposal['changes'] = [
    {
      action: 'add',
      elementType: 'portal',
      label: 'Shipping',
      contents: { markdown: '…', shapes: ['Labels', 'Carriers'], total: 5 },
    },
    { action: 'modify', elementId: 'Orders DB', elementType: 'cylinder' },
    { action: 'modify', elementId: 'events', properties: { stencil: 'topic' } },
    { action: 'modify', elementId: 'Orders', elementType: 'portal' },
  ];
  act(() => root.render(<ProposalCard proposal={{ ...proposal, changes }} />));
  const items = Array.from(container.querySelectorAll('li')).map((li) => li.textContent);
  expect(items).toEqual([
    '+Add "Shipping" (nested system)With 5 shapes inside: Labels, Carriers and 3 more',
    '~Draw "Orders DB" as a datastore',
    '~Draw "events" as a topic',
    '~Draw "Orders" as a nested system',
  ]);
});

it('says where the links it sets go, and which it removes', () => {
  const changes: DiagramProposal['changes'] = [
    { action: 'modify', elementId: 'Orders', link: 'https://acme.com/runbook' },
    { action: 'modify', elementId: 'Billing', link: null },
    { action: 'add', elementType: 'queue', label: 'Jobs', link: 'diagram:gone' },
  ];
  const connections = [{ fromLabel: 'Web', toLabel: 'Orders', link: 'https://api.acme.com/' }];
  act(() => root.render(<ProposalCard proposal={{ ...proposal, changes, connections }} />));
  const items = Array.from(container.querySelectorAll('li')).map((li) => li.textContent);
  expect(items).toEqual([
    '~Link "Orders"Opensacme.com/runbook',
    '~Remove the link of "Billing"',
    '+Add "Jobs" (queue)Its link goes nowhere: left out',
    '→"Web" → "Orders"Opensapi.acme.com',
  ]);
});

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
