import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import CommandPalette from '../CommandPalette';
import PaletteLoading, { clearPaletteDraft } from '../PaletteLoading';
import { useUIStore } from '../../../stores/uiStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom lays nothing out; the palette keeps its highlighted row in view
Element.prototype.scrollIntoView ??= () => {};

// The loading box and the palette, each in its own root: the box stays on
// the page while the palette renders, as it does while React gets the
// palette ready to show
let loadingHost: HTMLDivElement;
let paletteHost: HTMLDivElement;
let loadingRoot: Root;
let paletteRoot: Root;
beforeEach(() => {
  clearPaletteDraft();
  useUIStore.setState({ showAgentAccess: false, showTemplateDialog: false });
  loadingHost = document.createElement('div');
  paletteHost = document.createElement('div');
  document.body.append(loadingHost, paletteHost);
  loadingRoot = createRoot(loadingHost);
  paletteRoot = createRoot(paletteHost);
});
afterEach(() => {
  act(() => {
    paletteRoot.unmount();
    loadingRoot.unmount();
  });
  loadingHost.remove();
  paletteHost.remove();
});

const loadingBox = () => loadingHost.querySelector('input')!;
const paletteBox = () => paletteHost.querySelector<HTMLInputElement>('input')!;

/** Types into the loading box the way a browser does: its value, then an input event. */
function typeInLoadingBox(text: string) {
  const box = loadingBox();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, text);
  box.dispatchEvent(new Event('input', { bubbles: true }));
}
const enterInLoadingBox = () =>
  loadingBox().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

/** Keys that reach the loading box after the palette rendered, before it's on screen. */
function Late({ keys }: { keys: () => void }) {
  keys();
  return null;
}

describe('the command palette, after it loads', () => {
  it('runs an Enter pressed while it loaded', () => {
    const onClose = vi.fn();
    act(() => loadingRoot.render(<PaletteLoading onClose={() => {}} />));
    typeInLoadingBox('coding agent');
    enterInLoadingBox();
    act(() => paletteRoot.render(<CommandPalette onClose={onClose} />));
    expect(onClose).toHaveBeenCalled();
    expect(useUIStore.getState().showAgentAccess).toBe(true);
  });

  it('runs an Enter that came after it rendered, before it was shown', () => {
    const onClose = vi.fn();
    act(() => loadingRoot.render(<PaletteLoading onClose={() => {}} />));
    typeInLoadingBox('coding agent');
    act(() =>
      paletteRoot.render(
        <>
          <CommandPalette onClose={onClose} />
          <Late keys={enterInLoadingBox} />
        </>,
      ),
    );
    expect(onClose).toHaveBeenCalled();
    expect(useUIStore.getState().showAgentAccess).toBe(true);
  });

  it('takes letters typed in that gap too, and Enter runs what they match', () => {
    const onClose = vi.fn();
    act(() => loadingRoot.render(<PaletteLoading onClose={() => {}} />));
    typeInLoadingBox('insert a template');
    act(() =>
      paletteRoot.render(
        <>
          <CommandPalette onClose={onClose} />
          <Late
            keys={() => {
              typeInLoadingBox('coding agent');
              enterInLoadingBox();
            }}
          />
        </>,
      ),
    );
    expect(useUIStore.getState().showAgentAccess).toBe(true);
    expect(useUIStore.getState().showTemplateDialog).toBe(false);
  });

  it('without an Enter, shows what was typed and waits', () => {
    const onClose = vi.fn();
    act(() => loadingRoot.render(<PaletteLoading onClose={() => {}} />));
    typeInLoadingBox('coding');
    act(() =>
      paletteRoot.render(
        <>
          <CommandPalette onClose={onClose} />
          <Late keys={() => typeInLoadingBox('coding agent')} />
        </>,
      ),
    );
    expect(paletteBox().value).toBe('coding agent');
    expect(onClose).not.toHaveBeenCalled();
    expect(useUIStore.getState().showAgentAccess).toBe(false);
  });
});
