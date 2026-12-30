import { describe, it, expect } from 'vitest';
import { serializeScene } from '../serialize';
import { deserializeScene } from '../deserialize';
import type { MavisDrawScene } from '@mavisdraw/types';
import type { RectangleElement, LinearElement, TextElement, PortalElement } from '@mavisdraw/types';

function makeBase(overrides: Record<string, unknown> = {}) {
  return {
    diagramId: 'root',
    angle: 0,
    opacity: 100,
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'none' as const,
    strokeWidth: 2,
    strokeStyle: 'solid' as const,
    roughness: 1,
    seed: 1,
    renderMode: 'clean' as const,
    layerId: 'default',
    groupIds: [],
    isLocked: false,
    isDeleted: false,
    boundElements: [],
    version: 1,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeDiagram(id: string, title: string, parentDiagramId: string | null = null) {
  return {
    id,
    projectId: 'proj-1',
    parentDiagramId,
    parentPortalId: null,
    title,
    viewBackgroundColor: '#fff',
    gridEnabled: true,
    gridSize: 20,
    renderMode: 'clean' as const,
    layers: [],
    createdBy: 'test',
    createdAt: 1000,
    updatedAt: 1000,
  };
}

describe('serializeScene', () => {
  it('serializes a simple scene with shapes and connections', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'My App')],
      elements: [
        {
          ...makeBase(),
          id: 'rect-1',
          type: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-1', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase(),
          id: 'text-1',
          type: 'text',
          x: 10,
          y: 10,
          width: 80,
          height: 30,
          text: 'API Gateway',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-1',
          lineHeight: 1.25,
        } as TextElement,
        {
          ...makeBase(),
          id: 'rect-2',
          type: 'rectangle',
          x: 200,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-2', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase(),
          id: 'text-2',
          type: 'text',
          x: 210,
          y: 10,
          width: 80,
          height: 30,
          text: 'Auth Service',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-2',
          lineHeight: 1.25,
        } as TextElement,
        {
          ...makeBase(),
          id: 'arrow-1',
          type: 'arrow',
          x: 100,
          y: 25,
          width: 100,
          height: 0,
          points: [
            [0, 0],
            [100, 0],
          ],
          startBinding: { elementId: 'rect-1', gap: 5 },
          endBinding: { elementId: 'rect-2', gap: 5 },
          routingMode: 'straight',
          startArrowhead: 'none',
          endArrowhead: 'arrow',
        } as LinearElement,
      ],
    };

    const result = serializeScene(scene, 'My App');

    expect(result).toContain('# Architecture: My App');
    expect(result).toContain('[rectangle] "API Gateway"');
    expect(result).toContain('[rectangle] "Auth Service"');
    expect(result).toContain('"API Gateway" --> "Auth Service"');
    // A shape's label is said with the shape, not listed again on its own
    expect(result).not.toContain('[text]');
  });

  it('lists free text (a note), not the labels shapes carry', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'My App')],
      elements: [
        {
          ...makeBase(),
          id: 'rect-1',
          type: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'label-1', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase(),
          id: 'label-1',
          type: 'text',
          x: 10,
          y: 10,
          width: 80,
          height: 30,
          text: 'Orders',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-1',
          lineHeight: 1.25,
        } as TextElement,
        {
          ...makeBase(),
          id: 'note-1',
          type: 'text',
          x: 0,
          y: 100,
          width: 200,
          height: 30,
          text: 'Tables: orders, payments',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'left',
          verticalAlign: 'top',
          containerId: null,
          lineHeight: 1.25,
        } as TextElement,
      ],
    };
    const result = serializeScene(scene, 'My App');
    expect(result).toContain('[rectangle] "Orders"');
    expect(result).toContain('[text] "Tables: orders, payments"');
    expect(result.match(/"Orders"/g)).toHaveLength(1);
  });

  it('includes GitHub links on portals', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'System')],
      elements: [
        {
          ...makeBase(),
          id: 'portal-1',
          type: 'portal',
          x: 0,
          y: 0,
          width: 200,
          height: 100,
          targetDiagramId: '',
          label: 'User Service',
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: {
            owner: 'acme',
            repo: 'user-service',
            path: 'src/',
            ref: 'main',
          },
        } as PortalElement,
      ],
    };

    const result = serializeScene(scene);
    expect(result).toContain('[portal] "User Service"');
    expect(result).toContain('github: acme/user-service @ src/');
  });

  it('excludes deleted elements', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'Test')],
      elements: [
        {
          ...makeBase({ isDeleted: true }),
          id: 'rect-1',
          type: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-1', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase({ isDeleted: true }),
          id: 'text-1',
          type: 'text',
          x: 0,
          y: 0,
          width: 80,
          height: 30,
          text: 'Deleted Box',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-1',
          lineHeight: 1.25,
        } as TextElement,
      ],
    };

    const result = serializeScene(scene);
    expect(result).not.toContain('Deleted Box');
  });

  it('serializes nested diagrams via portals', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [
        makeDiagram('root', 'Top Level'),
        makeDiagram('child', 'User Service Detail', 'root'),
      ],
      elements: [
        {
          ...makeBase(),
          id: 'portal-1',
          type: 'portal',
          x: 0,
          y: 0,
          width: 200,
          height: 100,
          targetDiagramId: 'child',
          label: 'User Service',
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: null,
        } as PortalElement,
        {
          ...makeBase({ diagramId: 'child' }),
          id: 'rect-child',
          type: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-child', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase({ diagramId: 'child' }),
          id: 'text-child',
          type: 'text',
          x: 0,
          y: 0,
          width: 80,
          height: 30,
          text: 'UserController',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-child',
          lineHeight: 1.25,
        } as TextElement,
      ],
    };

    const result = serializeScene(scene);
    expect(result).toContain('User Service Detail');
    expect(result).toContain('[rectangle] "UserController"');
  });

  it('serializes an empty scene', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'Empty')],
      elements: [],
    };

    const result = serializeScene(scene, 'Empty');
    expect(result).toContain('# Architecture: Empty');
    expect(result).not.toContain('[rectangle]');
    expect(result).not.toContain('-->');
  });

  it('serializes portal with both nested diagram and GitHub link', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [
        makeDiagram('root', 'System'),
        makeDiagram('child', 'User Service Detail', 'root'),
      ],
      elements: [
        {
          ...makeBase(),
          id: 'portal-1',
          type: 'portal',
          x: 0,
          y: 0,
          width: 200,
          height: 100,
          targetDiagramId: 'child',
          label: 'User Service',
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: {
            owner: 'acme',
            repo: 'user-service',
            path: 'src/',
            ref: 'main',
          },
        } as PortalElement,
        {
          ...makeBase({ diagramId: 'child' }),
          id: 'rect-child',
          type: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-child', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase({ diagramId: 'child' }),
          id: 'text-child',
          type: 'text',
          x: 0,
          y: 0,
          width: 80,
          height: 30,
          text: 'Controller',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-child',
          lineHeight: 1.25,
        } as TextElement,
      ],
    };

    const result = serializeScene(scene);
    expect(result).toContain('[portal] "User Service"');
    expect(result).toContain('github: acme/user-service @ src/');
    expect(result).toContain('User Service Detail');
    expect(result).toContain('[rectangle] "Controller"');
  });

  it('shows non-default ref in GitHub link', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'System')],
      elements: [
        {
          ...makeBase(),
          id: 'portal-1',
          type: 'portal',
          x: 0,
          y: 0,
          width: 200,
          height: 100,
          targetDiagramId: '',
          label: 'Dev Service',
          thumbnailDataUrl: null,
          portalStyle: 'card',
          githubLink: {
            owner: 'acme',
            repo: 'dev-service',
            path: '',
            ref: 'develop',
          },
        } as PortalElement,
      ],
    };

    const result = serializeScene(scene);
    expect(result).toContain('develop');
  });

  it('serializes arrow labels in bracket syntax', () => {
    const scene: MavisDrawScene = {
      rootDiagramId: 'root',
      diagrams: [makeDiagram('root', 'App')],
      elements: [
        {
          ...makeBase(),
          id: 'rect-1',
          type: 'rectangle',
          x: 0,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-1', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase(),
          id: 'text-1',
          type: 'text',
          x: 10,
          y: 10,
          width: 80,
          height: 30,
          text: 'Service A',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-1',
          lineHeight: 1.25,
        } as TextElement,
        {
          ...makeBase(),
          id: 'rect-2',
          type: 'rectangle',
          x: 200,
          y: 0,
          width: 100,
          height: 50,
          roundness: 8,
          boundElements: [{ id: 'text-2', type: 'text' }],
        } as RectangleElement,
        {
          ...makeBase(),
          id: 'text-2',
          type: 'text',
          x: 210,
          y: 10,
          width: 80,
          height: 30,
          text: 'Service B',
          fontSize: 16,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'rect-2',
          lineHeight: 1.25,
        } as TextElement,
        {
          ...makeBase(),
          id: 'arrow-1',
          type: 'arrow',
          x: 100,
          y: 25,
          width: 100,
          height: 0,
          points: [
            [0, 0],
            [100, 0],
          ],
          startBinding: { elementId: 'rect-1', gap: 5 },
          endBinding: { elementId: 'rect-2', gap: 5 },
          routingMode: 'straight',
          startArrowhead: 'none',
          endArrowhead: 'arrow',
          boundElements: [{ id: 'arrow-label', type: 'text' }],
        } as LinearElement,
        {
          ...makeBase(),
          id: 'arrow-label',
          type: 'text',
          x: 140,
          y: 15,
          width: 40,
          height: 20,
          text: 'gRPC',
          fontSize: 14,
          fontFamily: 'sans-serif',
          textAlign: 'center',
          verticalAlign: 'middle',
          containerId: 'arrow-1',
          lineHeight: 1.25,
        } as TextElement,
      ],
    };

    const result = serializeScene(scene, 'App');
    expect(result).toContain('[gRPC]');
    expect(result).toContain('"Service A"');
    expect(result).toContain('"Service B"');
  });
});

describe('deserializeScene', () => {
  it('round-trips a simple scene', () => {
    const markdown = `# Architecture: Test App

### Elements

- [rectangle] "API Gateway" → connected to "Database"
- [rectangle] "Database"

### Connections

- "API Gateway" --> "Database"
`;

    const scene = deserializeScene(markdown);
    expect(scene.diagrams).toHaveLength(1);
    expect(scene.elements.length).toBeGreaterThanOrEqual(2);

    // Verify re-serialization preserves key info
    const reserialized = serializeScene(scene, 'Test App');
    expect(reserialized).toContain('API Gateway');
    expect(reserialized).toContain('Database');
  });

  it('parses portal elements with GitHub links', () => {
    const markdown = `# Architecture: My System

### Elements

- [portal] "User Service" → drills into "User Detail"
  - github: acme/user-service @ src/ (develop)
`;

    const scene = deserializeScene(markdown);
    const portal = scene.elements.find((e) => e.type === 'portal') as PortalElement | undefined;
    expect(portal).toBeDefined();
    expect(portal!.label).toBe('User Service');
    expect(portal!.githubLink).toEqual({
      owner: 'acme',
      repo: 'user-service',
      path: 'src/',
      ref: 'develop',
    });
  });

  it('parses connections with labels', () => {
    const markdown = `# Architecture: Test

### Elements

- [rectangle] "A"
- [rectangle] "B"

### Connections

- "A" -->[REST] "B"
`;

    const scene = deserializeScene(markdown);
    const arrows = scene.elements.filter((e) => e.type === 'arrow');
    expect(arrows.length).toBeGreaterThanOrEqual(1);

    // Check that the arrow has a bound text label
    const arrowTexts = scene.elements.filter(
      (e) => e.type === 'text' && (e as TextElement).containerId != null,
    );
    const restLabel = arrowTexts.find((e) => (e as TextElement).text === 'REST');
    expect(restLabel).toBeDefined();
  });
});

describe('patterns', () => {
  it('say what a box stands for, both ways, and only patterns there are', () => {
    const text = [
      '# Architecture: Shop',
      '',
      '## Elements',
      '',
      '- [rectangle] "order-placed" (pattern: topic) → connected to "orders-dlq"',
      '- [rectangle] "orders-dlq" (pattern: dead-letter)',
      '- [rectangle] "Stripe" (pattern: external-system) (icon: credit-card)',
      '- [rectangle] "Odd" (pattern: not-a-pattern)',
      '- [cylinder] "Ledger" (pattern: cache)',
    ].join('\n');
    const scene = deserializeScene(text);
    const byLabel = (label: string) => {
      const t = scene.elements.find(
        (e) => e.type === 'text' && (e as { text: string }).text === label,
      );
      return scene.elements.find((e) => e.id === (t as { containerId: string }).containerId)!;
    };
    expect(byLabel('order-placed')).toMatchObject({ type: 'rectangle', stencil: 'topic' });
    expect(byLabel('Stripe')).toMatchObject({ stencil: 'external-system', icon: 'credit-card' });
    expect(byLabel('Odd')).not.toHaveProperty('stencil');
    expect(byLabel('Ledger')).not.toHaveProperty('stencil');

    const again = serializeScene(scene);
    expect(again).toContain('- [rectangle] "order-placed" (pattern: topic)');
    expect(again).toContain(
      '- [rectangle] "Stripe" (pattern: external-system) (icon: credit-card)',
    );
    expect(again).toContain('- [rectangle] "Odd"\n');
  });
});

describe('datastores, queues and icons', () => {
  it('keeps them through the text format, both ways', () => {
    const text = [
      '# Architecture: Shop',
      '',
      '## Elements',
      '',
      '- [rectangle] "API" (icon: server) → connected to "Orders DB", "Jobs"',
      '- [cylinder] "Orders DB" (icon: database)',
      '- [queue] "Jobs"',
      '- [hexagon] "Something odd"',
    ].join('\n');
    const scene = deserializeScene(text);
    const byLabel = (label: string) => {
      const t = scene.elements.find(
        (e) => e.type === 'text' && (e as { text: string }).text === label,
      );
      return scene.elements.find((e) => e.id === (t as { containerId: string }).containerId)!;
    };
    expect(byLabel('API')).toMatchObject({ type: 'rectangle', icon: 'server' });
    expect(byLabel('Orders DB')).toMatchObject({ type: 'cylinder', icon: 'database' });
    expect(byLabel('Jobs').type).toBe('queue');
    expect(byLabel('Something odd').type).toBe('rectangle');

    const again = serializeScene(scene);
    expect(again).toContain('- [cylinder] "Orders DB" (icon: database)');
    expect(again).toContain('- [queue] "Jobs"');
    expect(again).toContain('- [rectangle] "API" (icon: server)');
  });
});

describe('labels with a list under their name', () => {
  it('are called by the name, say the list below it, and read back the same', () => {
    const label = (id: string, containerId: string, text: string) =>
      ({ ...makeBase(), id, type: 'text', containerId, text }) as unknown as TextElement;
    const box = (id: string, labelId: string) =>
      ({
        ...makeBase({ boundElements: [{ id: labelId, type: 'text' }] }),
        id,
        type: 'rectangle',
      }) as unknown as RectangleElement;
    const scene = {
      diagrams: [makeDiagram('root', 'Shop')],
      rootDiagramId: 'root',
      elements: [
        box('a', 'ta'),
        label('ta', 'a', 'Orders "v2"\n• pays\n   • "card"\n• ships'),
        box('b', 'tb'),
        label('tb', 'b', 'DB'),
        {
          ...makeBase(),
          id: 'c',
          type: 'arrow',
          points: [],
          startBinding: { elementId: 'a', gap: 0 },
          endBinding: { elementId: 'b', gap: 0 },
        } as unknown as LinearElement,
      ],
    } as unknown as MavisDrawScene;

    const markdown = serializeScene(scene);
    expect(markdown).toContain(`- "Orders 'v2'" --> "DB"`);
    expect(markdown).toContain(
      `- [rectangle] "Orders 'v2'" → connected to "DB"\n  - text: • pays\n  - text:    • "card"\n  - text: • ships\n`,
    );
    const read = deserializeScene(markdown);
    expect(read.elements.filter((el) => el.type === 'rectangle')).toHaveLength(2);
    expect(read.elements.filter((el) => el.type === 'arrow')).toHaveLength(1);
    expect((read.elements.find((el) => el.type === 'text') as TextElement).text).toBe(
      `Orders 'v2'\n• pays\n   • "card"\n• ships`,
    );
  });

  it('that are only a list read back as one', () => {
    const markdown = '### Elements\n\n- [rectangle] "pay"\n  - text: • pay\n  - text: • ship';
    const read = deserializeScene(markdown);
    expect((read.elements.find((el) => el.type === 'text') as TextElement).text).toBe(
      '• pay\n• ship',
    );
  });
});

describe('text on its own', () => {
  it('reads back as text, joined to what it was', () => {
    const markdown = [
      '### Elements',
      '',
      '- [rectangle] "API"',
      '- [text] "Everyone **comes in** here"',
      '',
      '### Connections',
      '',
      '- "Everyone comes in here" --> "API"',
    ].join('\n');
    const read = deserializeScene(markdown);
    const text = read.elements.find(
      (el): el is TextElement => el.type === 'text' && !el.containerId,
    )!;
    expect(text.text).toBe('Everyone comes in here');
    expect(text.runs).toContainEqual({ text: 'comes in', bold: true });
    expect(read.elements.filter((el) => el.type === 'rectangle')).toHaveLength(1);
    const arrow = read.elements.find((el) => el.type === 'arrow') as LinearElement;
    expect(arrow.startBinding?.elementId).toBe(text.id);
    expect(serializeScene(read)).toContain('- [text] "Everyone **comes in** here"');
  });
});
