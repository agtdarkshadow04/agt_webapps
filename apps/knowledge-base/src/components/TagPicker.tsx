import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { TAG_LIMITS } from '../lib/tags';
import type { Tag } from '../lib/tags';
import type { Translations } from '../translations';
import { TagChip } from './TagChip';

interface TagPickerProps {
  t: Translations;
  /** Every tag, by name. */
  tags: Tag[];
  /** The IDs of the chosen ones, which the page shows elsewhere. */
  chosen: string[];
  onToggle: (tag: Tag) => void;
  /** Creates a tag and chooses it. Only for Moderators: null leaves the entry out. */
  onCreate: ((name: string) => Promise<void>) | null;
  disabled: boolean;
  error?: string;
}

/**
 * The tags of an article: a field that searches the list, and the list below it (the ARIA combobox pattern). The arrow
 * keys move, Enter chooses, Escape closes the list. A name that no tag has can become one.
 */
export function TagPicker({ t, tags, chosen, onToggle, onCreate, disabled, error }: TagPickerProps) {
  const id = useId();
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);
  /** The entry that the arrow keys are on. None at first, so that Enter never chooses what nobody pointed at. */
  const [active, setActive] = useState(-1);
  const [creating, setCreating] = useState(false);

  const name = words.trim();
  const key = name.toLowerCase();
  const matches = tags.filter((tag) => tag.name.toLowerCase().includes(key));
  const full = chosen.length >= TAG_LIMITS.forEachArticle;
  const creatable = onCreate !== null && name !== '' && !full && !tags.some((tag) => tag.name.toLowerCase() === key);
  const count = matches.length + (creatable ? 1 : 0);
  const optionId = (index: number) => `${id}-${index}`;

  useEffect(() => {
    if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const toggle = (tag: Tag) => { if (!full || chosen.includes(tag.id)) onToggle(tag); };
  async function create() {
    if (creating) return;
    setCreating(true);
    await onCreate!(name);
    setCreating(false);
    setWords('');
    setActive(-1);
  }

  function keyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (count > 0) setActive(event.key === 'ArrowDown' ? (active + 1) % count : (Math.max(active, 0) - 1 + count) % count);
    } else if (event.key === 'Enter') {
      // Never sends the form around it.
      event.preventDefault();
      if (!open || active < 0 || active >= count) return;
      if (active < matches.length) toggle(matches[active]);
      else void create();
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  }

  const described = [`${id}-count`, error ? `${id}-error` : ''].filter(Boolean).join(' ');
  const shown = open && !disabled;
  // A press on an entry must not take the focus from the field, which would close the list before the click.
  const option = (index: number, selected: boolean) => ({
    id: optionId(index), role: 'option', 'aria-selected': selected, className: index === active ? 'tag-option is-active' : 'tag-option',
    onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
  });
  return (
    <div className="text-field tag-picker">
      <label className="field">
        <span>{t.tags}</span>
        <input role="combobox" aria-autocomplete="list" aria-expanded={shown} aria-controls={`${id}-list`} aria-describedby={described}
          aria-activedescendant={shown && active >= 0 && active < count ? optionId(active) : undefined} aria-invalid={error ? true : undefined}
          autoComplete="off" placeholder={t.searchTags} disabled={disabled} value={words}
          onChange={(event) => { setWords(event.target.value); setOpen(true); setActive(-1); }}
          onClick={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }} onKeyDown={keyDown} />
      </label>
      <small id={`${id}-count`} className="field-help" aria-live="polite">{formatTranslation(t.tagsChosen, { count: chosen.length, max: TAG_LIMITS.forEachArticle })}</small>
      {error && <small id={`${id}-error`} className="field-error">{error}</small>}
      {shown && (
        <div className="tag-options">
          <ul id={`${id}-list`} role="listbox" aria-label={t.availableTags} aria-multiselectable="true">
            {matches.map((tag, index) => (
              <li key={tag.id} {...option(index, chosen.includes(tag.id))} aria-disabled={(full && !chosen.includes(tag.id)) || undefined} onClick={() => toggle(tag)}>
                <TagChip tag={tag} />
              </li>
            ))}
            {creatable && <li {...option(matches.length, false)} onClick={() => void create()}>{formatTranslation(t.createTagNamed, { name })}</li>}
          </ul>
          {count === 0 && <p>{tags.length === 0 ? t.noTags : t.noMatchingTags}</p>}
        </div>
      )}
    </div>
  );
}
