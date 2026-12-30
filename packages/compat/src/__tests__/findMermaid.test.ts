import { describe, expect, it } from 'vitest';
import { mermaidDiagrams, otherMermaidKind } from '../mermaid/find';

describe('Mermaid diagrams in a text', () => {
  it('takes one by itself as it is', () => {
    const text = '---\ntitle: One\n---\n%% note\ngraph TB\n  A --> B';
    expect(mermaidDiagrams(text)).toEqual([{ text }]);
  });

  it('finds those of a document, by the headings they are under', () => {
    const readme = [
      '# The *shop*',
      '```bash',
      '# not a heading',
      'npm start',
      '```',
      '```mermaid',
      'graph LR',
      '  A --> B',
      '```',
      '## Orders',
      'How it goes:',
      '',
      '   ~~~mermaid',
      '   sequenceDiagram',
      '     A->>B: hi',
      '   ~~~',
      '````mermaid',
      'graph TB',
      '  C --> D',
      '````',
    ].join('\n');
    expect(mermaidDiagrams(readme)).toEqual([
      { text: 'graph LR\n  A --> B', heading: 'The shop' },
      { text: 'sequenceDiagram\n  A->>B: hi', heading: 'Orders' },
      { text: 'graph TB\n  C --> D', heading: 'Orders (2)' },
    ]);
  });

  it('reads one whose fence is left open to the end', () => {
    expect(mermaidDiagrams('# Flow\n```mermaid\ngraph TB\n  A --> B')).toEqual([
      { text: 'graph TB\n  A --> B', heading: 'Flow' },
    ]);
  });

  it('finds one in a fence alone, in a quote, or in Azure’s', () => {
    expect(mermaidDiagrams('```mermaid\ngraph LR\nA-->B\n```')).toEqual([
      { text: 'graph LR\nA-->B' },
    ]);
    expect(mermaidDiagrams('> ```mermaid\n> graph LR\n> A-->B\n> ```')).toEqual([
      { text: 'graph LR\nA-->B' },
    ]);
    expect(mermaidDiagrams('::: mermaid\ngraph LR\nA-->B\n:::')).toEqual([
      { text: 'graph LR\nA-->B' },
    ]);
  });

  it('tells several in one file apart, each with its settings and comments', () => {
    const text = [
      '%% All of it',
      'graph TB',
      '  A --> B',
      '',
      '---',
      'title: Then',
      '---',
      '%% In order',
      'sequenceDiagram',
      '  A->>B: graph TB',
    ];
    expect(mermaidDiagrams(text.join('\n')).map((found) => found.text)).toEqual([
      text.slice(0, 4).join('\n'),
      text.slice(4).join('\n'),
    ]);
  });

  it('names the kinds there is no reader for', () => {
    expect(otherMermaidKind('%% plan\ngantt\n  title Plan')).toBe('Gantt charts');
    expect(otherMermaidKind('---\ntitle: x\n---\nC4Context')).toBe('C4 diagrams');
    expect(otherMermaidKind('graph TB')).toBeNull();
    expect(otherMermaidKind('constructor')).toBeNull();
  });
});
