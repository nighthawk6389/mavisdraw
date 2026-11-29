import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { InvestigationEvent, InvestigationFinding } from '../services/api';

const api = vi.hoisted(() => ({
  apiRunInvestigation: vi.fn(),
  apiLatestInvestigation: vi.fn(),
  apiSetFindingStatus: vi.fn(),
}));
vi.mock('../services/api', () => api);

const { useInvestigationStore } = await import('../repo/investigationStore');
const { findingResource } = await import('../repo/repoMap');
const { describeFinding } = await import('../components/repo/InvestigationPanel');

const ledger: InvestigationFinding = {
  from: 'services/billing',
  fromName: 'billing',
  relation: 'calls',
  target: { name: 'Ledger', kind: 'service', repository: 'acme/ledger' },
  summary: 'billing records invoices in the Ledger.',
  evidence: [{ repository: 'acme/shop', path: 'services/billing/src/invoices.ts', line: 4 }],
  confidence: 'high',
  rule: { id: 'ledger', name: 'Ledger', kind: 'external', packages: ['@acme/ledger-client'] },
  status: 'new',
};
const topic: InvestigationFinding = {
  ...ledger,
  relation: 'publishes',
  target: { name: 'invoice-sent', kind: 'queue', technology: 'Kafka', detail: 'topic' },
  rule: undefined,
};

describe('how a finding reads and draws', () => {
  it('in the map’s own words', () => {
    expect(describeFinding(ledger)).toBe('billing calls Ledger');
    expect(describeFinding(topic)).toBe('billing publishes to invoice-sent (Kafka topic)');
    expect(
      describeFinding({
        ...ledger,
        target: { name: 'orders', kind: 'service', component: 'services/orders' },
      }),
    ).toBe('billing calls orders');
  });

  it('as a resource like the analyzer’s (so the map’s node is found again)', () => {
    expect(findingResource(topic)).toEqual({
      id: 'kafka/invoice-sent',
      name: 'invoice-sent',
      kind: 'queue',
      technology: 'Kafka',
      detail: 'topic',
    });
    expect(findingResource(ledger)).toEqual({
      id: 'found/ledger',
      name: 'Ledger',
      kind: 'external',
    });
  });
});

describe('the investigation in the editor', () => {
  beforeEach(() => {
    useInvestigationStore.setState({
      projectId: null,
      investigation: null,
      running: false,
      progress: [],
      error: null,
      controller: null,
    });
    vi.resetAllMocks();
  });

  it('shows what it’s doing and its findings as they arrive, then what the server kept', async () => {
    let send!: (e: InvestigationEvent) => void;
    let finish!: () => void;
    api.apiRunInvestigation.mockImplementation(
      (_p: string, _c: boolean, onEvent: (e: InvestigationEvent) => void) => {
        send = onEvent;
        return new Promise<void>((resolve) => (finish = resolve));
      },
    );
    api.apiLatestInvestigation.mockResolvedValue({
      investigation: {
        id: 'inv1',
        findings: [ledger],
        status: 'done',
        summary: 'kept',
        usage: { reads: 3 },
      },
    });
    const run = useInvestigationStore.getState().start('p1', true);
    expect(useInvestigationStore.getState().running).toBe(true);
    expect(api.apiRunInvestigation).toHaveBeenCalledWith(
      'p1',
      true,
      expect.any(Function),
      expect.any(AbortSignal),
      undefined,
    );

    send({ type: 'progress', text: 'Reading acme/shop’s build and deployment files' });
    send({ type: 'started', id: 'inv1', reach: 'acme/shop', leads: 1 });
    send({ type: 'progress', text: 'Reading acme/ledger/README.md' });
    send({ type: 'finding', index: 0, finding: ledger });
    send({ type: 'finished', status: 'done', summary: 'billing calls Ledger.' });
    const live = useInvestigationStore.getState();
    expect(live.progress).toEqual([
      'Reading acme/shop’s build and deployment files',
      'Reading acme/ledger/README.md',
    ]);
    expect(live.investigation).toMatchObject({
      id: 'inv1',
      status: 'done',
      summary: 'billing calls Ledger.',
      findings: [ledger],
    });

    finish();
    await run;
    await vi.waitFor(() =>
      expect(useInvestigationStore.getState().investigation?.summary).toBe('kept'),
    );
    expect(useInvestigationStore.getState().running).toBe(false);
  });

  it('in a map of several repositories, starts from the one picked', async () => {
    api.apiRunInvestigation.mockResolvedValueOnce(undefined);
    api.apiLatestInvestigation.mockResolvedValue({ investigation: null });
    await useInvestigationStore.getState().start('p1', false, 'acme/billing');
    expect(api.apiRunInvestigation).toHaveBeenCalledWith(
      'p1',
      false,
      expect.any(Function),
      expect.any(AbortSignal),
      'acme/billing',
    );
    expect(useInvestigationStore.getState().repository).toBe('acme/billing');
  });

  it('says why it couldn’t start, and stops when asked', async () => {
    api.apiRunInvestigation.mockRejectedValueOnce(new Error('Connect your GitHub account'));
    api.apiLatestInvestigation.mockResolvedValue({ investigation: null });
    await useInvestigationStore.getState().start('p1', false);
    expect(useInvestigationStore.getState().error).toBe('Connect your GitHub account');

    let signal!: AbortSignal;
    api.apiRunInvestigation.mockImplementationOnce(
      (_p: string, _c: boolean, _e: unknown, s: AbortSignal) => {
        signal = s;
        return new Promise<void>((_, reject) =>
          s.addEventListener('abort', () => reject(new Error('aborted'))),
        );
      },
    );
    const run = useInvestigationStore.getState().start('p1', false);
    useInvestigationStore.getState().stop();
    await run;
    expect(signal.aborted).toBe(true);
    // Stopping isn't an error
    expect(useInvestigationStore.getState().error).toBeNull();
    expect(useInvestigationStore.getState().progress.at(-1)).toBe('Stopped.');
  });

  it('a finding’s status changes at once, and goes back if the server refuses', async () => {
    useInvestigationStore.setState({
      projectId: 'p1',
      investigation: { id: 'inv1', findings: [ledger, topic] } as never,
    });
    api.apiSetFindingStatus.mockResolvedValueOnce({ finding: { ...ledger, status: 'accepted' } });
    await useInvestigationStore.getState().setFindingStatus(0, 'accepted');
    expect(api.apiSetFindingStatus).toHaveBeenCalledWith('p1', 'inv1', 0, 'accepted');
    expect(useInvestigationStore.getState().investigation!.findings.map((f) => f.status)).toEqual([
      'accepted',
      'new',
    ]);

    api.apiSetFindingStatus.mockRejectedValueOnce(new Error('Access denied'));
    await expect(useInvestigationStore.getState().setFindingStatus(1, 'dismissed')).rejects.toThrow(
      'Access denied',
    );
    expect(useInvestigationStore.getState().investigation!.findings[1].status).toBe('new');
  });
});
