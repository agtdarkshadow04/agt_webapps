/** The SQL of writing and review: questions in every status, with their history. */
import { randomUUID } from 'node:crypto';
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import type { PagePosition } from '@agt/core/server/cursor';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import { dayOf } from '../../src/lib/daily';
import { isReviewer } from '../../src/lib/questionAccess';
import type { QuestionViewer } from '../../src/lib/questionAccess';
import type { QuestionFilters } from '../../src/lib/questionFilters';
import type { QuestionStatus } from '../../src/lib/questionRules';
import type { ManagedQuestion, QuestionContent, QuestionCounts, QuestionEvent, QuestionEventName } from '../../src/lib/questions';
import { leaveOutQuestion } from './daily';
import { QUESTION } from './images';
import { contentOf, insertContent, typeColumns, withChoices } from './questions';
import type { QuestionRow } from './questions';

type ManagedRow = QuestionRow & { category_name: string; creator_name: string | null };

const SELECT = `SELECT questions.*, uploads.extension AS image_extension, categories.name AS category_name, members.display_name AS creator_name
  FROM questions JOIN categories ON categories.id = questions.category_id LEFT JOIN uploads ON uploads.id = questions.image_id
  LEFT JOIN members ON members.id = questions.created_by`;

const managed = (db: Db, rows: ManagedRow[]): ManagedQuestion[] => withChoices(db, rows).map((question, index) => ({
  ...contentOf(question),
  id: question.id, status: question.status, version: question.version,
  categoryId: question.categoryId, categoryName: rows[index].category_name,
  prompt: question.prompt, explanation: question.explanation, sourceUrl: question.sourceUrl,
  imageId: question.imageId, imageUrl: question.image?.url ?? null, imageAlt: question.image?.alt ?? '',
  authorCredit: question.authorCredit, createdById: question.createdBy, createdBy: rows[index].creator_name,
  reviewNote: question.reviewNote, approvedAt: question.approvedAt, createdAt: question.createdAt, updatedAt: question.updatedAt,
}));

export function getManagedQuestion(db: Db, id: string): ManagedQuestion | null {
  const row = db.prepare(`${SELECT} WHERE questions.id = ?`).get(id) as ManagedRow | undefined;
  return row ? managed(db, [row])[0] : null;
}

/** `canSeeQuestion()` as a condition on `questions`, for an Editor or a Moderator. */
const VISIBLE = '(@reviewer = 1 OR questions.created_by = @viewerId)';
const viewerValues = (viewer: QuestionViewer) => ({ viewerId: viewer.id, reviewer: isReviewer(viewer) ? 1 : 0 });

/** Since when a question has waited for review. One from before the history began counts from its last change. */
const WAITING = `COALESCE((SELECT max(created_at) FROM question_events WHERE question_id = questions.id AND action = 'submitted'), questions.updated_at)`;

/** Since when a question has an open report, or null. */
const REPORTED = "(SELECT min(created_at) FROM question_reports WHERE question_id = questions.id AND status = 'open')";

/**
 * A page of the questions that the viewer sees and the filters let through, the last changed first. Those to review and those
 * with an open report begin with the one that has waited longest instead, so none waits forever.
 */
export function listManagedQuestions(db: Db, { viewer, filters, limit, after }: { viewer: QuestionViewer; filters: QuestionFilters; limit: number; after: PagePosition | null }):
  { items: ManagedQuestion[]; next: PagePosition | null; total: number } {
  const words = filters.q.split(/\s+/).filter(Boolean).slice(0, SEARCH_LIMITS.words);
  const where = [
    VISIBLE,
    ...words.map((_word, index) => `questions.prompt LIKE @word${index} ESCAPE '\\'`),
    ...(filters.status ? ['questions.status = @status'] : []),
    ...(filters.categoryId ? ['questions.category_id = @categoryId'] : []),
    ...(filters.author ? ['questions.created_by = @viewerId'] : []),
    ...(filters.reports ? [`@reviewer = 1 AND ${REPORTED} IS NOT NULL`] : []),
  ].join(' AND ');
  const values = {
    ...viewerValues(viewer), status: filters.status, categoryId: filters.categoryId.toLowerCase(),
    ...Object.fromEntries(words.map((word, index) => [`word${index}`, `%${word.replace(/[\\%_]/g, '\\$&')}%`])),
  };
  const total = db.prepare(`SELECT count(*) FROM questions WHERE ${where}`).pluck().get(values) as number;
  const waiting = filters.reports ? REPORTED : filters.status === 'pending' ? WAITING : null;
  const [key, than, order] = waiting ? [waiting, '>', 'ASC'] : ['questions.updated_at', '<', 'DESC'];
  const rows = db.prepare(`SELECT * FROM (${SELECT.replace('SELECT ', `SELECT ${key} AS place, `)} WHERE ${where})
    WHERE @at IS NULL OR place ${than} @at OR (place = @at AND id ${than} @id) ORDER BY place ${order}, id ${order} LIMIT @take`)
    .all({ ...values, at: after?.createdAt ?? null, id: after?.id ?? null, take: limit + 1 }) as (ManagedRow & { place: string })[];
  const shown = rows.slice(0, limit);
  const last = rows.length > limit ? shown.at(-1)! : null;
  return { items: managed(db, shown), next: last && { createdAt: last.place, id: last.id }, total };
}

export function questionCounts(db: Db, viewer: QuestionViewer): QuestionCounts {
  const count = (where: string, ...values: string[]) => db.prepare(`SELECT count(*) FROM questions WHERE ${where}`).pluck().get(...values) as number;
  const reviews = isReviewer(viewer);
  return {
    rejected: count("status = 'rejected' AND created_by = ?", viewer.id),
    pending: reviews ? count("status = 'pending'") : null,
    reported: reviews ? count(`${REPORTED} IS NOT NULL`) : null,
  };
}

/** Whether the category has another question with this text that the viewer may know of. */
export const promptTaken = (db: Db, viewer: QuestionViewer, { id, categoryId, prompt }: { id: string | null; categoryId: string; prompt: string }): boolean =>
  db.prepare(`SELECT 1 FROM questions WHERE category_id = @categoryId AND prompt = @prompt COLLATE NOCASE AND id IS NOT @id
    AND (status = 'approved' OR ${VISIBLE})`).get({ ...viewerValues(viewer), id, categoryId, prompt }) !== undefined;

/** In the order they were written: several can have the same time. */
export const questionEvents = (db: Db, questionId: string): QuestionEvent[] => db.prepare(`SELECT id, action, actor_name AS actorName, note, created_at AS createdAt
  FROM question_events WHERE question_id = ? ORDER BY rowid`).all(questionId) as QuestionEvent[];

export function insertQuestionEvent(db: Db, questionId: string, actor: { id: string; displayName: string }, action: QuestionEventName, note = ''): void {
  assertDataWrite('insertQuestionEvent');
  db.prepare('INSERT INTO question_events (id, question_id, actor_id, actor_name, action, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), questionId, actor.id, actor.displayName, action, note, new Date().toISOString());
}

/** Replaces what a question says, unless it has changed since `version`. */
export function updateQuestion(db: Db, id: string, version: number, question: QuestionContent, status: QuestionStatus, memberId: string): boolean {
  assertDataWrite('updateQuestion');
  const at = new Date().toISOString();
  return db.transaction(() => {
    const [type, answer, tolerance, unit] = typeColumns(question);
    const { changes } = db.prepare(`UPDATE questions SET category_id = @categoryId, prompt = @prompt, type = @type, numeric_answer = @answer, numeric_tolerance = @tolerance,
        numeric_unit = @unit, explanation = @explanation, source_url = @sourceUrl, image_id = @imageId, image_alt = @imageAlt, author_credit = @authorCredit,
        status = @status, modified_by = @memberId, version = version + 1, updated_at = @at
      WHERE id = @id AND version = @version`).run({
      categoryId: question.categoryId, prompt: question.prompt, type, answer, tolerance, unit, explanation: question.explanation, sourceUrl: question.sourceUrl,
      imageId: question.imageId, imageAlt: question.imageAlt, authorCredit: question.authorCredit, status, memberId, at, id, version,
    });
    if (changes === 0) return false;
    db.prepare('DELETE FROM question_choices WHERE question_id = ?').run(id);
    insertContent(db, id, question, at);
    recordImageUses(db, { targetType: QUESTION, targetId: id }, question.imageId ? [question.imageId] : []);
    return true;
  })();
}

/** Takes a question to another status, unless it has changed since `version`. Only approval and a rejection change the note. */
export function setQuestionStatus(db: Db, id: string, version: number, status: QuestionStatus, memberId: string, note?: string): boolean {
  assertDataWrite('setQuestionStatus');
  const now = new Date();
  const approved = status === 'approved';
  return db.transaction(() => {
    const { changes } = db.prepare(`UPDATE questions SET status = @status, approved_by = @approvedBy, approved_at = @approvedAt, review_note = COALESCE(@note, review_note),
        modified_by = @memberId, version = version + 1, updated_at = @at WHERE id = @id AND version = @version`).run({
      status, approvedBy: approved ? memberId : null, approvedAt: approved ? now.toISOString() : null, note: approved ? '' : note ?? null,
      memberId, at: now.toISOString(), id, version,
    });
    if (changes > 0 && !approved) leaveOutQuestion(db, id, dayOf(now), now);
    return changes > 0;
  })();
}

export function deleteQuestion(db: Db, id: string, version: number): boolean {
  assertDataWrite('deleteQuestion');
  const now = new Date();
  return db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM questions WHERE id = ? AND version = ?').get(id, version)) return false;
    // While the answers still name it.
    leaveOutQuestion(db, id, dayOf(now), now);
    recordImageUses(db, { targetType: QUESTION, targetId: id }, []);
    db.prepare('DELETE FROM questions WHERE id = ?').run(id);
    return true;
  })();
}
