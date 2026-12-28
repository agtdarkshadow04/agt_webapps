/**
 * What the editor's formatting buttons do to a text, without a browser. Each takes the text and its selection and
 * returns one change, so that one undo takes it back.
 */

/** Replace `from`–`to` with `insert`; then select `selectStart`–`selectEnd` of the new text. */
export interface Change {
  from: number;
  to: number;
  insert: string;
  selectStart: number;
  selectEnd: number;
}

export type InlineStyle = 'bold' | 'italic' | 'code';
export type LineStyle = 'heading2' | 'heading3' | 'bulletedList' | 'numberedList' | 'checkList' | 'quote';

export const applyChange = (text: string, change: Change): string =>
  text.slice(0, change.from) + change.insert + text.slice(change.to);

const MARKERS: Record<InlineStyle, string> = { bold: '**', italic: '*', code: '`' };

/** How many of `character` are right before (-1) or from (1) a place in the text. */
function run(text: string, place: number, step: -1 | 1, character: string): number {
  let count = 0;
  for (let at = step === 1 ? place : place - 1; text[at] === character; at += step) count += 1;
  return count;
}

/** Whether the selection is already in bold, italic or code: one asterisk is italic, two bold, three both. */
function isStyled(text: string, start: number, end: number, style: InlineStyle): boolean {
  const character = MARKERS[style][0];
  const around = Math.min(run(text, start, -1, character), run(text, end, 1, character));
  return style === 'bold' ? around >= 2 : style === 'italic' ? around === 1 || around === 3 : around === 1;
}

/**
 * Puts the selection in bold, italic or code, or takes that away again. Spaces at its ends stay outside, where Markdown
 * needs them. Without a selection it writes `placeholder` and selects it. Code over several lines becomes a code block.
 */
export function styleText(text: string, start: number, end: number, style: InlineStyle, placeholder: string): Change {
  const selected = text.slice(start, end);
  if (style === 'code' && selected.trim().includes('\n')) return codeBlock(text, start, end);
  const from = selected.trim() ? start + (selected.length - selected.trimStart().length) : start;
  const to = selected.trim() ? end - (selected.length - selected.trimEnd().length) : start;
  const inner = text.slice(from, to);
  const marker = MARKERS[style];
  if (inner && isStyled(text, from, to, style)) {
    return { from: from - marker.length, to: to + marker.length, insert: inner, selectStart: from - marker.length, selectEnd: to - marker.length };
  }
  const content = inner || placeholder;
  const selectStart = from + marker.length;
  return { from, to, insert: `${marker}${content}${marker}`, selectStart, selectEnd: selectStart + content.length };
}

/** The selected lines between fences longer than any in them. */
function codeBlock(text: string, start: number, end: number): Change {
  const { from, to } = linesOf(text, start, end);
  const lines = text.slice(from, to);
  const fence = '`'.repeat(Math.max(3, ...[...lines.matchAll(/`+/g)].map(([ticks]) => ticks.length + 1)));
  const selectStart = from + fence.length + 1;
  return { from, to, insert: `${fence}\n${lines}\n${fence}`, selectStart, selectEnd: selectStart + lines.length };
}

/**
 * Makes the selection a link and selects the address to fill in. An address that is selected becomes the link's
 * address, with `placeholder` as its text, selected.
 */
export function linkText(text: string, start: number, end: number, placeholder: string): Change {
  const selected = text.slice(start, end);
  const isAddress = /^https?:\/\/\S+$/i.test(selected.trim());
  const label = isAddress || !selected.trim() ? placeholder : selected;
  // An address with spaces or parentheses has to stand in angle brackets.
  const address = !isAddress ? 'https://' : /[()<>]/.test(selected) ? `<${selected.trim().replace(/[<>]/g, encodeURIComponent)}>` : selected.trim();
  const insert = `[${label}](${address})`;
  const [selectStart, length] = label === placeholder ? [start + 1, label.length] : [start + label.length + 3, address.length];
  return { from: start, to: end, insert, selectStart, selectEnd: selectStart + length };
}

/** The whole lines a selection touches; a line it only reaches the start of is not one of them. */
function linesOf(text: string, start: number, end: number): { from: number; to: number } {
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  return { from, to: next === -1 ? text.length : next };
}

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+|$)/;
const LIST_ITEM = /^(\s*)(?:([-*+])[ \t]+(\[[ xX]\][ \t]+)?|\d{1,9}[.)][ \t]+)/;
const QUOTED = /^ {0,3}> ?/;

/** The style a line has already, of those that exclude each other. */
function styleOf(line: string, style: LineStyle): boolean {
  if (style === 'quote') return QUOTED.test(line);
  if (style === 'heading2' || style === 'heading3') return HEADING.exec(line)?.[1].length === (style === 'heading2' ? 2 : 3);
  const item = LIST_ITEM.exec(line);
  if (!item) return false;
  return style === (item[3] ? 'checkList' : item[2] ? 'bulletedList' : 'numberedList');
}

function restyle(line: string, style: LineStyle, number: number, remove: boolean): string {
  if (style === 'quote') return remove ? line.replace(QUOTED, '') : `> ${line}`;
  if (style === 'heading2' || style === 'heading3') {
    const plain = line.replace(HEADING, '');
    return remove ? plain : `${style === 'heading2' ? '##' : '###'} ${plain}`;
  }
  const indent = LIST_ITEM.exec(line)?.[1] ?? /^\s*/.exec(line)![0];
  const plain = LIST_ITEM.test(line) ? line.replace(LIST_ITEM, '') : line.slice(indent.length);
  if (remove) return `${indent}${plain}`;
  const marker = style === 'bulletedList' ? '-' : style === 'checkList' ? '- [ ]' : `${number}.`;
  return `${indent}${marker} ${plain}`;
}

/**
 * Makes the selected lines headings, list items or a quote, in place of the heading or list they were; lines that all
 * have that style lose it. Empty lines between them stay empty, except in a quote, which they would end.
 */
export function styleLines(text: string, start: number, end: number, style: LineStyle): Change {
  const { from, to } = linesOf(text, start, end);
  const lines = text.slice(from, to).split('\n');
  const styled = (line: string) => lines.length === 1 || style === 'quote' || line.trim() !== '';
  const remove = lines.filter(styled).every((line) => styleOf(line, style)) && lines.some(styled);
  let number = 0;
  const insert = lines.map((line) => {
    if (!styled(line)) return line;
    if (style === 'quote' && !remove && !line && lines.length > 1) return '>';
    number += 1;
    return restyle(line, style, number, remove);
  }).join('\n');
  // Without a selection the caret stays where it was in its line; otherwise the changed lines are selected.
  const caret = Math.max(from, from + insert.length - (to - start));
  return { from, to, insert, selectStart: start === end ? caret : from, selectEnd: start === end ? caret : from + insert.length };
}

/** Puts a block after the lines of the selection, with a blank line on either side. */
export function addBlock(text: string, end: number, block: string): Change {
  const { to } = linesOf(text, end, end);
  const place = text.slice(0, to).trimEnd().length === 0 ? 0 : to;
  const before = text.slice(0, place);
  const after = text.slice(place);
  const lead = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = after === '' || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  const caret = place + lead.length + block.length;
  return { from: place, to: place, insert: `${lead}${block}${trail}`, selectStart: caret, selectEnd: caret };
}

/** A small table after the lines of the selection, with its first heading selected. */
export function addTable(text: string, end: number, column: string, cell: string): Change {
  const change = addBlock(text, end, `| ${column} | ${column} |\n| --- | --- |\n| ${cell} | ${cell} |`);
  const selectStart = change.from + change.insert.indexOf('| ') + 2;
  return { ...change, selectStart, selectEnd: selectStart + column.length };
}

/** What `insertInline()` or `insertBlock()` of the core put in place of the selection, as one change. */
export function replaceSelection(text: string, start: number, end: number, next: { text: string; caret: number }): Change {
  return { from: start, to: end, insert: next.text.slice(start, next.text.length - (text.length - end)), selectStart: next.caret, selectEnd: next.caret };
}
