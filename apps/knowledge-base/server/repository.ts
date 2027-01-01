/** All SQL of the app's own tables. */
import { randomUUID } from 'node:crypto';
import { excerptOf } from '@agt/core/lib/excerpt';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { SecurityLevel } from '@agt/core/lib/members';
import type { SortedPosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { uploadIdsInMarkdown } from '@agt/core/server/markdownUploads';
import { deleteDraftsOf } from '@agt/core/server/repository/drafts';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { nameKey } from '@agt/core/lib/validation';
import type { ArticleSort, ListFilters, ListSort, Statistics } from '../src/lib/articleList';
import { thumbnailIdOf } from '../src/lib/articles';
import type { Article, ArticleInput, ArticleListItem, ArticleVersion, Flag, VersionItem } from '../src/lib/articles';
import type { Answer, FeedbackItem } from '../src/lib/feedback';
import type { Tag, TagInput } from '../src/lib/tags';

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
/** As SQL returns it: flags as numbers, tags as JSON. */
type Row<Item extends Record<Flag, boolean>> = Omit<Item, Flag | 'tags'> & Flags & { tags: string };

/** The address of a thumbnail whose image still exists. */
const thumbnailOf = (alias: string) => `(SELECT '/uploads/' || u.id || '.' || u.extension FROM uploads u WHERE u.id = ${alias}.thumbnail) AS thumbnail`;

const LIST_COLUMNS = `a.id, a.title, a.version, a.security_level AS securityLevel, a.pinned, a.protected, a.verified,
  ${thumbnailOf('a')}, a.created_by_name AS createdBy, a.updated_by_name AS updatedBy, a.created_at AS createdAt, a.updated_at AS updatedAt,
  (SELECT json_group_array(json_object('id', t.id, 'name', t.name, 'color', t.color) ORDER BY has.position)
    FROM article_tags has JOIN tags t ON t.id = has.tag_id WHERE has.article_id = a.id) AS tags`;

type FromRow<Item> = Omit<Item, Flag | 'tags'> & Record<Flag, boolean> & { tags: Tag[] };
const itemOf = <Item extends Flags & { tags: string }>({ tags, pinned, protected: guarded, verified, ...row }: Item): FromRow<Item> =>
  ({ ...row, tags: JSON.parse(tags) as Tag[], pinned: pinned === 1, protected: guarded === 1, verified: verified === 1 });

/** An article that a reader of this level may read. */
export function getArticle(db: Db, id: string, level: number): Article | null {
  const row = db.prepare(`SELECT ${LIST_COLUMNS}, a.body FROM articles a WHERE a.id = ? AND a.security_level <= ?`)
    .get(id, level) as Row<Article> | undefined;
  return row ? itemOf(row) : null;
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
export interface ListOptions {
  level: number; match: string | null; filters: Partial<Record<keyof ListFilters, string | number | boolean>>;
  sort: ListSort; limit: number; after: SortedPosition | null;
}

const FILTERS: Record<keyof ListFilters, string> = {
  tag: 'EXISTS (SELECT 1 FROM article_tags has WHERE has.article_id = a.id AND has.tag_id = @tag)',
  level: 'a.security_level = @levelOnly',
  pinned: 'a.pinned = @pinnedOnly',
  protected: 'a.protected = @protectedOnly',
  verified: 'a.verified = @verifiedOnly',
};

/** A page of the articles that a reader of this level may read: pinned ones first, unless the best match is. */
export function listArticles(db: Db, { level, match, filters, sort: { sort, order }, limit, after }: ListOptions):
  { items: (ArticleListItem & Pick<Article, 'version'>)[]; next: SortedPosition | null; total: number } {
  // A word in the title counts ten times as much as one in the text. bm25() is lower for a better match.
  const found = match === null ? '' : `WITH found AS MATERIALIZED (
    SELECT article_id, -bm25(articles_fts, 0.0, 10.0, 1.0) AS relevance FROM articles_fts WHERE articles_fts MATCH @match)`;
  const names = (Object.keys(FILTERS) as (keyof ListFilters)[]).filter((name) => filters[name] !== undefined);
  const from = `FROM articles a ${match === null ? '' : 'JOIN found ON found.article_id = a.id'} WHERE a.security_level <= @level
    ${names.map((name) => `AND ${FILTERS[name]}`).join(' ')}`;
  const values = {
    level, ...(match !== null && { match }),
    ...Object.fromEntries(names.map((name) => [name === 'tag' ? name : `${name}Only`, name === 'tag' ? filters[name] : Number(filters[name])])),
  };
  const { total } = db.prepare(`${found} SELECT count(*) AS total ${from}`).get(values) as { total: number };

  const relevance = sort === 'relevance';
  const key = SORT_KEYS[sort];
  const pinned = relevance ? '0' : 'a.pinned';
  const [direction, beyond] = order === 'asc' ? ['ASC', '>'] : ['DESC', '<'];
  const rest = after ? `AND (${pinned} < @pinned OR (${pinned} = @pinned AND (${key} ${beyond} @key OR (${key} = @key AND a.id ${beyond} @id))))` : '';
  const rows = db.prepare(`${found} SELECT ${LIST_COLUMNS}, a.excerpt, ${key} AS sortKey, ${pinned} AS sortPinned ${from} ${rest}
    ORDER BY sortPinned DESC, ${key} ${direction}, a.id ${direction} LIMIT @take`)
    .all({
      ...values, take: limit + 1,
      ...(after && { pinned: after.pinned, key: relevance ? Number(after.key) : after.key, id: after.id }),
    }) as (Row<ArticleListItem & Pick<Article, 'version'>> & { sortKey: string | number; sortPinned: number })[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ sortKey: _key, sortPinned: _pinned, ...row }) => itemOf(row)),
    next: rows.length > limit && last ? { pinned: last.sortPinned, key: String(last.sortKey), id: last.id } : null,
    total,
  };
}

/** The images in the versions of an article that a reader of this level may read. */
export const imagesShown = (db: Db, id: string, level: number): Set<string> => new Set((db.prepare(`SELECT DISTINCT image.value AS id
  FROM article_revisions r, json_each(r.images) image WHERE r.article_id = ? AND r.security_level <= ?`).all(id, level) as { id: string }[]).map((row) => row.id));

/** The images a version shows, in its text and as its thumbnail. */
export function imagesOf(body: string, thumbnail: string | null): string[] {
  const inText = uploadIdsInMarkdown(body);
  return thumbnail === null || inText.includes(thumbnail) ? inText : [...inText, thumbnail];
}

/** Records which images an article (`images`) and its earlier versions show. */
export function recordShownImages(db: Db, id: string, images: string[]): void {
  recordImageUses(db, { targetType: ARTICLE, targetId: id }, images);
  // An image that the article still shows needs no second entry: whoever reads its history reads the article too.
  const earlier = db.prepare(`SELECT DISTINCT image.value AS id FROM article_revisions r, json_each(r.images) image
    WHERE r.article_id = ? AND r.security_level = ?`);
  for (const level of SECURITY_LEVELS) {
    const ids = (earlier.all(id, level) as { id: string }[]).map((row) => row.id).filter((image) => !images.includes(image));
    recordImageUses(db, { targetType: HISTORY, targetId: historyTarget(id, level) }, ids);
  }
}

/** After every write of an article: keeps its version, and records which images it and its earlier versions show. */
function keepVersion(db: Db, id: string): Article {
  const article = getArticle(db, id, 5)!;
  const images = imagesOf(article.body, thumbnailIdOf(article));
  db.prepare(`INSERT INTO article_revisions (article_id, version, title, body, thumbnail, images, tags, security_level, pinned, protected, verified,
      revised_by, revised_by_name, created_at)
    SELECT id, version, title, body, thumbnail, ?, ?, security_level, pinned, protected, verified, updated_by, updated_by_name, updated_at FROM articles WHERE id = ?`)
    .run(JSON.stringify(images), JSON.stringify(article.tags.map((tag) => tag.id)), id);
  recordShownImages(db, id, images);
  return article;
}

const VERSION_COLUMNS = `r.version, r.version = a.version AS current, r.title, r.security_level AS securityLevel, r.pinned, r.protected, r.verified,
  ${thumbnailOf('r')}, r.revised_by_name AS updatedBy, r.created_at AS updatedAt,
  (SELECT json_group_array(json_object('id', t.id, 'name', t.name, 'color', t.color) ORDER BY has.key)
    FROM json_each(r.tags) has JOIN tags t ON t.id = has.value) AS tags`;
/** A version is read at its own level: lowering an article's level shows nobody what it said before. */
const READABLE_VERSIONS = 'FROM article_revisions r JOIN articles a ON a.id = r.article_id WHERE r.article_id = @id AND r.security_level <= @level';

type VersionRow<Item extends VersionItem> = Omit<Item, Flag | 'tags' | 'current'> & Flags & { tags: string; current: number };

/** Newest first, those before the version `before`. */
export function listVersions(db: Db, id: string, { level, before, limit }: { level: number; before: number | null; limit: number }): VersionItem[] {
  const rows = db.prepare(`SELECT ${VERSION_COLUMNS} ${READABLE_VERSIONS} ${before === null ? '' : 'AND r.version < @before'} ORDER BY r.version DESC LIMIT @limit`)
    .all({ id, level, limit, ...(before !== null && { before }) }) as VersionRow<VersionItem>[];
  return rows.map((row) => ({ ...itemOf(row), current: row.current === 1 }));
}

export function getVersion(db: Db, id: string, version: number, level: number): ArticleVersion | null {
  const row = db.prepare(`SELECT ${VERSION_COLUMNS}, r.body ${READABLE_VERSIONS} AND r.version = @version`).get({ id, level, version }) as VersionRow<ArticleVersion> | undefined;
  return row ? { ...itemOf(row), current: row.current === 1 } : null;
}

export const EXCERPT_LENGTH = 240;

export function indexWords(db: Db, id: string, { title, body }: Pick<ArticleInput, 'title' | 'body'>) {
  db.prepare('DELETE FROM articles_fts WHERE article_id = ?').run(id);
  db.prepare('INSERT INTO articles_fts (article_id, title, body) VALUES (?, ?, ?)').run(id, title, body);
}

export function setTags(db: Db, id: string, tagIds: string[]) {
  db.prepare('DELETE FROM article_tags WHERE article_id = ?').run(id);
  const insert = db.prepare('INSERT INTO article_tags (article_id, tag_id, position) VALUES (?, ?, ?)');
  tagIds.forEach((tagId, position) => insert.run(id, tagId, position));
}

export function insertArticle(db: Db, { title, body, securityLevel, tagIds, thumbnailId }: ArticleInput, writer: Writer): Article {
  assertDataWrite('insertArticle');
  const id = randomUUID();
  db.prepare(`INSERT INTO articles (id, title, body, excerpt, thumbnail, security_level, created_by, created_by_name, updated_by, updated_by_name, created_at, updated_at)
    VALUES (@id, @title, @body, @excerpt, @thumbnailId, @securityLevel, @writer, @name, @writer, @name, @now, @now)`)
    .run({ id, title, body, excerpt: excerptOf(body, EXCERPT_LENGTH), thumbnailId, securityLevel, writer: writer.id, name: writer.displayName, now: new Date().toISOString() });
  indexWords(db, id, { title, body });
  setTags(db, id, tagIds);
  return keepVersion(db, id);
}

/** Null if the article is no longer at this version: somebody else changed it. */
export function updateArticle(db: Db, id: string, version: number, { title, body, securityLevel, tagIds, thumbnailId }: ArticleInput, writer: Writer): Article | null {
  assertDataWrite('updateArticle');
  const { changes } = db.prepare(`UPDATE articles SET title = @title, body = @body, excerpt = @excerpt, thumbnail = @thumbnailId, security_level = @securityLevel,
      updated_by = @writer, updated_by_name = @name, updated_at = @now, version = version + 1
    WHERE id = @id AND version = @version`)
    .run({ id, version, title, body, excerpt: excerptOf(body, EXCERPT_LENGTH), thumbnailId, securityLevel, writer: writer.id, name: writer.displayName, now: new Date().toISOString() });
  if (changes === 0) return null;
  indexWords(db, id, { title, body });
  setTags(db, id, tagIds);
  return keepVersion(db, id);
}

/** Makes the article what it was in `earlier`, as a new version. Null if it is no longer at this version. */
export function restoreVersion(db: Db, id: string, version: number, earlier: ArticleVersion, writer: Writer): Article | null {
  assertDataWrite('restoreVersion');
  const { title, body, securityLevel, tags } = earlier;
  const thumbnailId = thumbnailIdOf(earlier);
  const { changes } = db.prepare(`UPDATE articles SET title = @title, body = @body, excerpt = @excerpt, thumbnail = @thumbnailId, security_level = @securityLevel,
      pinned = @pinned, protected = @protected, verified = @verified,
      updated_by = @writer, updated_by_name = @name, updated_at = @now, version = version + 1
    WHERE id = @id AND version = @version`)
    .run({
      id, version, title, body, excerpt: excerptOf(body, EXCERPT_LENGTH), thumbnailId, securityLevel,
      pinned: Number(earlier.pinned), protected: Number(earlier.protected), verified: Number(earlier.verified),
      writer: writer.id, name: writer.displayName, now: new Date().toISOString(),
    });
  if (changes === 0) return null;
  indexWords(db, id, { title, body });
  setTags(db, id, tags.map((tag) => tag.id));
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
  deleteDraftsOf(db, id);
  recordImageUses(db, { targetType: ARTICLE, targetId: id }, []);
  for (const level of SECURITY_LEVELS) recordImageUses(db, { targetType: HISTORY, targetId: historyTarget(id, level) }, []);
  return true;
}

/** For the report before a restore. */
export function contentCounts(db: Db): Record<string, number> {
  const count = (table: string) => (db.prepare(`SELECT count(*) AS count FROM ${table}`).get() as { count: number }).count;
  return { members: count('members'), articles: count('articles'), tags: count('tags') };
}

const TAG = 'SELECT id, name, color FROM tags';

export const listTags = (db: Db) => db.prepare(`${TAG} ORDER BY name_key`).all() as Tag[];
export const getTag = (db: Db, id: string) => (db.prepare(`${TAG} WHERE id = ?`).get(id) as Tag | undefined) ?? null;

/** Whether every one of these is a tag's ID. */
export const areTags = (db: Db, ids: string[]): boolean => (db.prepare('SELECT count(*) AS count FROM tags WHERE id IN (SELECT value FROM json_each(?))')
  .get(JSON.stringify(ids)) as { count: number }).count === new Set(ids).size;

/** Whether a tag other than `id` has this name, whatever its capitals. */
export const isTagNameTaken = (db: Db, name: string, id: string | null): boolean =>
  db.prepare('SELECT 1 FROM tags WHERE name_key = ? AND id IS NOT ?').get(nameKey(name), id) !== undefined;

export function insertTag(db: Db, { name, color }: TagInput): Tag {
  assertDataWrite('insertTag');
  const id = randomUUID();
  db.prepare('INSERT INTO tags (id, name, name_key, color, created_at, updated_at) VALUES (@id, @name, @key, @color, @now, @now)')
    .run({ id, name, key: nameKey(name), color, now: new Date().toISOString() });
  return { id, name, color };
}

/** No article gets a new version: its tags are the same, under another name or in another colour. */
export function updateTag(db: Db, { id, name, color }: Tag): Tag {
  assertDataWrite('updateTag');
  db.prepare('UPDATE tags SET name = @name, name_key = @key, color = @color, updated_at = @now WHERE id = @id')
    .run({ id, name, key: nameKey(name), color, now: new Date().toISOString() });
  return { id, name, color };
}

/** Takes it off every article too, without a new version of any. */
export function deleteTag(db: Db, id: string): void {
  assertDataWrite('deleteTag');
  db.prepare('DELETE FROM tags WHERE id = ?').run(id);
}

export const getAnswer = (db: Db, articleId: string, memberId: string): Answer | null =>
  (db.prepare('SELECT answer FROM article_answers WHERE article_id = ? AND member_id = ?').get(articleId, memberId) as { answer: Answer } | undefined)?.answer ?? null;

export function setAnswer(db: Db, articleId: string, memberId: string, answer: Answer): void {
  assertDataWrite('setAnswer');
  db.prepare(`INSERT INTO article_answers (article_id, member_id, answer, created_at, updated_at) VALUES (@articleId, @memberId, @answer, @now, @now)
    ON CONFLICT (article_id, member_id) DO UPDATE SET answer = excluded.answer, updated_at = excluded.updated_at WHERE answer <> excluded.answer`)
    .run({ articleId, memberId, answer, now: new Date().toISOString() });
}

export function deleteAnswer(db: Db, articleId: string, memberId: string): void {
  assertDataWrite('deleteAnswer');
  db.prepare('DELETE FROM article_answers WHERE article_id = ? AND member_id = ?').run(articleId, memberId);
}

/** The answered articles that a reader of this level may read: most No first, then fewest Yes. */
export function listFeedback(db: Db, { level, limit, after }: { level: number; limit: number; after: SortedPosition | null }): { items: FeedbackItem[]; next: SortedPosition | null } {
  // Both counts as one number to sort by. There are never a million members.
  const rows = db.prepare(`WITH counted AS (
      SELECT a.id, a.title, sum(given.answer = 'yes') AS yes, sum(given.answer = 'no') AS no
      FROM article_answers given JOIN articles a ON a.id = given.article_id WHERE a.security_level <= @level GROUP BY a.id
    ), ranked AS (SELECT *, no * 1000000 - yes AS rank FROM counted)
    SELECT * FROM ranked ${after ? 'WHERE rank < @rank OR (rank = @rank AND id < @id)' : ''} ORDER BY rank DESC, id DESC LIMIT @take`)
    .all({ level, take: limit + 1, ...(after && { rank: Number(after.key), id: after.id }) }) as (FeedbackItem & { rank: number })[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ rank: _rank, ...item }) => item),
    next: rows.length > limit && last ? { pinned: 0, key: String(last.rank), id: last.id } : null,
  };
}

export function statistics(db: Db): Statistics {
  const levels = db.prepare('SELECT security_level AS level, count(*) AS count FROM articles GROUP BY security_level').all() as { level: number; count: number }[];
  const sums = db.prepare(`SELECT count(*) AS articles, total(pinned) AS pinned, total(protected) AS protected, total(verified) AS verified,
    (SELECT count(*) FROM article_revisions) AS versions, (SELECT count(*) FROM tags) AS tags FROM articles`).get() as Omit<Statistics, 'levels'>;
  return { ...sums, levels: SECURITY_LEVELS.map((level) => levels.find((row) => row.level === level)?.count ?? 0) };
}
