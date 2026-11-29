import React, { useRef, useState } from 'react';
import type { DiagramProposal } from '@mavisdraw/types';
import ProposalChangeList from './ProposalChangeList';
import { useAgentStore } from '../../stores/agentStore';
import { useElementsStore } from '../../stores/elementsStore';
import { toast } from '../../stores/toastStore';
import { applyProposal } from './applyProposal';

export default function ProposalCard({ proposal }: { proposal: DiagramProposal }) {
  // The chat shows the proposal as the model sent it; what's become of it is in the store
  const status =
    useAgentStore((s) => s.proposals.get(proposal.proposalId)?.status) ?? proposal.status;
  const resolve = useAgentStore((s) => s.resolve);

  const [applying, setApplying] = useState(false);
  // Two quick clicks are one apply
  const busy = useRef(false);

  const handleApply = async () => {
    if (busy.current || status !== 'pending') return;
    busy.current = true;
    setApplying(true);
    try {
      const result = await applyProposal(proposal);
      resolve(proposal, 'applied');
      const parts = [
        result.added && `${result.added} added`,
        result.connected && `${result.connected} connected`,
        result.modified && `${result.modified} changed`,
        result.deleted && `${result.deleted} removed`,
      ].filter(Boolean);
      toast(`Applied: ${parts.join(', ') || 'no changes'}`, 'success', {
        label: 'Undo',
        run: () => useElementsStore.getState().undo(),
      });
    } catch (err) {
      toast(
        `Couldn't apply proposal: ${err instanceof Error ? err.message : String(err)}`,
        'error',
      );
    } finally {
      busy.current = false;
      setApplying(false);
    }
  };

  const handleDismiss = () => {
    resolve(proposal, 'dismissed');
  };

  const isResolved = status !== 'pending';

  return (
    <div className="border border-ui-border rounded-lg p-3 bg-ui-sunken text-sm">
      <p className="font-medium text-ui-fg mb-2">{proposal.description}</p>

      <ProposalChangeList
        changes={proposal.changes}
        connections={proposal.connections}
        className="mb-3"
      />

      {isResolved ? (
        <span
          className={`text-xs font-medium px-2 py-1 rounded ${
            status === 'applied' ? 'bg-ui-success/15 text-ui-success' : 'bg-ui-hover text-ui-subtle'
          }`}
        >
          {status === 'applied' ? 'Applied' : 'Dismissed'}
        </span>
      ) : (
        <div className="flex gap-2">
          <button
            onClick={() => void handleApply()}
            disabled={applying}
            className="ui-btn ui-btn-primary ui-btn-sm"
          >
            {applying ? 'Applying…' : 'Apply'}
          </button>
          <button
            onClick={handleDismiss}
            className="px-3 py-1 text-xs font-medium text-ui-muted bg-ui-border hover:bg-ui-border-strong rounded"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
