import type { ReactNode } from 'react';
import { NavLink } from './NavLink';

/** A value, how often it occurs, and the list of what it counts, if there is one to open. */
export interface StatRow {
  key: string;
  label: string;
  count: number;
  href?: string;
  onOpen?: () => void;
}

interface StatTableProps {
  id: string;
  heading: string;
  /** The heads of the two columns: the value, and what is counted. */
  column: string;
  counted: string;
  rows: StatRow[];
  /** Below the heading, such as how many values the table leaves out. */
  note?: string;
  /** In place of a table without rows. */
  empty: string;
}

/** The content of a Statistics dialog: an introduction, then the tables side by side while they fit. */
export function Stats({ intro, total, children }: { intro: string; /** How many there are in all. */ total: string; children: ReactNode }) {
  return (
    <div className="stats-page">
      <p>{intro}</p>
      <p className="stats-total">{total}</p>
      <div className="stats-grid">{children}</div>
    </div>
  );
}

/** One table, with a bar beside each count to compare rows at a glance; the number is the data. */
export function StatTable({ id, heading, column, counted, rows, note, empty }: StatTableProps) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <section className="stats-section" aria-labelledby={id}>
      <h3 id={id}>{heading}</h3>
      {note && <p className="field-help">{note}</p>}
      {rows.length === 0 ? <p className="empty-note">{empty}</p> : (
        <table className="stats-table" aria-labelledby={id}>
          <thead>
            <tr><th scope="col">{column}</th><th scope="col">{counted}</th></tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.href && row.onOpen ? <NavLink href={row.href} onNavigate={row.onOpen}>{row.label}</NavLink> : row.label}</th>
                <td>
                  <span className="stats-count">{row.count}</span>
                  <span className="stats-bar" aria-hidden="true"><span style={{ width: `${(row.count / max) * 100}%` }} /></span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
