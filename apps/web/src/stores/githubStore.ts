import { create } from 'zustand';
import {
  apiGetGitHubAuthUrl,
  apiGitHubCallback,
  apiGetGitHubStatus,
  apiListAllGitHubRepos,
  apiGetRepoBranches,
  apiGetRepoTree,
  apiGetFileContent,
  apiDisconnectGitHub,
  type GitHubConnection,
  type GitHubHost,
  type GitHubRepo,
  type GitHubBranch,
  type TreeEntry,
} from '../services/github';

interface GitHubState {
  connections: GitHubConnection[];
  /** The GitHubs this server can connect accounts on (null: not known yet). */
  hosts: GitHubHost[] | null;
  /** The server couldn't be asked which those are. */
  unknown: boolean;
  /** GitHub's own window is open, asking for permission. */
  waiting: boolean;
  repos: GitHubRepo[];
  branches: GitHubBranch[];
  treeEntries: TreeEntry[];
  fileContent: string | null;
  isLoading: boolean;
  error: string | null;

  // Connection management
  initialize: () => Promise<void>;
  connect: (enterpriseUrl?: string) => Promise<void>;
  handleOAuthCallback: (code: string, state: string) => Promise<void>;
  disconnect: (connectionId: string) => Promise<void>;

  // Repo browsing
  fetchRepos: (connectionId: string) => Promise<void>;
  fetchBranches: (connectionId: string, owner: string, repo: string) => Promise<void>;
  fetchTree: (
    connectionId: string,
    owner: string,
    repo: string,
    path?: string,
    ref?: string,
  ) => Promise<void>;
  fetchFileContent: (
    connectionId: string,
    owner: string,
    repo: string,
    path: string,
    ref?: string,
  ) => Promise<void>;

  clearError: () => void;
  clearFileContent: () => void;
}

/** Stops waiting for the window opened last (there's one at a time). */
let stopWaiting: (() => void) | null = null;

export const useGitHubStore = create<GitHubState>((set) => ({
  connections: [],
  hosts: null,
  unknown: false,
  waiting: false,
  repos: [],
  branches: [],
  treeEntries: [],
  fileContent: null,
  isLoading: false,
  error: null,

  initialize: async () => {
    try {
      const { connections, hosts } = await apiGetGitHubStatus();
      set({ connections, hosts: hosts ?? [], unknown: false });
    } catch {
      // (Offline, or not signed in yet)
      set({ unknown: true });
    }
  },

  connect: async (enterpriseUrl?: string) => {
    stopWaiting?.();
    set({ isLoading: true, waiting: false, error: null });

    // Opened at once, still empty: a window opened only after the server has
    // answered isn't the click's any more, and browsers block it
    const width = 600;
    const height = 700;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;
    const popup = window.open(
      '',
      'github-oauth',
      `width=${width},height=${height},left=${left},top=${top}`,
    );
    if (!popup) {
      set({
        isLoading: false,
        error: 'Your browser blocked the GitHub window. Allow pop-ups for this site and try again.',
      });
      return;
    }
    try {
      const { url } = await apiGetGitHubAuthUrl(enterpriseUrl);

      // Listen for the OAuth callback message from the popup
      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        if (event.data?.type !== 'github-oauth-callback') return;
        stopWaiting?.();
        const { code, state } = event.data as { code?: string; state?: string };
        if (code && state) void useGitHubStore.getState().handleOAuthCallback(code, state);
        else set({ error: 'GitHub wasn’t connected: permission wasn’t given.' });
      };
      window.addEventListener('message', onMessage);
      stopWaiting = () => {
        window.removeEventListener('message', onMessage);
        stopWaiting = null;
        set({ waiting: false });
      };
      popup.location.href = url;
      set({ isLoading: false, waiting: true });
    } catch (err) {
      popup.close();
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to start GitHub connection',
      });
    }
  },

  handleOAuthCallback: async (code: string, state: string) => {
    set({ isLoading: true, error: null });
    try {
      const { connection } = await apiGitHubCallback(code, state);
      set((state) => ({
        // (Connecting the same account again renews it)
        connections: [...state.connections.filter((c) => c.id !== connection.id), connection],
        isLoading: false,
      }));
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'GitHub connection failed',
      });
    }
  },

  disconnect: async (connectionId: string) => {
    set({ isLoading: true, error: null });
    try {
      await apiDisconnectGitHub(connectionId);
      set((state) => ({
        connections: state.connections.filter((c) => c.id !== connectionId),
        isLoading: false,
      }));
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to disconnect',
      });
    }
  },

  fetchRepos: async (connectionId: string) => {
    set({ isLoading: true, error: null });
    try {
      const repos = await apiListAllGitHubRepos(connectionId);
      set({ repos, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load repos',
      });
    }
  },

  fetchBranches: async (connectionId: string, owner: string, repo: string) => {
    try {
      const { branches } = await apiGetRepoBranches(connectionId, owner, repo);
      set({ branches });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Failed to load branches',
      });
    }
  },

  fetchTree: async (
    connectionId: string,
    owner: string,
    repo: string,
    path = '',
    ref = 'HEAD',
  ) => {
    set({ isLoading: true, error: null });
    try {
      const { entries } = await apiGetRepoTree(connectionId, owner, repo, path, ref);
      set({ treeEntries: entries, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load tree',
      });
    }
  },

  fetchFileContent: async (
    connectionId: string,
    owner: string,
    repo: string,
    path: string,
    ref = 'HEAD',
  ) => {
    set({ isLoading: true, error: null });
    try {
      const { content } = await apiGetFileContent(connectionId, owner, repo, path, ref);
      set({ fileContent: content, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to load file',
      });
    }
  },

  clearError: () => set({ error: null }),
  clearFileContent: () => set({ fileContent: null }),
}));
