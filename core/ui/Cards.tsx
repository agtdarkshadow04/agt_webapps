import type { ReactNode } from 'react';
import { SafeImage } from './Markdown';
import { NavLink } from './NavLink';

/** The published content of an app, as a grid of cards, or one below the other as rows. */
export function CardList({ rows = false, children }: { rows?: boolean; children: ReactNode }) {
  return <ul className={rows ? 'card-list is-rows' : 'card-list'}>{children}</ul>;
}

interface CardProps {
  title: string;
  /** The page it leads to. */
  href: string;
  onOpen: () => void;
  /** The address of an image; it says nothing that the title does not. */
  image?: string | null;
  /** `Chip`s below the title. */
  chips?: ReactNode;
  /** The dates and names at the bottom. */
  facts: ReactNode;
  /** The excerpt, in a `<p>`, and what else belongs to it. */
  children?: ReactNode;
  /** Buttons, below everything else. */
  actions?: ReactNode;
}

export function Card({ title, href, onOpen, image, chips, facts, children, actions }: CardProps) {
  return (
    <li className="card">
      {image && <SafeImage key={image} className="card-image" src={image} fallbackAlt="" />}
      <h2><NavLink href={href} onNavigate={onOpen}>{title}</NavLink></h2>
      {chips && <div className="chips">{chips}</div>}
      {children}
      <p className="card-facts">{facts}</p>
      {actions && <div>{actions}</div>}
    </li>
  );
}
