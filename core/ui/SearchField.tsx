import { useId } from 'react';
import { SEARCH_LIMITS } from '../lib/search';
import { SearchIcon } from './Icons';

interface SearchFieldProps {
  /** What is searched, also the placeholder. */
  label: string;
  words: string;
  onWords: (words: string) => void;
  /** Enter. */
  onSearch: () => void;
  /** What is wrong with the words, translated. */
  error?: string;
}

/** The search field of a list's action bar. */
export function SearchField({ label, words, onWords, onSearch, error }: SearchFieldProps) {
  const id = useId();
  return (
    <>
      <form className="search-field" role="search" aria-label={label} noValidate onSubmit={(event) => { event.preventDefault(); onSearch(); }}>
        <SearchIcon className="search-field-icon" />
        <input type="search" value={words} maxLength={SEARCH_LIMITS.q} placeholder={label} aria-label={label}
          aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} onChange={(event) => onWords(event.target.value)} />
      </form>
      {error && <p id={id} className="error-note search-field-error" role="alert">{error}</p>}
    </>
  );
}
