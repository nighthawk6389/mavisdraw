import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { namedRepo } from '../repo/namedRepo';

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/api')>()),
  apiFetch: vi.fn(),
}));
const { apiFetch } = await import('../services/api');
const { useGitHubStore } = await import('../stores/githubStore');
const { apiListAllGitHubRepos } = await import('../services/github');
const fetched = vi.mocked(apiFetch);

describe('namedRepo', () => {
  it.each([
    ['acme/shop', 'acme/shop'],
    ['  acme/shop.js ', 'acme/shop.js'],
    ['https://github.com/acme/shop', 'acme/shop'],
    ['https://github.com/acme/shop.git', 'acme/shop'],
    ['https://github.com/acme/shop/tree/main/apps?tab=readme#top', 'acme/shop'],
    ['github.com/acme/shop', 'acme/shop'],
    ['git@github.com:acme/shop.git', 'acme/shop'],
    ['ssh://git@github.acme.com/acme/shop.git', 'acme/shop'],
    ['https://github.acme.com/team/shop/', 'team/shop'],
  ])('%s is a repository', (text, repo) => expect(namedRepo(text)).toBe(repo));

  it.each([
    '',
    'shop',
    'acme/',
    'acme/shop/apps',
    'acme/sh op',
    '../..',
    'https://github.com/acme',
  ])('%s isn’t one', (text) => expect(namedRepo(text)).toBeNull());
});

describe('listing every repository of an account', () => {
  it('reads page after page until one isn’t full', async () => {
    fetched.mockReset();
    fetched.mockImplementation(async (url) => {
      const page = Number(new URL(url as string, 'http://x').searchParams.get('page'));
      return {
        repos: Array.from({ length: page < 3 ? 100 : 7 }, (_, i) => ({ id: page * 1000 + i })),
      };
    });
    expect(await apiListAllGitHubRepos('c1')).toHaveLength(207);
    expect(fetched).toHaveBeenCalledTimes(3);
  });
});

describe('what GitHub is connected', () => {
  it('says when the server couldn’t be asked, and stops once it could', async () => {
    fetched.mockReset();
    fetched.mockRejectedValueOnce(new Error('offline'));
    await useGitHubStore.getState().initialize();
    expect(useGitHubStore.getState()).toMatchObject({ hosts: null, unknown: true });
    fetched.mockResolvedValueOnce({ connections: [], hosts: [] });
    await useGitHubStore.getState().initialize();
    expect(useGitHubStore.getState()).toMatchObject({ hosts: [], unknown: false });
  });
});

describe('connecting a GitHub account', () => {
  const popup = { location: { href: '' }, close: vi.fn() };
  const answer = (data: object, origin = window.location.origin) =>
    window.dispatchEvent(
      new MessageEvent('message', { origin, data: { type: 'github-oauth-callback', ...data } }),
    );
  const connection = (id: string) => ({
    id,
    githubUsername: 'octo',
    enterpriseUrl: null,
    createdAt: '',
  });

  beforeEach(() => {
    fetched.mockReset();
    fetched.mockImplementation(async (url) =>
      (url as string).startsWith('/api/github/authorize')
        ? { url: 'https://github.com/login/oauth/authorize?x' }
        : { connection: connection('c1') },
    );
    popup.location.href = '';
    popup.close.mockReset();
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    useGitHubStore.setState({ connections: [], error: null, waiting: false, isLoading: false });
  });
  afterEach(() => vi.restoreAllMocks());

  it('opens the window with the click itself, then goes on by itself once GitHub agrees', async () => {
    const started = useGitHubStore.getState().connect();
    // Before the server has answered, or browsers would block it
    expect(window.open).toHaveBeenCalledTimes(1);
    await started;
    expect(popup.location.href).toBe('https://github.com/login/oauth/authorize?x');
    expect(useGitHubStore.getState().waiting).toBe(true);

    answer({ code: 'stolen', state: 's' }, 'https://evil.example.com');
    expect(fetched).toHaveBeenCalledTimes(1);

    answer({ code: 'c', state: 's' });
    await vi.waitFor(() => expect(useGitHubStore.getState().connections).toHaveLength(1));
    expect(useGitHubStore.getState().waiting).toBe(false);
  });

  it('asked twice, the account is connected once', async () => {
    await useGitHubStore.getState().connect();
    await useGitHubStore.getState().connect();
    answer({ code: 'c', state: 's' });
    await vi.waitFor(() => expect(useGitHubStore.getState().connections).toHaveLength(1));
    const sent = fetched.mock.calls.filter(([url]) => url === '/api/github/callback');
    expect(sent).toHaveLength(1);
  });

  it('says so when the browser blocks the window, or permission isn’t given', async () => {
    vi.mocked(window.open).mockReturnValueOnce(null);
    await useGitHubStore.getState().connect();
    expect(useGitHubStore.getState().error).toContain('blocked the GitHub window');
    expect(fetched).not.toHaveBeenCalled();

    await useGitHubStore.getState().connect();
    expect(useGitHubStore.getState().error).toBeNull();
    answer({});
    expect(useGitHubStore.getState().error).toContain('permission wasn’t given');
    expect(useGitHubStore.getState().waiting).toBe(false);
  });

  it('closes the empty window when the server can’t start it', async () => {
    fetched.mockRejectedValueOnce(new Error('GitHub OAuth is not configured'));
    await useGitHubStore.getState().connect();
    expect(popup.close).toHaveBeenCalled();
    expect(useGitHubStore.getState()).toMatchObject({
      waiting: false,
      error: 'GitHub OAuth is not configured',
    });
  });
});
