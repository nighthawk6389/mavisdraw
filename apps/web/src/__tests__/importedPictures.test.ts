import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImageElement, MavisElement } from '@mavisdraw/types';
import { withSmallerPictures } from '../utils/imageInsert';

describe('a file’s pictures', () => {
  // (A picture 4,000 wide; made smaller, it takes 100 characters for each of its dots across)
  beforeEach(() => {
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 4000;
        naturalHeight = 2000;
        onload = () => {};
        set src(_: string) {
          queueMicrotask(() => this.onload());
        }
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => {},
    } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      return 'x'.repeat(this.width * 100);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const pictures = (count: number) =>
    Array.from({ length: count }, () => ({
      type: 'image',
      imageUrl: `data:image/png;base64,${'x'.repeat(500_000)}`,
    })) as MavisElement[];
  const sizes = (elements: MavisElement[]) =>
    new Set(elements.map((el) => (el as ImageElement).imageUrl.length));

  it('are as large as they’re kept here when there are few', async () => {
    expect(sizes(await withSmallerPictures(pictures(3), 1_000_000))).toEqual(new Set([160_000]));
  });

  it('are smaller the more there are, so that they can be saved', async () => {
    expect(sizes(await withSmallerPictures(pictures(8), 1_000_000))).toEqual(new Set([100_000]));
    expect(sizes(await withSmallerPictures(pictures(12), 1_000_000))).toEqual(new Set([64_000]));
  });
});
