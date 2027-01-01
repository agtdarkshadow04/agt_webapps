import type { ReactNode } from 'react';
import { SafeImage } from '@agt/core/ui/Markdown';
import { TextDiff } from '@agt/core/ui/TextDiff';
import type { ArticleVersion } from '../lib/articles';
import type { Translations } from '../translations';
import { TagChip } from './TagChip';

/** What an article has at one moment, in one of its versions or in a draft. */
export type Compared = Pick<ArticleVersion, 'title' | 'body' | 'securityLevel' | 'tags' | 'thumbnail' | 'pinned' | 'protected' | 'verified'>;

/** What differs between two of them, and only that. `names` are their headings. */
export function Comparison({ t, from, to, names }: { t: Translations; from: Compared; to: Compared; names: [string, string] }) {
  const tags = ({ tags: list }: Compared) => (list.length > 0 ? <span className="chips">{list.map((tag) => <TagChip key={tag.id} tag={tag} />)}</span> : t.none);
  const thumbnail = ({ thumbnail: src }: Compared) => (src ? <SafeImage key={src} className="thumbnail" src={src} alt={t.thumbnail} fallbackAlt={t.thumbnail} /> : t.none);
  const ids = ({ tags: list }: Compared) => list.map((tag) => tag.id).join();
  const facts: { label: string; from: ReactNode; to: ReactNode }[] = [
    ...(from.title !== to.title ? [{ label: t.fieldTitle, from: from.title, to: to.title }] : []),
    ...(from.securityLevel !== to.securityLevel
      ? [{ label: t.accountSecurityLevel, from: t[`securityLevel.${from.securityLevel}`], to: t[`securityLevel.${to.securityLevel}`] }] : []),
    ...(ids(from) !== ids(to) ? [{ label: t.tags, from: tags(from), to: tags(to) }] : []),
    ...(from.thumbnail !== to.thumbnail ? [{ label: t.thumbnail, from: thumbnail(from), to: thumbnail(to) }] : []),
    ...(['pinned', 'protected', 'verified'] as const).filter((flag) => from[flag] !== to[flag])
      .map((flag) => ({ label: t[flag], from: from[flag] ? t.yes : t.no, to: to[flag] ? t.yes : t.no })),
  ];
  if (facts.length === 0 && from.body === to.body) return <p>{t.sameVersions}</p>;
  return (
    <>
      {facts.length > 0 && (
        <table className="version-facts">
          <thead>
            <tr>
              <td />
              {names.map((name, index) => <th key={index} scope="col">{name}</th>)}
            </tr>
          </thead>
          <tbody>
            {facts.map((fact) => <tr key={fact.label}><th scope="row">{fact.label}</th><td>{fact.from}</td><td>{fact.to}</td></tr>)}
          </tbody>
        </table>
      )}
      {from.body !== to.body && (
        <>
          <h3>{t.fieldBody}</h3>
          <p className="field-help">{t.diffLegend}</p>
          <TextDiff t={t} before={from.body} after={to.body} />
        </>
      )}
    </>
  );
}
