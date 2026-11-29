import { create } from 'zustand';
import type { ElementChange } from '../versions/diff';

/** How long what just changed stays outlined */
export const FLASH_MS = 4000;

interface ChangeFlashState {
  /** What an apply just added, changed or removed, on which diagram */
  flash: { id: number; diagramId: string; changes: ElementChange[] } | null;
  show: (diagramId: string, changes: ElementChange[]) => void;
  clear: () => void;
}

let next = 0;

export const useChangeFlashStore = create<ChangeFlashState>((set, get) => ({
  flash: null,
  show: (diagramId, changes) => {
    const id = ++next;
    set({ flash: { id, diagramId, changes } });
    setTimeout(() => {
      // A later apply's outlines stay
      if (get().flash?.id === id) set({ flash: null });
    }, FLASH_MS);
  },
  clear: () => set({ flash: null }),
}));
