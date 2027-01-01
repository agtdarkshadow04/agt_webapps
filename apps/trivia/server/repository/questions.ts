import { randomUUID } from 'node:crypto';
import { uploadPath } from '@agt/core/lib/uploads';
import type { UploadExtension } from '@agt/core/lib/uploads';
import { assertDataWrite } from '@agt/core/server/dataWrite';
import { recordImageUses } from '@agt/core/server/repository/uploads';
import type { Db } from '@agt/core/server/sqlite';
import type { NormalizedQuestion, QuestionStatus } from '../../src/lib/questionRules';
import type { NumericAnswer, QuestionContentFields, QuestionType } from '../../src/lib/questionTypes';
import { QUESTION } from './images';

/**
 * The `questions` and `question_choices` tables. Callers validate
 * and normalize input first. A question's type-specific content is stored as
 * rows of `question_choices` (see `choiceRows()`), and a Numeric question's
 * answer on the question itself.
 */

export interface Choice {
  id: string;
  position: number;
  text: string;
  isCorrect: boolean;
  /** A Matching question's pair; null otherwise. */
  pairKey: number | null;
}

export interface Question {
  id: string;
  categoryId: string;
  prompt: string;
  status: QuestionStatus;
  authorCredit: string | null;
  createdBy: string | null;
  /** Never public. */
  reviewNote: string;
  approvedBy: string | null;
  approvedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  modifiedBy: string | null;
  type: QuestionType;
  /** In the author's order: answer choices, accepted answers, items in the right order, or a Matching question's left-hand items. */
  choices: Choice[];
  /** A Matching question's right-hand items; empty otherwise. */
  matches: Choice[];
  /** A Numeric question's answer; null otherwise. */
  numeric: NumericAnswer | null;
  /** Markdown as written, shown once the answer is checked; empty for none. */
  explanation: string;
  /** An `http:` or `https:` link; empty for none. */
  sourceUrl: string;
  /** The question's image and its alt text, or null. */
  image: { url: string; alt: string } | null;
  imageId: string | null;
}

export interface QuestionRow {
  id: string;
  category_id: string;
  prompt: string;
  status: QuestionStatus;
  author_credit: string | null;
  created_by: string | null;
  review_note: string;
  approved_by: string | null;
  approved_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  modified_by: string | null;
  type: QuestionType;
  numeric_answer: number | null;
  numeric_tolerance: number | null;
  numeric_unit: string | null;
  explanation: string;
  source_url: string;
  image_id: string | null;
  image_extension: UploadExtension | null;
  image_alt: string;
}

interface ChoiceRow {
  id: string;
  question_id: string;
  side: 'main' | 'match';
  position: number;
  text: string;
  is_correct: number;
  pair_key: number | null;
}

const SELECT = `SELECT questions.*, uploads.extension AS image_extension FROM questions LEFT JOIN uploads ON uploads.id = questions.image_id`;

/** The questions of `rows` with their choices, read in one query. */
export function withChoices(db: Db, rows: QuestionRow[]): Question[] {
  if (!rows.length) return [];
  const choices = new Map<string, { main: Choice[]; match: Choice[] }>(rows.map((row) => [row.id, { main: [], match: [] }]));
  const placeholders = rows.map(() => '?').join(', ');
  const choiceRows = db.prepare(`SELECT id, question_id, side, position, text, is_correct, pair_key FROM question_choices
    WHERE question_id IN (${placeholders}) ORDER BY question_id, side, position`).all(...rows.map((row) => row.id)) as ChoiceRow[];
  for (const row of choiceRows) {
    choices.get(row.question_id)![row.side].push({ id: row.id, position: row.position, text: row.text, isCorrect: row.is_correct === 1, pairKey: row.pair_key });
  }
  return rows.map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    prompt: row.prompt,
    status: row.status,
    authorCredit: row.author_credit,
    createdBy: row.created_by,
    reviewNote: row.review_note,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    modifiedBy: row.modified_by,
    type: row.type,
    choices: choices.get(row.id)!.main,
    matches: choices.get(row.id)!.match,
    numeric: row.type === 'numeric' && row.numeric_answer !== null
      ? { answer: row.numeric_answer, tolerance: row.numeric_tolerance ?? 0, unit: row.numeric_unit ?? '' }
      : null,
    explanation: row.explanation,
    sourceUrl: row.source_url,
    image: row.image_id && row.image_extension ? { url: uploadPath(row.image_id, row.image_extension), alt: row.image_alt } : null,
    imageId: row.image_id,
  }));
}

/** The content fields of a question; unset fields of other types are empty. */
export type ContentInput = Partial<QuestionContentFields>;

/** The `question_choices` rows of a question's content. */
function choiceRows(content: ContentInput) {
  const main = (text: string, position: number, isCorrect: boolean, pairKey: number | null = null) => ({ side: 'main' as const, position, text, isCorrect, pairKey });
  switch (content.type ?? 'choice') {
    case 'choice':
      return (content.choices ?? []).map((choice, index) => main(choice.text, index, choice.isCorrect));
    case 'true_false':
      // Fixed texts: the player UI shows them translated.
      return [main('True', 0, content.isTrue === true), main('False', 1, content.isTrue === false)];
    case 'numeric':
      return [];
    case 'short_answer':
    case 'fill_blank':
      return (content.acceptedAnswers ?? []).map((answer, index) => main(answer, index, true));
    case 'ordering':
      return (content.items ?? []).map((item, index) => main(item, index, false));
    case 'matching':
      return (content.pairs ?? []).flatMap((pair, index) => [
        main(pair.left, index, false, index),
        { side: 'match' as const, position: index, text: pair.right, isCorrect: false, pairKey: index },
      ]);
  }
}

export function insertContent(db: Db, questionId: string, content: ContentInput, at: string) {
  const insert = db.prepare(`INSERT INTO question_choices (id, question_id, side, position, text, is_correct, pair_key, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const row of choiceRows(content)) insert.run(randomUUID(), questionId, row.side, row.position, row.text, row.isCorrect ? 1 : 0, row.pairKey, at, at);
}

/** The `questions` columns of a question's type and Numeric answer. */
export function typeColumns(content: ContentInput) {
  const type = content.type ?? 'choice';
  const numeric = type === 'numeric' ? content.numeric ?? null : null;
  return [type, numeric?.answer ?? null, numeric?.tolerance ?? null, numeric ? numeric.unit || null : null] as const;
}

/** A stored question's content as its author wrote it. */
export function contentOf(question: Question): QuestionContentFields {
  const empty: QuestionContentFields = { type: question.type, choices: [], isTrue: null, numeric: null, acceptedAnswers: [], items: [], pairs: [] };
  switch (question.type) {
    case 'choice':
      return { ...empty, choices: question.choices.map((choice) => ({ text: choice.text, isCorrect: choice.isCorrect })) };
    case 'true_false':
      return { ...empty, isTrue: question.choices.find((choice) => choice.position === 0)?.isCorrect ?? null };
    case 'numeric':
      return { ...empty, numeric: question.numeric };
    case 'short_answer':
    case 'fill_blank':
      return { ...empty, acceptedAnswers: question.choices.map((choice) => choice.text) };
    case 'ordering':
      return { ...empty, items: question.choices.map((choice) => choice.text) };
    case 'matching':
      return {
        ...empty,
        pairs: question.choices.map((left) => ({ left: left.text, right: question.matches.find((right) => right.pairKey === left.pairKey)?.text ?? '' })),
      };
  }
}

export function getQuestion(db: Db, id: string): Question | null {
  const row = db.prepare(`${SELECT} WHERE questions.id = ?`).get(id) as QuestionRow | undefined;
  return row ? withChoices(db, [row])[0] : null;
}

/** The approved questions of a category, oldest first: what a public quiz draws from. */
export function approvedQuestions(db: Db, categoryId: string): Question[] {
  const rows = db.prepare(`${SELECT} WHERE category_id = ? AND status = 'approved' ORDER BY questions.created_at, questions.id`)
    .all(categoryId) as QuestionRow[];
  return withChoices(db, rows);
}

/** What a question can have or not; left out, it has none. */
export interface ExtrasInput {
  explanation?: string;
  sourceUrl?: string;
  imageId?: string | null;
  imageAlt?: string;
}

export interface NewQuestion extends Omit<NormalizedQuestion, keyof QuestionContentFields | keyof ExtrasInput>, ContentInput, ExtrasInput {
  categoryId: string;
  status: QuestionStatus;
  /** The member who wrote it; null for imported questions. */
  createdBy: string | null;
  /** The member who approved it, when `status` is `approved`. */
  approvedBy?: string | null;
}

/** Inserts a validated, normalized question and its choices in one transaction, and returns it. */
export function insertQuestion(db: Db, input: NewQuestion, now = new Date()): Question {
  assertDataWrite('insertQuestion');
  const id = randomUUID();
  const at = now.toISOString();
  db.transaction(() => {
    db.prepare(`INSERT INTO questions (id, category_id, prompt, status, author_credit, created_by, review_note,
      approved_by, approved_at, version, created_at, updated_at, modified_by, type, numeric_answer, numeric_tolerance, numeric_unit,
      explanation, source_url, image_id, image_alt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      id, input.categoryId, input.prompt, input.status, input.authorCredit, input.createdBy, input.reviewNote,
      input.status === 'approved' ? input.approvedBy ?? null : null, input.status === 'approved' ? at : null, at, at, input.createdBy,
      ...typeColumns(input), input.explanation ?? '', input.sourceUrl ?? '', input.imageId ?? null, input.imageAlt ?? '',
    );
    insertContent(db, id, input, at);
    recordImageUses(db, { targetType: QUESTION, targetId: id }, input.imageId ? [input.imageId] : []);
  })();
  return getQuestion(db, id)!;
}

/** The numbers of the home page. A writer is a member, or a name that a question is credited to. */
export const archiveNumbers = (db: Db) => db.prepare(`SELECT count(*) AS questions, count(DISTINCT category_id) AS categories,
  count(DISTINCT CASE WHEN created_by IS NOT NULL THEN 'member:' || created_by WHEN author_credit IS NOT NULL THEN 'credit:' || lower(author_credit) END) AS writers
  FROM questions WHERE status = 'approved'`).get() as { questions: number; categories: number; writers: number };

export interface RecentQuestion {
  id: string;
  prompt: string;
  authorCredit: string | null;
  approvedAt: string;
  shortName: string;
  categoryName: string;
}

/** The questions approved last, the newest first. */
export const recentlyApproved = (db: Db, limit: number): RecentQuestion[] => db.prepare(`SELECT questions.id, prompt, author_credit AS authorCredit,
  approved_at AS approvedAt, short_name AS shortName, name AS categoryName
  FROM questions JOIN categories ON categories.id = category_id
  WHERE status = 'approved' AND approved_at IS NOT NULL ORDER BY approved_at DESC, questions.id LIMIT ?`).all(limit) as RecentQuestion[];

/** The text of every question, whatever its status. */
export const questionPrompts = (db: Db) => db.prepare('SELECT category_id AS categoryId, prompt FROM questions').all() as { categoryId: string; prompt: string }[];
