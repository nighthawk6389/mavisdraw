import type { ReactNode } from 'react';
import type { Tool } from '../../stores/toolStore';
import { shortcut } from '../../utils/platform';
import {
  ArrowIcon,
  CommentIcon,
  DatastoreIcon,
  DiamondIcon,
  EllipseIcon,
  EraserIcon,
  HandIcon,
  LineIcon,
  NoteIcon,
  FrameIcon,
  TableIcon,
  PencilIcon,
  PortalIcon,
  QueueIcon,
  RectangleIcon,
  SelectIcon,
  TextIcon,
} from './icons';

export interface ToolConfig {
  tool: Tool;
  icon: ReactNode;
  label: string;
  shortcut: string;
}

/** The tools with a button of their own (the other shapes share one). */
export const TOOLS: ToolConfig[] = [
  { tool: 'select', icon: <SelectIcon />, label: 'Select · Alt+drag to lasso', shortcut: 'V' },
  { tool: 'hand', icon: <HandIcon />, label: 'Hand (pan)', shortcut: 'H' },
  { tool: 'rectangle', icon: <RectangleIcon />, label: 'Rectangle', shortcut: 'R' },
  { tool: 'ellipse', icon: <EllipseIcon />, label: 'Ellipse', shortcut: 'E' },
  { tool: 'diamond', icon: <DiamondIcon />, label: 'Diamond', shortcut: 'D' },
  { tool: 'cylinder', icon: <DatastoreIcon />, label: 'Datastore', shortcut: 'B' },
  { tool: 'queue', icon: <QueueIcon />, label: 'Queue', shortcut: 'U' },
  { tool: 'line', icon: <LineIcon />, label: 'Line', shortcut: 'L' },
  { tool: 'arrow', icon: <ArrowIcon />, label: 'Arrow', shortcut: 'A' },
  { tool: 'freedraw', icon: <PencilIcon />, label: 'Freedraw', shortcut: 'P' },
  { tool: 'eraser', icon: <EraserIcon />, label: 'Eraser', shortcut: 'X' },
  { tool: 'text', icon: <TextIcon />, label: 'Text', shortcut: 'T' },
  { tool: 'note', icon: <NoteIcon />, label: 'Sticky note', shortcut: 'N' },
  { tool: 'frame', icon: <FrameIcon />, label: 'Frame', shortcut: 'F' },
  { tool: 'table', icon: <TableIcon />, label: 'Table', shortcut: shortcut('Shift+T') },
  { tool: 'portal', icon: <PortalIcon />, label: 'Portal (a nested diagram)', shortcut: 'O' },
  { tool: 'comment', icon: <CommentIcon />, label: 'Comment', shortcut: 'C' },
];

/** What someone who can only look gets: moving about, and commenting. */
export const VIEWER_TOOLS = TOOLS.filter((t) => ['select', 'hand', 'comment'].includes(t.tool));

/** The plain shapes that can also be picked from the menu of all shapes. */
export const IN_SHAPES_MENU: Tool[] = ['ellipse', 'diamond', 'cylinder', 'queue'];
