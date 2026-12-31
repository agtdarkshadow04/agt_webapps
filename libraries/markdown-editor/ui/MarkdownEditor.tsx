import { useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { headingsOf } from '@agt/core/lib/markdown';
import type { Heading } from '@agt/core/lib/markdown';
import { insertInline } from '@agt/core/lib/markdownButtons';
import { formatTranslation } from '@agt/core/lib/translations';
import type { CoreTranslations } from '@agt/core/lib/translations';
import { imageMarkdown, insertBlock } from '@agt/core/lib/uploads';
import { ActionBar, ActionBarSeparator, ActionBarSpace } from '@agt/core/ui/ActionBar';
import { ContentsPane } from '@agt/core/ui/ContentsPane';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import {
  BoldIcon, BulletedListIcon, ButtonShapeIcon, CheckListIcon, CodeIcon, ContentsIcon, EyeIcon, GuideIcon, Heading2Icon, Heading3Icon, ImagePlusIcon, ItalicIcon,
  LinkIcon, NumberedListIcon, PenIcon, PinIcon, QuoteIcon, RedoEditIcon, SaveIcon, TableIcon, UndoEditIcon, XIcon,
} from '@agt/core/ui/Icons';
import { ImageDialog } from '@agt/core/ui/ImageDialog';
import { Markdown } from '@agt/core/ui/Markdown';
import { MenuButton } from '@agt/core/ui/MenuButton';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { useMediaQuery } from '@agt/core/ui/useMediaQuery';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { addTable, linkText, replaceSelection, styleLines, styleText } from '../lib/format';
import type { Change, InlineStyle, LineStyle } from '../lib/format';
import type { MarkdownEditorTranslations } from '../lib/translations';
import { ButtonDialog } from './ButtonDialog';

const GUIDE_URL = 'https://www.markdownguide.org/basic-syntax/';
/** One pane at a time, and fewer buttons, as in editor.css. */
const PHONE = '(max-width: 760px)';
/** Room for the text and one more pane, as in editor.css. */
const TABLET = '(max-width: 1100px)';
/** Between the top of a pane and a heading chosen in the contents pane, in pixels. */
const HEADING_GAP = 14;

type Pane = 'contents' | 'preview';

interface MarkdownEditorProps {
  t: CoreTranslations & MarkdownEditorTranslations;
  locale: string;
  text: string;
  onChange: (text: string) => void;
  /**
   * Keeps the writer's work, and only that: any other step is a button of the page's Title Bar. Left out where there is
   * nothing to keep it in, such as a form that is only sent.
   */
  onSave?: () => void;
  onClose: () => void;
  /** There are changes that are not saved: Close asks first. */
  dirty: boolean;
  /** The text can be read but not changed. */
  readOnly?: boolean;
  /** The text's error, translated. */
  error?: string;
  /** The most characters the app takes. */
  maxLength: number;
  /** `uploads.maxImageBytes`, or null for a writer who may not upload images. */
  maxImageBytes: number | null;
  /** Whether the action bar stays below the header. The app keeps the choice in its settings. */
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** The text as the preview has it, for a writer who gets its images from another address. */
  previewText?: (text: string) => string;
}

/** How far down a text area's content the line at `place` starts, measured on a copy with the same width and font. */
function lineTop(area: HTMLTextAreaElement, place: number): number {
  const copy = document.createElement('div');
  const style = getComputedStyle(area);
  for (const name of ['font', 'letterSpacing', 'lineHeight', 'padding', 'tabSize'] as const) copy.style[name] = style[name];
  Object.assign(copy.style, {
    position: 'absolute', visibility: 'hidden', boxSizing: 'border-box', width: `${area.clientWidth}px`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  });
  const mark = document.createElement('span');
  mark.textContent = '\u200b';
  copy.append(area.value.slice(0, place), mark);
  area.parentElement!.append(copy);
  const top = mark.offsetTop;
  copy.remove();
  return top;
}

/** Makes a change to the text as if it were typed, so that the browser's own undo takes it back. */
function type(area: HTMLTextAreaElement, { from, to, insert, selectStart, selectEnd }: Change): void {
  area.focus();
  area.setSelectionRange(from, to);
  const typed = insert ? document.execCommand('insertText', false, insert) : from === to || document.execCommand('delete');
  if (!typed) {
    area.setRangeText(insert, from, to, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  area.setSelectionRange(selectStart, selectEnd);
}

/**
 * The Markdown editor: the action bar, the contents pane, the text and its preview. It looks and works the same in every
 * app and for every member; only the window changes it. It stores exactly the Markdown that is typed.
 */
export function MarkdownEditor({
  t, locale, text, onChange, onSave, onClose, dirty, readOnly = false, error, maxLength, maxImageBytes, pinned, onPin, previewText,
}: MarkdownEditorProps) {
  const id = useId();
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLElement>(null);
  const notices = usePageNotices();
  const phone = useMediaQuery(PHONE);
  const tablet = useMediaQuery(TABLET);
  // A phone has a choice of its own, so that a window that was narrow for a while has its panes again.
  const [openWide, setOpenWide] = useState<Pane[]>(['contents', 'preview']);
  const [openOnPhone, setOpenOnPhone] = useState<Pane[]>([]);
  const [open, setOpen] = phone ? [openOnPhone, setOpenOnPhone] : [openWide, setOpenWide];
  const [dialog, setDialog] = useState<'image' | 'button' | 'close' | null>(null);
  /** The change a dialog leaves behind. It waits until the dialog is gone and has returned focus. */
  const pending = useRef<{ change: Change; done: string } | null>(null);
  const [caret, setCaret] = useState(0);

  // A text area turns every line break into \n. Given the text like that, it keeps the caret and its undo steps.
  const value = useMemo(() => text.replace(/\r\n?/g, '\n'), [text]);
  // The preview and the contents may be a moment behind, so that typing in a long text stays quick.
  const shownText = useDeferredValue(value);
  const headings = useMemo(() => headingsOf(shownText), [shownText]);
  const rendered = useMemo(() => <Markdown t={t}>{previewText ? previewText(shownText) : shownText}</Markdown>, [shownText, previewText, t]);
  const current = headings.filter(({ start }) => start <= caret).at(-1)?.id ?? null;

  // A tablet has room for one pane beside the text: the last one opened.
  const visible = tablet && !phone ? open.slice(-1) : open;
  const preview = visible.includes('preview');
  const contents = visible.includes('contents') && headings.length > 0;
  /** A phone shows the text or its preview, never both. */
  const writing = !phone || !preview;
  const toggle = (pane: Pane) => setOpen(visible.includes(pane) ? visible.filter((other) => other !== pane) : [...(tablet && !phone ? [] : visible), pane]);

  // A window that becomes as narrow as a phone shows the text first.
  useEffect(() => { if (!phone) setOpenOnPhone([]); }, [phone]);

  // On a phone the page scrolls, not the text in it: the text area is as high as its content.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    if (!phone) {
      area.style.height = '';
      return undefined;
    }
    const fit = () => {
      const { scrollY } = window;
      area.style.height = 'auto';
      area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
      if (window.scrollY !== scrollY) window.scrollTo({ top: scrollY, behavior: 'instant' });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [value, phone, writing]);

  useEffect(() => {
    const waiting = pending.current;
    if (dialog !== null || !waiting || !areaRef.current) return;
    pending.current = null;
    type(areaRef.current, waiting.change);
    notices.show('success', waiting.done);
  }, [dialog, notices]);

  /** Changes the text at its selection, which it keeps while a button or a menu has focus. */
  const edit = (change: (text: string, start: number, end: number) => Change) => {
    const area = areaRef.current;
    if (area) type(area, change(area.value, area.selectionStart, area.selectionEnd));
  };
  /** Prepares what a dialog inserts, and closes it. */
  const insertAfterDialog = (insert: typeof insertInline, markdown: string, done: string) => {
    const area = areaRef.current;
    if (area) {
      const { value: before, selectionStart: start, selectionEnd: end } = area;
      pending.current = { change: replaceSelection(before, start, end, insert(before, start, end, markdown)), done };
    }
    setDialog(null);
  };
  const step = (command: 'undo' | 'redo') => {
    areaRef.current?.focus();
    document.execCommand(command);
  };

  const goTo = (heading: Heading, event: MouseEvent) => {
    event.preventDefault();
    const target = [...previewRef.current?.querySelectorAll('[id]') ?? []].find((element) => element.id === heading.id);
    if (phone) setOpen(open.filter((pane) => pane !== 'contents'));
    if (phone && preview) {
      previewRef.current?.focus({ preventScroll: true });
      // Once the contents pane above the preview is gone.
      window.requestAnimationFrame(() => target?.scrollIntoView());
      return;
    }
    const area = areaRef.current;
    if (!area) return;
    area.focus({ preventScroll: true });
    area.setSelectionRange(heading.start, heading.start);
    setCaret(heading.start);
    const top = lineTop(area, heading.start) - HEADING_GAP;
    if (phone) {
      window.requestAnimationFrame(() => {
        const styles = getComputedStyle(area);
        const covered = ['--header-height', '--action-bar-height'].reduce((sum, name) => sum + (Number.parseFloat(styles.getPropertyValue(name)) || 0), 0);
        window.scrollTo({ top: window.scrollY + area.getBoundingClientRect().top + top - covered });
      });
      return;
    }
    area.scrollTop = top;
    const pane = previewRef.current;
    if (pane && target) pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - HEADING_GAP;
  };

  interface Action { key: string; icon: ReactNode; label: string; run: () => void; opensDialog?: boolean }
  const inline = (key: InlineStyle, icon: ReactNode, label: string, placeholder: string): Action =>
    ({ key, icon, label, run: () => edit((before, start, end) => styleText(before, start, end, key, placeholder)) });
  const lines = (key: LineStyle, icon: ReactNode, label: string): Action =>
    ({ key, icon, label, run: () => edit((before, start, end) => styleLines(before, start, end, key)) });

  const undo: Action = { key: 'undo', icon: <UndoEditIcon />, label: t.editorUndo, run: () => step('undo') };
  const redo: Action = { key: 'redo', icon: <RedoEditIcon />, label: t.editorRedo, run: () => step('redo') };
  const heading2 = lines('heading2', <Heading2Icon />, t.editorHeading2);
  const heading3 = lines('heading3', <Heading3Icon />, t.editorHeading3);
  const bold = inline('bold', <BoldIcon />, t.editorBold, t.editorBoldText);
  const italic = inline('italic', <ItalicIcon />, t.editorItalic, t.editorItalicText);
  const link: Action = {
    key: 'link', icon: <LinkIcon />, label: t.editorLink, run: () => edit((before, start, end) => linkText(before, start, end, t.editorLinkText)),
  };
  const bulletedList = lines('bulletedList', <BulletedListIcon />, t.editorBulletedList);
  const image: Action[] = maxImageBytes === null ? [] : [{ key: 'image', icon: <ImagePlusIcon />, label: t.insertImage, run: () => setDialog('image'), opensDialog: true }];
  const others: Action[] = [
    lines('numberedList', <NumberedListIcon />, t.editorNumberedList),
    lines('checkList', <CheckListIcon />, t.editorCheckList),
    lines('quote', <QuoteIcon />, t.editorQuote),
    inline('code', <CodeIcon />, t.editorCode, t.editorCodeText),
    { key: 'table', icon: <TableIcon />, label: t.editorTable, run: () => edit((before, _start, end) => addTable(before, end, t.editorColumn, t.editorCell)) },
    { key: 'button', icon: <ButtonShapeIcon />, label: t.insertButton, run: () => setDialog('button') },
  ];
  const guide: Action = {
    key: 'guide', icon: <GuideIcon />, label: t.editorGuide, run: () => window.open(GUIDE_URL, '_blank', 'noopener,noreferrer'),
  };
  const pin: Action = { key: 'pin', icon: <PinIcon />, label: t.pinToolbar, run: () => onPin(!pinned) };

  // The text area keeps its focus and selection while a button is pressed; one that opens a dialog takes focus, to get it back.
  const button = ({ key, icon, label, run, opensDialog }: Action) => (
    <QuietButton key={key} icon={icon} label={label} disabled={readOnly} onMouseDown={(event) => { if (!opensDialog) event.preventDefault(); }}
      onClick={run} />
  );
  const entries = (actions: Action[]) => actions.map(({ key, icon, label, run }) => ({ key, icon, label, onSelect: run }));
  const canFormat = writing && !readOnly;
  const menu = phone
    ? [canFormat ? [undo, redo] : [], canFormat ? [heading2, heading3, italic, bulletedList, ...others] : [], [guide, pin]]
    : [canFormat ? others : [], [guide]];
  const length = [...value].length;

  return (
    <div className="markdown-editor">
      <ActionBar t={t} label={t.editorActions} pinned={pinned} onPin={phone ? undefined : onPin} end={(
        <>
          <QuietButton icon={<XIcon />} label={t.editorClose} onClick={() => (dirty ? setDialog('close') : onClose())} />
          {!readOnly && onSave && <QuietButton icon={<SaveIcon />} label={t.editorSave} main onClick={onSave} />}
        </>
      )}>
        <QuietButton icon={<ContentsIcon />} label={t.contents} aria-pressed={contents} disabled={headings.length === 0} onClick={() => toggle('contents')} />
        {phone ? writing && [bold, link, ...image].map(button) : (
          <>
            <ActionBarSeparator />
            {[undo, redo].map(button)}
            <ActionBarSeparator />
            {[heading2, heading3, bold, italic].map(button)}
            <ActionBarSeparator />
            {[link, bulletedList, ...image].map(button)}
          </>
        )}
        <ActionBarSpace />
        <MenuButton label={t.editorMore} groups={menu.map(entries)} />
        {phone
          ? <QuietButton icon={preview ? <PenIcon /> : <EyeIcon />} label={preview ? t.editorBackToText : t.editorPreview} onClick={() => toggle('preview')} />
          : <QuietButton icon={<EyeIcon />} label={t.editorPreview} aria-pressed={preview} onClick={() => toggle('preview')} />}
      </ActionBar>
      <div className={['markdown-editor-panes', contents && 'has-contents', preview && 'has-preview'].filter(Boolean).join(' ')}>
        {contents && <ContentsPane t={t} headings={headings} current={current} onChoose={goTo} />}
        {/* Hidden rather than gone while a phone shows the preview: it keeps the selection and what undo can take back. */}
        <div className="markdown-editor-text" hidden={!writing}>
          <textarea ref={areaRef} value={value} readOnly={readOnly} required aria-label={t.editorText}
            aria-describedby={[`${id}-help`, error && `${id}-error`].filter(Boolean).join(' ')} aria-invalid={error ? true : undefined}
            onChange={(event) => { onChange(event.target.value); setCaret(event.target.selectionStart); }}
            onSelect={(event) => setCaret(event.currentTarget.selectionStart)} />
          <small id={`${id}-help`} className="field-help">{formatTranslation(t.editorHelp, { count: length, max: maxLength })}</small>
          {error && <small id={`${id}-error`} className="field-error">{error}</small>}
        </div>
        {preview && (
          // Focusable, so that the arrow keys can scroll it.
          <section ref={previewRef} className="markdown-editor-preview" aria-label={t.editorPreview} tabIndex={0}>{rendered}</section>
        )}
      </div>
      {dialog === 'image' && maxImageBytes !== null && (
        <ImageDialog t={t} locale={locale} title={t.insertImage} confirmLabel={t.insertImage} maxBytes={maxImageBytes} onCancel={() => setDialog(null)}
          onDone={(upload, alt) => insertAfterDialog(insertBlock, imageMarkdown(alt, upload.url), t.imageInserted)} />
      )}
      {dialog === 'button' && (
        <ButtonDialog t={t} onCancel={() => setDialog(null)} onDone={(markdown) => insertAfterDialog(insertInline, markdown, t.buttonInserted)} />
      )}
      {dialog === 'close' && (
        <ConfirmDialog title={t.editorUnsavedHeading} text={t.editorUnsavedText} confirmLabel={t.editorDiscard} cancelLabel={t.editorKeepWriting}
          onCancel={() => setDialog(null)} onConfirm={() => { setDialog(null); onClose(); }} />
      )}
    </div>
  );
}
