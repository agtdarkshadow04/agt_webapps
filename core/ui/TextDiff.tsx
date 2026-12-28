import { useMemo } from 'react';
import { foldUnchanged, lineDiff } from '../lib/diff';
import type { DiffLine } from '../lib/diff';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';

/** What changed between two texts: removed lines struck through, added ones underlined, and longer unchanged parts folded. */
export function TextDiff({ t, before, after }: { t: CoreTranslations; before: string; after: string }) {
  const parts = useMemo(() => foldUnchanged(lineDiff(before, after)), [before, after]);
  return (
    <div className="diff-lines">
      {parts.map((part, index) => (part.folded ? (
        <details key={index}>
          <summary>{formatTranslation(t.unchangedLines, { count: part.lines.length })}</summary>
          <Lines t={t} lines={part.lines} />
        </details>
      ) : <Lines key={index} t={t} lines={part.lines} />))}
    </div>
  );
}

function Lines({ t, lines }: { t: CoreTranslations; lines: DiffLine[] }) {
  return lines.map(({ kind, text }, index) => (
    <div key={index}>
      {kind === 'removed' ? <del><span className="sr-only">{t.diffRemoved} </span>{text || ' '}</del>
        : kind === 'added' ? <ins><span className="sr-only">{t.diffAdded} </span>{text || ' '}</ins>
          : text || ' '}
    </div>
  ));
}
