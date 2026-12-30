/** The most a file's diagram may come to once inflated: far beyond any real one. */
const MAX_INFLATED = 100 * 1024 * 1024;

/** What's left to inflate of one file, so that a small one can't fill the memory. */
export interface InflateBudget {
  left: number;
}
export const inflateBudget = (): InflateBudget => ({ left: MAX_INFLATED });

/** Text that was deflated: throws if it's damaged, or comes to more than the budget. */
export async function inflateText(
  bytes: Uint8Array<ArrayBuffer>,
  format: 'deflate' | 'deflate-raw',
  budget: InflateBudget,
): Promise<string> {
  const inflated = new Response(bytes).body!.pipeThrough(new DecompressionStream(format));
  const reader = inflated.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    budget.left -= value.byteLength;
    if (budget.left < 0) {
      await reader.cancel();
      throw new Error('this file is too big to open');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/** A string with a byte in each character (what `atob` gives), as bytes. */
export const toBytes = (binary: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(binary, (c) => c.charCodeAt(0));
