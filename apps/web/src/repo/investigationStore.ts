import { create } from 'zustand';
import {
  apiLatestInvestigation,
  apiRunInvestigation,
  apiSetFindingStatus,
  type InvestigationData,
  type InvestigationFinding,
} from '../services/api';

/**
 * The project's latest architecture investigation, and the one running now.
 * Kept outside the dialog so closing it doesn't lose a run in progress: its
 * progress keeps arriving and is there when the dialog opens again.
 */
interface InvestigationState {
  projectId: string | null;
  investigation: InvestigationData | null;
  /** The repository the running one started from (a map of several has a choice). */
  repository: string | null;
  running: boolean;
  /** What it's doing, latest last ("Reading acme/ledger/README.md"). */
  progress: string[];
  /** Why the last run couldn't start, or failed. */
  error: string | null;
  controller: AbortController | null;
  load: (projectId: string) => Promise<void>;
  start: (projectId: string, crossRepo: boolean, repository?: string) => Promise<void>;
  stop: () => void;
  setFindingStatus: (index: number, status: InvestigationFinding['status']) => Promise<void>;
}

const MAX_PROGRESS = 8;

export const useInvestigationStore = create<InvestigationState>((set, get) => ({
  projectId: null,
  investigation: null,
  repository: null,
  running: false,
  progress: [],
  error: null,
  controller: null,

  load: async (projectId) => {
    // A run in progress for this project is fresher than what's stored
    if (get().running && get().projectId === projectId) return;
    set({
      projectId,
      ...(get().projectId !== projectId ? { investigation: null, progress: [], error: null } : {}),
    });
    const { investigation } = await apiLatestInvestigation(projectId);
    if (get().projectId === projectId && !get().running) set({ investigation });
  },

  start: async (projectId, crossRepo, repository) => {
    if (get().running) return;
    const controller = new AbortController();
    set({
      projectId,
      repository: repository ?? null,
      running: true,
      controller,
      progress: [],
      error: null,
      investigation: null,
    });
    const now = new Date().toISOString();
    try {
      await apiRunInvestigation(
        projectId,
        crossRepo,
        (e) => {
          const current = get().investigation;
          switch (e.type) {
            case 'progress':
              set((s) => ({ progress: [...s.progress, e.text].slice(-MAX_PROGRESS) }));
              break;
            case 'started':
              set({
                investigation: {
                  id: e.id,
                  repository: repository ?? '',
                  crossRepo,
                  status: 'running',
                  findings: [],
                  summary: null,
                  error: null,
                  usage: {},
                  createdAt: now,
                  finishedAt: null,
                },
              });
              break;
            case 'finding':
              if (current) {
                const findings = [...current.findings];
                findings[e.index] = e.finding;
                set({ investigation: { ...current, findings } });
              }
              break;
            case 'finished':
              if (current) {
                set({
                  investigation: {
                    ...current,
                    status: e.status,
                    summary: e.summary,
                    error: e.error ?? null,
                    finishedAt: new Date().toISOString(),
                  },
                });
              }
              if (e.error) set({ error: e.error });
              break;
          }
        },
        controller.signal,
        repository,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        set({ error: err instanceof Error ? err.message : 'The investigation failed.' });
      }
    } finally {
      set({ running: false, controller: null });
      // What the server kept (statuses, usage) replaces what streamed in
      if (get().projectId === projectId) {
        apiLatestInvestigation(projectId)
          .then(({ investigation }) => {
            if (get().projectId === projectId && !get().running && investigation)
              set({ investigation });
          })
          .catch(() => undefined);
      }
    }
  },

  stop: () => {
    get().controller?.abort();
    set((s) => ({ progress: [...s.progress, 'Stopped.'].slice(-MAX_PROGRESS) }));
  },

  setFindingStatus: async (index, status) => {
    const { investigation, projectId } = get();
    if (!investigation || !projectId) return;
    const previous = investigation.findings[index]?.status;
    const update = (to: InvestigationFinding['status']) => {
      const current = get().investigation;
      if (!current || current.id !== investigation.id) return;
      const findings = current.findings.map((f, i) => (i === index ? { ...f, status: to } : f));
      set({ investigation: { ...current, findings } });
    };
    update(status);
    try {
      await apiSetFindingStatus(projectId, investigation.id, index, status);
    } catch (err) {
      if (previous) update(previous);
      throw err;
    }
  },
}));
