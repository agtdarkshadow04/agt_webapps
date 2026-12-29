import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { NavLink } from '@agt/core/ui/NavLink';
import type { NamePage } from '../lib/logSearch';
import { nameView, viewHref } from '../lib/pages';

type OnName = (page: NamePage) => void;

/** A name that leads to the page of the traveller or the civilization. */
export function NameLink({ kind, name, onName }: NamePage & { onName: OnName }) {
  return <NavLink href={viewHref(nameView({ kind, name }))} onNavigate={() => onName({ kind, name })}>{name}</NavLink>;
}

export function NameLinks({ kind, names, onName }: { kind: NamePage['kind']; names: string[]; onName: OnName }) {
  return names.map((name, index) => <Fragment key={name}>{index > 0 && ', '}<NameLink kind={kind} name={name} onName={onName} /></Fragment>);
}

/** A translated sentence with a link in the place of its `{{name}}`. */
export function withName(sentence: string, link: ReactNode): ReactNode {
  const [before, after = ''] = sentence.split('{{name}}');
  return <>{before}{link}{after}</>;
}
