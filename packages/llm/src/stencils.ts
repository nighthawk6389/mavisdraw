import type { ModelComponentKind, StencilId } from '@mavisdraw/types';

/** What each pattern shape stands for in the model. */
export const STENCIL_KIND: Record<StencilId, ModelComponentKind> = {
  topic: 'queue',
  'event-log': 'queue',
  'dead-letter': 'queue',
  message: 'other',
  'message-bus': 'queue',
  router: 'service',
  splitter: 'service',
  aggregator: 'service',
  translator: 'service',
  filter: 'service',
  gateway: 'service',
  cache: 'datastore',
  'object-store': 'datastore',
  'search-index': 'datastore',
  warehouse: 'datastore',
  'external-system': 'external',
  person: 'person',
  'web-client': 'service',
  'mobile-client': 'service',
  function: 'service',
  'scheduled-job': 'service',
  // General shapes: whatever a plain box would be
  pill: 'service',
  parallelogram: 'service',
  trapezoid: 'service',
  hexagon: 'service',
  pentagon: 'service',
  octagon: 'service',
  star: 'service',
  cross: 'service',
  cloud: 'service',
  'speech-bubble': 'service',
  subprocess: 'service',
  document: 'service',
  documents: 'service',
  'manual-input': 'service',
  step: 'service',
  'arrow-right': 'service',
  'arrow-left': 'service',
  'arrow-up': 'service',
  'arrow-down': 'service',
  'arrow-both': 'service',
  cube: 'service',
  folder: 'service',
  lifeline: 'service',
  // …but these go round others, or beside them
  'titled-box': 'other',
  brace: 'other',
  // Never a component (canShowComponent): words beside the diagram
  'sticky-note': 'other',
};

/** A pattern MavisDraw has (names from anywhere else are ignored). */
export const isStencilId = (id: unknown): id is StencilId =>
  typeof id === 'string' && Object.hasOwn(STENCIL_KIND, id);
