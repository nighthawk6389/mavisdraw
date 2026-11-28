import type Anthropic from '@anthropic-ai/sdk';
import type { TurnModel } from './investigation.js';

/**
 * A deterministic stand-in for the investigator's model, used only when
 * AGENT_MOCK=1 outside production: the whole pipeline (GitHub reads, tool
 * scoping, evidence checks, streaming, storage, the review list) runs end to
 * end in tests without an API key.
 *
 * It follows the first in-house library lead the way the real investigator
 * would: find the repository behind it, read its README, find where the
 * mapped repository uses it, read that file, and record a finding with
 * evidence from both, then sum up.
 */
export function createMockInvestigator(): TurnModel {
  return async (params) => {
    const messages = params.messages;
    const briefing = textOf(messages[0]);
    const repository = /<repository>(\S+)/.exec(briefing)?.[1] ?? '';
    const lead = /^\d+\. library (\S+), used by (\S+)/m.exec(briefing);
    const calls = messages
      .filter((m) => m.role === 'assistant')
      .flatMap((m) => (Array.isArray(m.content) ? m.content : []))
      .filter((b): b is Anthropic.Beta.BetaToolUseBlockParam => b.type === 'tool_use');
    const results = messages
      .filter((m) => m.role === 'user' && Array.isArray(m.content))
      .flatMap((m) => m.content as Anthropic.Beta.BetaContentBlockParam[])
      .filter((b): b is Anthropic.Beta.BetaToolResultBlockParam => b.type === 'tool_result');
    const resultOf = (name: string) => {
      const call = [...calls].reverse().find((c) => c.name === name);
      const r = call && results.find((x) => x.tool_use_id === call.id);
      return typeof r?.content === 'string' ? r.content : '';
    };
    const step = calls.length;

    if (!lead) return finish('Nothing here needed investigating.');
    const [, pkg, component] = lead;
    const candidate = /^([\w.-]+\/[\w.-]+)/m.exec(resultOf('find_repository'))?.[1];

    if (step === 0) return use('find_repository', { name: pkg, kind: 'package' });
    if (step === 1) {
      if (!candidate) return finish(`Couldn’t find the repository behind ${pkg}.`);
      return use('read_file', { repository: candidate, path: 'README.md' });
    }
    if (step === 2) return use('search_code', { query: `"${pkg}"`, repository });
    const hit = /^([\w.-]+)\/([\w.-]+)\/(\S+)$/m.exec(resultOf('search_code'));
    if (step === 3) {
      if (!hit) return finish(`Couldn’t find where ${pkg} is used.`);
      return use('read_file', { repository: `${hit[1]}/${hit[2]}`, path: hit[3] });
    }
    if (step === 4 && hit && candidate) {
      const readme = results.find(
        (r) => typeof r.content === 'string' && r.content.includes('/README.md ('),
      );
      const title =
        /^\s*\d+\| #\s+(.+)$/m.exec(String(readme?.content ?? ''))?.[1]?.trim() ?? candidate;
      const code = resultOf('read_file');
      const line = /^\s*(\d+)\| (.*)$/gm;
      let at: { line: number; text: string } | null = null;
      for (const m of code.matchAll(line)) {
        if (m[2].includes(pkg)) {
          at = { line: Number(m[1]), text: m[2].trim() };
          break;
        }
      }
      return use('record_finding', {
        from: component,
        relation: 'calls',
        target: { name: title, kind: 'service', repository: candidate },
        summary: `${component} calls ${title} through ${pkg}.`,
        evidence: [
          {
            repository: `${hit[1]}/${hit[2]}`,
            path: hit[3],
            ...(at ? { line: at.line, quote: at.text } : {}),
          },
          { repository: candidate, path: 'README.md', line: 1 },
        ],
        confidence: 'high',
        rule: { name: title, kind: 'external', packages: [pkg] },
      });
    }
    return finish(
      candidate
        ? `${component} calls ${candidate} through ${pkg}. Nothing else stood out.`
        : 'Done.',
    );
  };
}

function textOf(m: Anthropic.Beta.BetaMessageParam | undefined): string {
  const content = m?.content;
  if (!content) return '';
  if (typeof content === 'string') return content;
  return content.map((b) => (b.type === 'text' ? b.text : '')).join('');
}

let nextId = 1;
const usage = {
  input_tokens: 100,
  output_tokens: 20,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
} as Anthropic.Beta.BetaUsage;

function message(
  content: Anthropic.Beta.BetaContentBlock[],
  stop: 'tool_use' | 'end_turn',
): Anthropic.Beta.BetaMessage {
  return {
    id: `mock_${nextId}`,
    type: 'message',
    role: 'assistant',
    model: 'mock-investigator',
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage,
  } as unknown as Anthropic.Beta.BetaMessage;
}

function use(name: string, input: Record<string, unknown>): Anthropic.Beta.BetaMessage {
  return message(
    [
      {
        type: 'tool_use',
        id: `toolu_mock_${nextId++}`,
        name,
        input,
      } as Anthropic.Beta.BetaToolUseBlock,
    ],
    'tool_use',
  );
}

function finish(text: string): Anthropic.Beta.BetaMessage {
  return message(
    [{ type: 'text', text, citations: null } as Anthropic.Beta.BetaTextBlock],
    'end_turn',
  );
}
