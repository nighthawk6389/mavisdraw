import { apiFetch, apiRequest } from './api';

/** Whose Miro it is, as Miro calls them and their team. */
export interface MiroConnection {
  person: string | null;
  team: string | null;
}

export interface MiroBoardSummary {
  id: string;
  name: string;
  team: string | null;
  modifiedAt: string | null;
}

/** What a board is read as: each comes a page at a time. */
export type MiroPart = 'items' | 'shapes' | 'connectors' | 'groups' | 'mind-map';

export interface MiroPage {
  data: unknown[];
  cursor: string | null;
  total: number | null;
}

/** Whether their Miro is connected, and whether they can sign in with it here. */
export const apiGetMiro = (): Promise<{ connection: MiroConnection | null; signIn: boolean }> =>
  apiFetch('/api/miro');

export const apiConnectMiro = (token: string): Promise<{ connection: MiroConnection }> =>
  apiFetch('/api/miro/token', { method: 'POST', body: JSON.stringify({ token }) });

export const apiGetMiroAuthUrl = (): Promise<{ url: string }> => apiFetch('/api/miro/authorize');

export const apiMiroCallback = (
  code: string,
  state: string,
): Promise<{ connection: MiroConnection }> =>
  apiFetch('/api/miro/callback', { method: 'POST', body: JSON.stringify({ code, state }) });

export const apiDisconnectMiro = (): Promise<void> => apiFetch('/api/miro', { method: 'DELETE' });

export const apiListMiroBoards = async (
  query: string,
  signal?: AbortSignal,
): Promise<MiroBoardSummary[]> =>
  (
    await apiFetch<{ boards: MiroBoardSummary[] }>(
      `/api/miro/boards?query=${encodeURIComponent(query)}`,
      { signal },
    )
  ).boards;

const boardPath = (id: string) => `/api/miro/boards/${encodeURIComponent(id)}`;

export const apiGetMiroBoard = async (
  id: string,
  signal?: AbortSignal,
): Promise<MiroBoardSummary> =>
  (await apiFetch<{ board: MiroBoardSummary }>(boardPath(id), { signal })).board;

export const apiGetMiroPart = (
  id: string,
  part: MiroPart,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<MiroPage> =>
  apiFetch(`${boardPath(id)}/${part}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, {
    signal,
  });

/** A picture on a board, by the address the board gives for it. */
export const apiGetMiroPicture = async (
  id: string,
  url: string,
  signal?: AbortSignal,
): Promise<Blob> =>
  (await apiRequest(`${boardPath(id)}/picture?url=${encodeURIComponent(url)}`, { signal })).blob();
