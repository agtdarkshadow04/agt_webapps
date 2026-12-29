import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { headingsOf } from '../lib/markdown';
import type { CoreTranslations } from '../lib/translations';
import { ActionBar, ActionBarSeparator } from './ActionBar';
import { ContentsPane, addressedId, useCurrentHeading } from './ContentsPane';
import { ContentsIcon } from './Icons';
import { Markdown } from './Markdown';
import { PlainText } from './PlainText';
import { QuietButton } from './QuietButton';
import { TitleBar } from './TitleBar';
import type { TitleBarProps } from './TitleBar';

/** Where the contents pane is above the text instead of beside it, as in article.css. */
const NARROW = '(max-width: 760px)';

interface ReaderProps extends TitleBarProps {
  t: CoreTranslations;
  /** The article's Markdown. */
  text: string;
  /** The text is no Markdown: only its paragraphs count. */
  plain?: boolean;
  /** The app's own buttons in the action bar, after Contents. */
  actions?: ReactNode;
  /** Whether the action bar stays below the header. The app keeps the choice in its settings. */
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** Above the text, such as a cover image. */
  cover?: ReactNode;
  /** After the text, such as share links. */
  children?: ReactNode;
}

/**
 * The page of one article: the title bar, the action bar, and the contents pane beside the text. The pane starts open,
 * except on a phone, where it is above the text and closes once a heading is chosen. Closed, it takes no space.
 */
export function Reader({ t, text, plain = false, actions, pinned, onPin, cover, children, ...title }: ReaderProps) {
  const headings = useMemo(() => (plain ? [] : headingsOf(text)), [plain, text]);
  const current = useCurrentHeading(headings);
  const [open, setOpen] = useState(() => !window.matchMedia(NARROW).matches);
  const shown = open && headings.length > 0;

  // An address that names a heading opens there. The article loads after the page, too late for the browser to do it.
  useEffect(() => {
    const id = addressedId();
    if (!headings.some((heading) => heading.id === id)) return undefined;
    const frame = window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => window.cancelAnimationFrame(frame);
  }, [headings]);

  return (
    <article className="reader" aria-labelledby={title.id}>
      <TitleBar {...title} />
      <ActionBar t={t} label={t.articleActions} pinned={pinned} onPin={onPin}>
        {headings.length > 0 && (
          <>
            <QuietButton icon={<ContentsIcon />} label={t.contents} aria-pressed={open} onClick={() => setOpen(!open)} />
            {actions && <ActionBarSeparator />}
          </>
        )}
        {actions}
      </ActionBar>
      <div className={shown ? 'reader-body has-contents' : 'reader-body'}>
        {shown && (
          <ContentsPane t={t} headings={headings} current={current}
            onChoose={() => { if (window.matchMedia(NARROW).matches) setOpen(false); }} />
        )}
        <div className="reader-text">
          {cover}
          {plain ? <PlainText>{text}</PlainText> : <Markdown t={t}>{text}</Markdown>}
          {children}
        </div>
      </div>
    </article>
  );
}
