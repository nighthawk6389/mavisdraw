import { describe, it, expect } from 'vitest';
import { githubUrl } from '../githubUrl';

describe('where a repository is on GitHub', () => {
  it('is its page, or a folder of it at its branch', () => {
    expect(githubUrl({ owner: 'acme', repo: 'shop' })).toBe('https://github.com/acme/shop');
    expect(githubUrl({ owner: 'acme', repo: 'shop', path: '', ref: 'HEAD' })).toBe(
      'https://github.com/acme/shop',
    );
    expect(githubUrl({ owner: 'acme', repo: 'shop', path: 'apps/api', ref: 'HEAD' })).toBe(
      'https://github.com/acme/shop/tree/HEAD/apps/api',
    );
    expect(githubUrl({ owner: 'acme', repo: 'shop', path: '.', ref: 'release/1.0 #2' })).toBe(
      'https://github.com/acme/shop/tree/release/1.0%20%232',
    );
  });

  it('is on its Enterprise host', () => {
    const at = { owner: 'acme', repo: 'shop', enterpriseUrl: 'https://ghe.acme.io/api/v3' };
    expect(githubUrl(at)).toBe('https://ghe.acme.io/acme/shop');
  });

  it('is nothing for what GitHub has no name for', () => {
    expect(githubUrl({ owner: '..', repo: 'shop' })).toBeNull();
    expect(githubUrl({ owner: 'acme', repo: 'shop/../x' })).toBeNull();
    const at = { owner: 'acme', repo: 'shop' };
    expect(githubUrl({ ...at, enterpriseUrl: 'javascript:alert(1)' })).toBeNull();
    expect(githubUrl({ ...at, enterpriseUrl: 'not a host' })).toBeNull();
  });
});
