import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { insertInline } from '@agt/core/lib/markdownButtons';
import { insertBlock } from '@agt/core/lib/uploads';
import { addBlock, addTable, applyChange, linkText, replaceSelection, styleLines, styleText } from '../lib/format';
import type { Change } from '../lib/format';

/** ‹ and › mark the selection, ‸ the caret. */
function read(marked: string): [string, number, number] {
  const start = marked.search(/[‹‸]/);
  const text = marked.replace(/[‹›‸]/g, '');
  return [text, start, marked.includes('›') ? marked.indexOf('›') - 1 : start];
}
function show(text: string, change: Change): string {
  const next = applyChange(text, change);
  const { selectStart: start, selectEnd: end } = change;
  return start === end ? `${next.slice(0, start)}‸${next.slice(start)}` : `${next.slice(0, start)}‹${next.slice(start, end)}›${next.slice(end)}`;
}

describe('bold, italic and code', () => {
  const styled = (marked: string, style: 'bold' | 'italic' | 'code') => {
    const [text, start, end] = read(marked);
    return show(text, styleText(text, start, end, style, 'words'));
  };

  it('go round the selection, and go away again', () => {
    assert.equal(styled('A ‹big› map', 'bold'), 'A **‹big›** map');
    assert.equal(styled('A **‹big›** map', 'bold'), 'A ‹big› map');
    assert.equal(styled('A ‹big› map', 'italic'), 'A *‹big›* map');
    assert.equal(styled('A *‹big›* map', 'italic'), 'A ‹big› map');
    assert.equal(styled('A ‹big› map', 'code'), 'A `‹big›` map');
    assert.equal(styled('A `‹big›` map', 'code'), 'A ‹big› map');
  });

  it('are told apart: bold in italic and italic in bold', () => {
    assert.equal(styled('A **‹big›** map', 'italic'), 'A ***‹big›*** map');
    assert.equal(styled('A *‹big›* map', 'bold'), 'A ***‹big›*** map');
    assert.equal(styled('A ***‹big›*** map', 'bold'), 'A *‹big›* map');
    assert.equal(styled('A ***‹big›*** map', 'italic'), 'A **‹big›** map');
  });

  it('leave the spaces at the ends of the selection outside', () => {
    assert.equal(styled('A‹ big ›map', 'bold'), 'A **‹big›** map');
  });

  it('write words to replace when nothing is selected', () => {
    assert.equal(styled('A ‸', 'bold'), 'A **‹words›**');
    assert.equal(styled('A‹ ›map', 'italic'), 'A*‹words›* map');
  });

  it('make a code block of several lines, with fences the code does not have', () => {
    assert.equal(styled('Run:\n‹one\ntwo›\nDone', 'code'), 'Run:\n```\n‹one\ntwo›\n```\nDone');
    assert.equal(styled('‹```\ntwo›', 'code'), '````\n‹```\ntwo›\n````');
  });
});

describe('a link', () => {
  const linked = (marked: string) => {
    const [text, start, end] = read(marked);
    return show(text, linkText(text, start, end, 'link text'));
  };

  it('selects what is still to be filled in', () => {
    assert.equal(linked('See ‹the map›.'), 'See [the map](‹https://›).');
    assert.equal(linked('See ‸.'), 'See [‹link text›](https://).');
    assert.equal(linked('See ‹https://example.org/a›.'), 'See [‹link text›](https://example.org/a).');
    assert.equal(linked('‹https://example.org/a_(b)›'), '[‹link text›](<https://example.org/a_(b)>)');
  });
});

describe('headings, lists and quotes', () => {
  const lined = (marked: string, style: Parameters<typeof styleLines>[3]) => {
    const [text, start, end] = read(marked);
    return show(text, styleLines(text, start, end, style));
  };

  it('change the whole line of the caret and keep the caret in its place', () => {
    assert.equal(lined('One\nTwo‸ words\nThree', 'heading2'), 'One\n## Two‸ words\nThree');
    assert.equal(lined('## Two‸ words', 'heading3'), '### Two‸ words');
    assert.equal(lined('### Two‸ words', 'heading3'), 'Two‸ words');
    assert.equal(lined('#### ‸', 'heading2'), '## ‸');
    assert.equal(lined('‸', 'bulletedList'), '- ‸');
    assert.equal(lined('‸\nTwo', 'heading2'), '## ‸\nTwo');
    assert.equal(lined('One\n‸\nThree', 'quote'), 'One\n> ‸\nThree');
  });

  it('change every selected line but the empty ones', () => {
    assert.equal(lined('‹One\n\nTwo\n›Three', 'bulletedList'), '‹- One\n\n- Two›\nThree');
    assert.equal(lined('‹One\nTwo›', 'numberedList'), '‹1. One\n2. Two›');
    assert.equal(lined('O‹ne\nTw›o', 'checkList'), '‹- [ ] One\n- [ ] Two›');
  });

  it('turn one list into another and back into text, and keep the indentation', () => {
    assert.equal(lined('‹- One\n  * Two›', 'numberedList'), '‹1. One\n  2. Two›');
    assert.equal(lined('‹1. One\n2) Two›', 'checkList'), '‹- [ ] One\n- [ ] Two›');
    assert.equal(lined('‹- [x] One\n- [ ] Two›', 'bulletedList'), '‹- One\n- Two›');
    assert.equal(lined('‹- One\n  - Two›', 'bulletedList'), '‹One\n  Two›');
    assert.equal(lined('‹- One\nTwo›', 'bulletedList'), '‹- One\n- Two›', 'a mixed selection becomes a list');
  });

  it('quote empty lines too, so that the quote stays one', () => {
    assert.equal(lined('‹One\n\nTwo›', 'quote'), '‹> One\n>\n> Two›');
    assert.equal(lined('‹> One\n>\n> Two›', 'quote'), '‹One\n\nTwo›');
  });
});

describe('blocks', () => {
  it('have a paragraph of their own after the line of the selection', () => {
    const added = (marked: string) => {
      const [text, , end] = read(marked);
      return show(text, addBlock(text, end, 'BLOCK'));
    };
    assert.equal(added('‸'), 'BLOCK‸');
    assert.equal(added('O‸ne\nTwo'), 'One\n\nBLOCK‸\n\nTwo');
    assert.equal(added('One‸'), 'One\n\nBLOCK‸');
    assert.equal(added('One\n\n‸'), 'One\n\nBLOCK‸');
  });

  it('are tables with their first heading selected', () => {
    assert.equal(show('One', addTable('One', 3, 'Column', 'Text')), 'One\n\n| ‹Column› | Column |\n| --- | --- |\n| Text | Text |');
  });

  it('and images and buttons are one change in place of the selection', () => {
    const text = 'One two three';
    const block = insertBlock(text, 4, 7, '![A map](/uploads/a.png)');
    const change = replaceSelection(text, 4, 7, block);
    assert.equal(applyChange(text, change), block.text);
    assert.deepEqual([change.from, change.to, change.selectStart], [4, 7, block.caret]);
    const inline = insertInline(text, 13, 13, '[Go](https://example.org "button:primary")');
    assert.equal(applyChange(text, replaceSelection(text, 13, 13, inline)), inline.text);
  });
});
