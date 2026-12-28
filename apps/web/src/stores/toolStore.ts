import { create } from 'zustand';
import type { ShapeChoice } from '../editor/shapeChoice';

export type Tool =
  | 'select'
  | 'rectangle'
  | 'ellipse'
  | 'diamond'
  | 'cylinder'
  | 'queue'
  /** Whichever shape was last picked from the shapes menu (`shape`) */
  | 'shape'
  | 'note'
  | 'frame'
  | 'table'
  | 'line'
  | 'arrow'
  | 'freedraw'
  | 'eraser'
  | 'text'
  | 'portal'
  | 'hand'
  | 'comment';

interface ToolState {
  activeTool: Tool;
  isToolLocked: boolean;
  /** What the shape tool draws. */
  shape: ShapeChoice;

  setTool: (tool: Tool) => void;
  /** Pick a shape to draw, and the tool that draws it. */
  setShape: (shape: ShapeChoice) => void;
  toggleToolLock: () => void;
  resetToSelect: () => void;
}

export const useToolStore = create<ToolState>((set, get) => ({
  activeTool: 'select',
  isToolLocked: false,
  shape: { type: 'triangle', stencil: null },

  setTool: (tool: Tool) => {
    set({ activeTool: tool, isToolLocked: false });
  },

  setShape: (shape) => set({ shape, activeTool: 'shape', isToolLocked: false }),

  toggleToolLock: () => {
    set((prev) => ({ isToolLocked: !prev.isToolLocked }));
  },

  resetToSelect: () => {
    const state = get();
    if (!state.isToolLocked) {
      set({ activeTool: 'select' });
    }
  },
}));
