/** All SQL of the app's own tables. */
import { randomUUID } from 'node:crypto';
import { excerptOf } from '@agt/core/lib/excerpt';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { SecurityLevel } from '@agt/core/lib/members';
import type { SortedPosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import type { ArticleSort, ListSort } from '../src/lib/articleList';
import type { Article, ArticleInput, ArticleListItem, Flag } from '../src/lib/articles';

/** What an image belongs to: an article as it is, or only its earlier versions of one security level. */
export const ARTICLE = 'article';
const HISTORY = 'article_history';

const historyTarget = (id: string, level: SecurityLevel) => `${id}/${level}`;
export function parseHistoryTarget(targetId: string): { id: string; level: number } {
  const [id, level] = targetId.split('/');
  return { id, level: Number(level) };
}

/** Who writes. */
export interface Writer { id: string; displayName: string }

type Flags = Record<Flag, number>;
type Row<Item extends Record<Flag, boolean>> = Omit<Item, Flag> & Flags;

const LIST_COLUMNS = `a.id, a.title, a.security_level AS securityLevel, a.pinned, a.protected, a.verified,
  a.created_by_name AS createdBy, a.updated_by_name AS updatedBy, a.created_at AS createdAt, a.updated_at AS updatedAt`;

const withFlags = <Item extends Flags>(row: Item) =>
  ({ ...row, pinned: row.pinned === 1, protected: row.protected === 1, verified: row.verified === 1 });

/** An article that a reader of this level may read. */
export function getArticle(db: Db, id: string, level: number): Article | null {
  const row = db.prepare(`SELECT ${LIST_COLUMNS}, a.body, a.version FROM articles a WHERE a.id = ? AND a.security_level <= ?`)
    .get(id, level) as Row<Article> | undefined;
  return row ? withFlags(row) : null;
}

/** What the images' lists say about an article, whoever may read it. */
export const articleUse = (db: Db, id: string) =>
  (db.prepare('SELECT id, title, security_level AS securityLevel, created_by AS creatorId FROM articles WHERE id = ?').get(id) as
    { id: string; title: string; securityLevel: number; creatorId: string | null } | undefined) ?? null;

const SORT_KEYS: Record<ArticleSort, string> = {
  updatedAt: 'a.updated_at',
  createdAt: 'a.created_at',
  title: 'a.title COLLATE NOCASE',
  relevance: 'found.relevance',
};

/** `match` comes from `ftsQuery()`, never from the reader. Sorting by relevance needs it. */
export interface ListOptions { level: number; match: string | null; sort: ListSort; limit: number; after: SortedPosition | null }

/** A page of the articles that a reader of this level may read: pinned ones first, unless the best match is. */
export function listArticles(db: Db, { level, match, sort: { sort, order }, limit, after }: ListOptions):
  { items: ArticleListItem[]; next: SortedPosition | null; total: number } {
  // A word in the title counts ten times as much as one in the text. bm25() is lower for a better match.
  const found = match === null ? '' : `WITH found AS MATERIALIZED (
    SELECT article_id, -bm25(articles_fts, 0.0, 10.0, 1.0) AS relevance FROM articles_fts WHERE articles_fts MATCH @match)`;
  const from = `FROM articles a ${match === null ? '' : 'JOIN found ON found.article_id = a.id'} WHERE a.security_level <= @level`;
  const words = match === null ? {} : { match };
  const { total } = db.prepare(`${found} SELECT count(*) AS total ${from}`).get({ level, ...words }) as { total: number };

  const relevance = sort === 'relevance';
  const key = SORT_KEYS[sort];
  const pinned = relevance ? '0' : 'a.pinned';
  const [direction, beyond] = order === 'asc' ? ['ASC', '>'] : ['DESC', '<'];
  const rest = after ? `AND (${pinned} < @pinned OR (${pinned} = @pinned AND (${key} ${beyond} @key OR (${key} = @key AND a.id ${beyond} @id))))` : '';
  const rows = db.prepare(`${found} SELECT ${LIST_COLUMNS}, a.excerpt, ${key} AS sortKey, ${pinned} AS sortPinned ${from} ${rest}
    ORDER BY sortPinned DESC, ${key} ${direction}, a.id ${direction} LIMIT @take`)
    .all({
      level, ...words, take: limit + 1,
      ...(after && { pinned: after.pinned, key: relevance ? Number(after.key) : after.key, id: after.id }),
    }) as (Row<ArticleListItem> & { sortKey: string | number; sortPinned: number })[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ sortKey: _key, sortPinned: _pinned, ...row }) => withFlags(row)),
    next: rows.length > limit && last ? { pinned: last.sortPinned, key: String(last.sortKey), id: last.id } : null,
    total,
  };
}

/** The images in the versions of an article that a reader of this level may read. */
export const imagesShown = (db: Db, id: string, level: number): Set<string> => new Set((db.prepare(`SELECT DISTINCT image.value AS id
  FROM article_revisions r, json_each(r.images) image WHERE r.article_id = ? AND r.security_level <= ?`).all(id, level) as { id: string }[]).map((row) => row.id));

/** After every write of an article: keeps its version, and records which images it and its earlier versions show. */
function keepVersion(db: Db, id: string): Article {
  const article = getArticle(db, id, 5)!;
  const images = uploadIdsInMarkdown(article.body);
  db.prepare(`INSERT INTO article_revisions (article_id, version, title, body, images, security_level, pinned, protected, verified,
      revised_by, revised_by_name, created_at)
    SELECT id, version, title, body, ?, security_level, pinned, protected, verified, updated_by, updated_by_name, updated_at FROM articles WHERE id = ?`)
    .run(JSON.stringify(images), id);
  recordImageUses(db, { targetType: ARTICLE, targetId: id }, images);
  // An image that the article still shows needs no second entry: whoever reads its history reads the article too.
  const earlier = db.prepare(`SELECT DISTINCT image.value AS id FROM article_revisions r, json_each(r.images) image
    WHERE r.article_id = ? AND r.security_level = ?`);
  for (const level of SECURITY_LEVELS) {
    const ids = (earlier.all(id, level) as { id: string }[]).map((row) => row.id).filter((image) => !images.includes(image));
    recordImageUses(db, { targetType: HISTORY, targetId: historyTarget(id, level) }, ids);
  }
  return article;
}

const EXCERPT_LENGTH = 240;

function indexWords(db: Db, id: string, { title, body }: Pick<ArticleInput, 'title' | 'body'>) {
  db.prepare('DELETE FROM articles_fts WHERE article_id = ?').run(id);
  db.prepare('INSERT INTO articles_fts (article_id, title, body) VALUES (?, ?, ?)').run(id, title, body);
}

export function insertArticle(db: Db, { title, body, securityLevel }: ArticleInput, writer: Writer): Article {
  assertDataWrite('insertArticle');
  const id = randomUUID();
  db.prepare(`INSERT INTO articles (id, title, body, excerpt, security_level, created_by, created_by_name, updated_by, updated_by_name, created_at, updated_at)
    VALUES (@id, @title, @body, @excerpt, @securityLevel, @writer, @name, @writer, @name, @now, @now)`)
    .run({ id, title, body, excerpt: excerptOf(body, EXCERPT_LENGTH), securityLevel, writer: writer.id, name: writer.displayName, now: new Date().toISOString() });
  indexWords(db, id, { title, body });
  return keepVersion(db, id);
}

/** Null if the article is no longer at this version: somebody else changed it. */
export function updateArticle(db: Db, id: string, version: number, { title, body, securityLevel }: ArticleInput, writer: Writer): Article | null {
  assertDataWrite('updateArticle');
  const { changes } = db.prepare(`UPDATE articles SET title = @title, body = @body, excerpt = @excerpt, security_level = @securityLevel,
      updated_by = @writer, updated_by_name = @name, updated_at = @now, version = version + 1
    WHERE id = @id AND version = @version`)
    .run({ id, version, title, body, excerpt: excerptOf(body, EXCERPT_LENGTH), securityLevel, writer: writer.id, name: writer.displayName, now: new Date().toISOString() });
  if (changes === 0) return null;
  indexWords(db, id, { title, body });
  return keepVersion(db, id);
}

/** Null if the article is no longer at this version. `flag` is one of the column's names, never the reader's text. */
export function setFlag(db: Db, id: string, version: number, flag: Flag, value: boolean, writer: Writer): Article | null {
  assertDataWrite('setFlag');
  const { changes } = db.prepare(`UPDATE articles SET ${flag} = @value, updated_by = @writer, updated_by_name = @name, updated_at = @now, version = version + 1
    WHERE id = @id AND version = @version`)
    .run({ id, version, value: value ? 1 : 0, writer: writer.id, name: writer.displayName, now: new Date().toISOString() });
  return changes === 0 ? null : keepVersion(db, id);
}

/** Deletes an article with every version of it. False if it is no longer at this version. */
export function deleteArticle(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteArticle');
  if (db.prepare('DELETE FROM articles WHERE id = ? AND version = ?').run(id, version).changes === 0) return false;
  db.prepare('DELETE FROM articles_fts WHERE article_id = ?').run(id);
  recordImageUses(db, { targetType: ARTICLE, targetId: id }, []);
  for (const level of SECURITY_LEVELS) recordImageUses(db, { targetType: HISTORY, targetId: historyTarget(id, level) }, []);
  return true;
}

/** For the report before a restore. */
export function contentCounts(db: Db): Record<string, number> {
  const count = (table: string) => (db.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;
  return { members: count('members'), articles: count('articles') };
}
