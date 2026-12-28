import type { TextRun } from '@mavisdraw/types';
import { readLabel } from '@mavisdraw/llm';
import { linkName, parseLink, textRuns } from '@mavisdraw/math';

function Run({ run }: { run: TextRun }) {
  let words = <>{run.text}</>;
  if (run.code) words = <code className="rounded bg-ui-hover px-1 font-mono">{words}</code>;
  if (run.strike) words = <s>{words}</s>;
  if (run.italic) words = <em>{words}</em>;
  if (run.bold) words = <strong>{words}</strong>;
  const link = parseLink(run.link);
  if (link?.kind !== 'web') return words;
  // Where it goes is said, not only what it calls itself
  return (
    <>
      <span className="underline">{words}</span>
      <span className="text-ui-subtle" title={link.url}>
        {' '}
        ({linkName(link.url)})
      </span>
    </>
  );
}

/** What a proposal writes, as it's going to look: its Markdown formats shown, and where its links go. */
export default function Words({ markdown }: { markdown: string }) {
  return (
    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {textRuns(readLabel(markdown)).map((run, i) => (
        <Run key={i} run={run} />
      ))}
    </span>
  );
}
