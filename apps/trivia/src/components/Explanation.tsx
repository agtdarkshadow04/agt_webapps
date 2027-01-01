import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { ExternalLinkIcon, InfoIcon } from '@agt/core/ui/Icons';
import { Markdown } from '@agt/core/ui/Markdown';
import type { Translations } from '../translations';

/** A question's "Did you know?" and its source, for after the answer is checked. Nothing when it has neither. */
export function Explanation({ t, text, sourceUrl }: { t: Translations; text: string; sourceUrl: string }) {
  const source = safeHttpUrl(sourceUrl);
  if (!text.trim() && !source) return null;
  return (
    <div className="explanation">
      <p className="explanation-title"><InfoIcon />{t.didYouKnow}</p>
      {text.trim() && <div lang="en"><Markdown t={t}>{text}</Markdown></div>}
      {source && (
        <p className="explanation-source">
          <a href={source} target="_blank" rel="noopener noreferrer">
            {formatTranslation(t.explanationSource, { site: new URL(source).hostname })}
            <ExternalLinkIcon />
            <span className="sr-only"> ({t.opensInNewTab})</span>
          </a>
        </p>
      )}
    </div>
  );
}
