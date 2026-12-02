import { create } from 'zustand';
import { isCanvasStyle, type CanvasStyle } from '../editor/canvasStyle';
import { apiUpdatePreferences } from '../services/api';
import { useAuthStore } from './authStore';

/**
 * How this person sees the canvas: paper or board (editor/canvasStyle.ts).
 * Saved to their account so it follows them, and kept in the browser so the
 * canvas opens in it before the account has loaded (and when signed out).
 */

const STORAGE_KEY = 'mavisdraw:canvas-style';

function readStored(): CanvasStyle {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isCanvasStyle(stored) ? stored : 'paper';
  } catch {
    return 'paper';
  }
}

function remember(style: CanvasStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Private mode: this visit only
  }
}

interface CanvasStyleState {
  style: CanvasStyle;
  /** Choose a style: drawn at once, saved to the account when signed in. */
  setStyle: (style: CanvasStyle) => void;
}

export const useCanvasStyleStore = create<CanvasStyleState>((set, get) => ({
  style: typeof window === 'undefined' ? 'paper' : readStored(),
  setStyle: (style) => {
    if (style === get().style) return;
    set({ style });
    remember(style);
    if (useAuthStore.getState().isAuthenticated) {
      apiUpdatePreferences({ canvasStyle: style }).catch((err: unknown) => {
        // Still this browser's choice; the account keeps the last one saved
        console.warn('[canvas style] not saved to the account:', err);
      });
    }
  },
}));

// The account's choice, once it's known (signing in, or on another device)
useAuthStore.subscribe((state, prev) => {
  const chosen = state.user?.preferences?.canvasStyle;
  if (!isCanvasStyle(chosen) || chosen === prev.user?.preferences?.canvasStyle) return;
  if (chosen === useCanvasStyleStore.getState().style) return;
  useCanvasStyleStore.setState({ style: chosen });
  remember(chosen);
});
